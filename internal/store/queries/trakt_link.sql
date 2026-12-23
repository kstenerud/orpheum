-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Trakt links: each person's own link to their Trakt account, its tokens sealed for its row (D610
-- section 2; plans/trakt.md, stage a). Written by internal/core/providers/trakt alone.

-- name: SetTraktLink :exec
-- A person's link as Trakt last answered it: made by linking, or its tokens replaced by a refresh.
-- Either way the link works again.
INSERT INTO trakt_link (user_id, access_token, refresh_token, expires_at_ms, account_name, linked_at_ms, needs_link_again)
VALUES (sqlc.arg(user_id), sqlc.arg(access_token), sqlc.arg(refresh_token), sqlc.arg(expires_at_ms),
  sqlc.arg(account_name), sqlc.arg(linked_at_ms), 0)
ON CONFLICT (user_id) DO UPDATE SET access_token = excluded.access_token,
  refresh_token = excluded.refresh_token, expires_at_ms = excluded.expires_at_ms,
  account_name = excluded.account_name, linked_at_ms = excluded.linked_at_ms, needs_link_again = 0,
  -- A new link reads its history afresh; a refresh, which keeps when it was linked, does not.
  watched_stamp = CASE WHEN trakt_link.linked_at_ms = excluded.linked_at_ms THEN trakt_link.watched_stamp END
-- Only when it changes something (D303, DL9).
WHERE (trakt_link.access_token, trakt_link.refresh_token, trakt_link.expires_at_ms, trakt_link.account_name,
  trakt_link.linked_at_ms, trakt_link.needs_link_again)
  IS NOT (excluded.access_token, excluded.refresh_token, excluded.expires_at_ms, excluded.account_name,
  excluded.linked_at_ms, 0);

-- name: GetTraktLink :one
SELECT user_id, access_token, refresh_token, expires_at_ms, account_name, linked_at_ms, needs_link_again, watched_stamp,
  history_offer
FROM trakt_link WHERE user_id = sqlc.arg(user_id);

-- name: SetTraktHistoryOffer :exec
-- A person's answer to the offer at linking, to send what they watched here before (D622 section 9).
UPDATE trakt_link SET history_offer = sqlc.arg(history_offer)
WHERE user_id = sqlc.arg(user_id) AND history_offer IS NOT sqlc.arg(history_offer);

-- name: EndTraktHistoryOffer :exec
-- An offer answered yes is done once none of the plays it sends waits (D622 section 9).
UPDATE trakt_link SET history_offer = 'done'
WHERE trakt_link.user_id = sqlc.arg(user_id) AND trakt_link.history_offer = 'send'
  AND NOT EXISTS (SELECT 1 FROM trakt_write WHERE trakt_write.user_id = sqlc.arg(user_id) AND trakt_write.is_backfill = 1);

-- name: EndEveryTraktHistoryOffer :exec
-- The switch off empties the queue, and with it every offer being sent.
UPDATE trakt_link SET history_offer = 'done' WHERE history_offer = 'send';

-- name: ListTraktLinksToRead :many
-- The links whose history may be read: those that work and whose access token has not expired.
SELECT user_id, linked_at_ms, watched_stamp, read_mark FROM trakt_link
WHERE needs_link_again = 0 AND expires_at_ms > sqlc.arg(now)
ORDER BY user_id;

-- name: SetTraktWatchedStamp :exec
-- What Trakt said of when the person's watching last changed, and the matcher's version and the
-- library's mark it was read with (D746), once their history so read is kept.
UPDATE trakt_link SET watched_stamp = sqlc.arg(watched_stamp), read_mark = sqlc.arg(read_mark)
WHERE user_id = sqlc.arg(user_id)
  AND (watched_stamp, read_mark) IS NOT (sqlc.arg(watched_stamp), sqlc.arg(read_mark));

-- name: GetTraktLibraryMark :one
-- The mark of the titles here a person's Trakt can be matched to (D746): how many ids the live films,
-- series and episodes have at the sources Trakt names, and the sums of their titles and of the ids. A
-- title identified, or matched anew, changes it, and the next pass of each linked person reads their
-- watched list again, and the entries of the titles it touched (D748 section 2).
SELECT CAST(count(*) AS INTEGER) AS id_count, CAST(coalesce(sum(source.item_id), 0) AS INTEGER) AS title_sum,
  CAST(coalesce(sum(CAST(ltrim(source.provider_id, 't') AS INTEGER)), 0) AS INTEGER) AS id_sum
FROM item_source_id AS source
CROSS JOIN item ON item.id = source.item_id AND item.removed_at_ms IS NULL
  AND item.kind IN ('movie', 'series', 'episode')
WHERE source.provider IN ('tmdb', 'imdb', 'tvdb');

-- name: MatchTraktTitles :many
-- The one matcher of what a person's Trakt names to the titles here (rule 4): each named film or
-- episode, as [its key, its kind, its TMDB, IMDb and TVDB ids], matches every title of the same
-- kind with one of the same ids, its own (an episode's, never its series'): the one it follows or
-- one it was found with (item_source_id, D746). A play of the history and a resume point are
-- matched by it alike. Each named id is a row of its own, so each is found by an index.
WITH named AS (
  SELECT CAST(json_extract(listed.value, '$[0]') AS INTEGER) AS named_key,
    json_extract(listed.value, '$[1]') AS kind, json(listed.value) AS ids
  FROM json_each(CAST(sqlc.arg(named_json) AS TEXT)) AS listed
), sought AS (
  SELECT named_key, kind, 'tmdb' AS provider, json_extract(ids, '$[2]') AS provider_id FROM named
  UNION ALL
  SELECT named_key, kind, 'imdb', json_extract(ids, '$[3]') FROM named
  UNION ALL
  SELECT named_key, kind, 'tvdb', json_extract(ids, '$[4]') FROM named
)
SELECT sought.named_key, work.id AS work_id
FROM sought
CROSS JOIN work ON work.kind = sought.kind AND work.id IN (SELECT source.item_id FROM item_source_id AS source
  WHERE source.provider = sought.provider AND source.provider_id = sought.provider_id)
WHERE sought.provider_id IS NOT NULL
GROUP BY 1, 2
ORDER BY 1, 2;

-- name: MatchTraktShows :many
-- The series here each show of a person's Trakt matches (D748 section 1): each named show, as [its
-- key, its TMDB, IMDb and TVDB ids], matches every live series with one of the same ids, the one it
-- follows or one it was found with (item_source_id), and is answered with the mark of the episodes
-- here of what it matched: how many ids they have at the sources Trakt names, and the sums of their
-- titles and of the ids. A show that matches no series is not answered. Each named id is a row of its
-- own, so each is found by an index.
WITH named AS (
  SELECT CAST(json_extract(listed.value, '$[0]') AS INTEGER) AS named_key, json(listed.value) AS ids
  FROM json_each(CAST(sqlc.arg(named_json) AS TEXT)) AS listed
), sought AS (
  SELECT named_key, 'tmdb' AS provider, json_extract(ids, '$[1]') AS provider_id FROM named
  UNION ALL
  SELECT named_key, 'imdb', json_extract(ids, '$[2]') FROM named
  UNION ALL
  SELECT named_key, 'tvdb', json_extract(ids, '$[3]') FROM named
), matched AS (
  SELECT DISTINCT sought.named_key, item.id AS series_id
  FROM sought
  CROSS JOIN item ON +item.kind = 'series' AND +item.removed_at_ms IS NULL AND item.id IN (
    SELECT source.item_id FROM item_source_id AS source
    WHERE source.provider = sought.provider AND source.provider_id = sought.provider_id)
  WHERE sought.provider_id IS NOT NULL
), member_id AS (
  SELECT matched.named_key, NULL AS item_id, NULL AS provider_id FROM matched
  UNION ALL
  SELECT matched.named_key, source.item_id, source.provider_id
  FROM matched
  CROSS JOIN ordering ON ordering.sequence_id = matched.series_id AND ordering.name = 'aired'
  CROSS JOIN position ON position.ordering_id = ordering.id
  CROSS JOIN item AS episode ON episode.id = position.work_id AND episode.removed_at_ms IS NULL
  CROSS JOIN item_source_id AS source ON source.item_id = episode.id AND source.provider IN ('tmdb', 'imdb', 'tvdb')
)
SELECT named_key, CAST(count(item_id) AS INTEGER) AS id_count,
  CAST(coalesce(sum(item_id), 0) AS INTEGER) AS title_sum,
  CAST(coalesce(sum(CAST(ltrim(provider_id, 't') AS INTEGER)), 0) AS INTEGER) AS id_sum
FROM member_id
GROUP BY named_key
ORDER BY named_key;

-- name: ListTraktResumeFiles :many
-- The files of some titles a resume point from the person's Trakt may be taken into: each live file
-- of a title's live versions, with its length where its probe knows it, how many titles it is filed
-- as and how many files its version has, when the person's position in it was watched (0 for none),
-- and Trakt's time of the last pause or play Orpheum sent or pause it took of the title (0 for none):
-- a pause's as Trakt said it, a play's as the entry Trakt holds it by (D622 section 11). Trakt's
-- times alone: none of Orpheum's is compared with them (section 10).
SELECT version.work_id, file_filing.file_id,
  CAST(coalesce(file_probe.duration_ms, 0) AS INTEGER) AS duration_ms,
  CAST((SELECT count(DISTINCT other.version_id) FROM file_filing AS other
    WHERE other.file_id = file_filing.file_id) AS INTEGER) AS title_count,
  CAST((SELECT count(*) FROM file_filing AS part WHERE part.version_id = version.id) AS INTEGER) AS part_count,
  CAST(coalesce(play_position.position_read_at_ms, 0) AS INTEGER) AS position_read_at_ms,
  CAST(max(coalesce(trakt_work.sent_trakt_at_ms, 0), coalesce((SELECT max(sent.trakt_watched_at_ms) FROM work_play AS sent
    WHERE sent.user_id = sqlc.arg(user_id) AND sent.work_id = version.work_id AND sent.how != 'trakt'
      AND sent.trakt_history_id IS NOT NULL), 0))
    AS INTEGER) AS sent_trakt_at_ms
FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)) AS listed
CROSS JOIN version ON version.work_id = listed.value AND version.removed_at_ms IS NULL
CROSS JOIN file_filing ON file_filing.version_id = version.id
CROSS JOIN file_place AS own ON own.file_id = file_filing.file_id
LEFT JOIN file_probe ON file_probe.file_id = file_filing.file_id
LEFT JOIN play_position ON play_position.user_id = sqlc.arg(user_id) AND play_position.file_id = file_filing.file_id
LEFT JOIN trakt_work ON trakt_work.user_id = sqlc.arg(user_id) AND trakt_work.work_id = version.work_id
ORDER BY version.work_id, version.id, file_filing.file_id;

-- name: ListTraktLinksDueForRefresh :many
-- The links whose access token expires before a time and that still work: those a refresh keeps.
SELECT user_id FROM trakt_link
WHERE expires_at_ms < sqlc.arg(expires_before) AND needs_link_again = 0
ORDER BY expires_at_ms, user_id;

-- name: MarkTraktLinkNeedsLinkAgain :exec
-- Trakt refused the link's tokens: revoked at trakt.tv, or a refresh token already spent.
UPDATE trakt_link SET needs_link_again = 1 WHERE user_id = sqlc.arg(user_id) AND needs_link_again = 0;

-- name: DeleteTraktLink :exec
-- Unlinking, and a person's removal, which unlinks first.
DELETE FROM trakt_link WHERE user_id = sqlc.arg(user_id);

-- name: GetTraktLastPlayEventID :one
-- The play log's latest event: where sending starts when the server does, so what was played
-- while it was off is not sent late as if it were playing now (plans/trakt.md, stage b).
SELECT CAST(coalesce(max(id), 0) AS INTEGER) FROM play_event;

-- name: ListTraktPlayEvents :many
-- The play log's changes of state after one event and up to another, of people whose link works:
-- a start, a pause, a finish or an end, each sent as Trakt's start or pause (D615 section 3). A seek
-- is not sent: Trakt has none (finding 8).
SELECT play_event.id, play_event.user_id, play_event.file_id, play_event.kind, play_event.position_ms,
  play_event.happened_at_ms
FROM play_event
CROSS JOIN trakt_link ON trakt_link.user_id = play_event.user_id AND trakt_link.needs_link_again = 0
WHERE play_event.id > sqlc.arg(after_id) AND play_event.id <= sqlc.arg(through_id)
  AND play_event.kind IN ('started', 'paused', 'completed', 'abandoned')
ORDER BY play_event.id
LIMIT sqlc.arg(limit_count);

-- name: ListTraktFileTitles :many
-- The live titles a file is filed as, each with its kind and the file's length where its probe
-- knows it: a file of one film or one episode is what a start or a pause is sent for.
SELECT DISTINCT work.id AS work_id, work.kind, CAST(coalesce(file_probe.duration_ms, 0) AS INTEGER) AS duration_ms
FROM file_filing
CROSS JOIN version ON version.id = file_filing.version_id AND version.removed_at_ms IS NULL
CROSS JOIN work ON work.id = version.work_id
LEFT JOIN file_probe ON file_probe.file_id = file_filing.file_id
WHERE file_filing.file_id = sqlc.arg(file_id)
ORDER BY work.id;

-- name: ListTraktTitleIDs :many
-- A title's own ids at the sources Trakt accepts (rule 4): the one it follows and those it was
-- found with (item_source_id, D746). An episode's are its own, never its series'. An id both of the
-- view's arms hold is two rows, read as one; a DISTINCT would make SQLite gather the view whole
-- before reading it, not seek each arm for the title.
SELECT CAST(source.provider AS TEXT) AS provider, CAST(source.provider_id AS TEXT) AS provider_id
FROM item_source_id AS source
WHERE source.item_id = sqlc.arg(work_id) AND source.provider IN ('tmdb', 'imdb', 'tvdb')
ORDER BY 1, 2;

-- name: ListTraktLinkTokens :many
-- Every link's tokens, sealed: what a rotation of secret.key re-seals.
SELECT user_id, access_token, refresh_token FROM trakt_link ORDER BY user_id;

-- name: SetTraktLinkTokens :exec
-- A link's tokens re-sealed under a new secret.key, and nothing else of it changed.
UPDATE trakt_link SET access_token = sqlc.arg(access_token), refresh_token = sqlc.arg(refresh_token)
WHERE user_id = sqlc.arg(user_id)
  AND (access_token IS NOT sqlc.arg(access_token) OR refresh_token IS NOT sqlc.arg(refresh_token));
