-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Trakt links: each person's own link to their Trakt account, its tokens sealed for its row (D610
-- section 2; plans/trakt.md, stage a). Written by internal/core/providers/trakt alone.

-- name: SetTraktLink :exec
-- A person's link as Trakt last answered it: made by linking, or its tokens replaced by a refresh.
-- Either way the link works again.
INSERT INTO trakt_link (user_id, access_token, refresh_token, expires_at, account_name, linked_at, needs_link_again)
VALUES (sqlc.arg(user_id), sqlc.arg(access_token), sqlc.arg(refresh_token), sqlc.arg(expires_at),
  sqlc.arg(account_name), sqlc.arg(linked_at), 0)
ON CONFLICT (user_id) DO UPDATE SET access_token = excluded.access_token,
  refresh_token = excluded.refresh_token, expires_at = excluded.expires_at,
  account_name = excluded.account_name, linked_at = excluded.linked_at, needs_link_again = 0,
  -- A new link reads its history afresh; a refresh, which keeps when it was linked, does not.
  watched_stamp = CASE WHEN trakt_link.linked_at = excluded.linked_at THEN trakt_link.watched_stamp END
-- Only when it changes something (D303, DL9).
WHERE (trakt_link.access_token, trakt_link.refresh_token, trakt_link.expires_at, trakt_link.account_name,
  trakt_link.linked_at, trakt_link.needs_link_again)
  IS NOT (excluded.access_token, excluded.refresh_token, excluded.expires_at, excluded.account_name,
  excluded.linked_at, 0);

-- name: GetTraktLink :one
SELECT user_id, access_token, refresh_token, expires_at, account_name, linked_at, needs_link_again, watched_stamp
FROM trakt_link WHERE user_id = sqlc.arg(user_id);

-- name: ListTraktLinksToRead :many
-- The links whose history may be read: those that work and whose access token has not expired.
SELECT user_id, linked_at, watched_stamp FROM trakt_link
WHERE needs_link_again = 0 AND expires_at > sqlc.arg(now)
ORDER BY user_id;

-- name: ListTraktLinkedPeople :many
-- Every linked person, whose history read from Trakt is matched to the library's titles.
SELECT user_id FROM trakt_link ORDER BY user_id;

-- name: SetTraktWatchedStamp :exec
-- What Trakt said of when the person's watching last changed, once their history so read is kept.
UPDATE trakt_link SET watched_stamp = sqlc.arg(watched_stamp)
WHERE user_id = sqlc.arg(user_id) AND watched_stamp IS NOT sqlc.arg(watched_stamp);

-- name: DeleteTraktPlays :exec
-- A history read afresh replaces the last; unlinking forgets it, and a person's removal, which
-- unlinks first (plans/trakt.md, finding 9).
DELETE FROM trakt_play WHERE user_id = sqlc.arg(user_id);

-- name: InsertTraktPlay :exec
-- One play of a person's history at Trakt, by the ids Trakt gave its film or episode.
INSERT INTO trakt_play (user_id, history_id, kind, watched_at, tmdb, imdb, tvdb)
VALUES (sqlc.arg(user_id), sqlc.arg(history_id), sqlc.arg(kind), sqlc.arg(watched_at), sqlc.narg(tmdb),
  sqlc.narg(imdb), sqlc.narg(tvdb))
ON CONFLICT (user_id, history_id) DO NOTHING;

-- name: ListTraktPlays :many
-- A person's history read from their own Trakt, as kept: what the matcher matches to titles here.
SELECT history_id, kind, watched_at, tmdb, imdb, tvdb FROM trakt_play
WHERE user_id = sqlc.arg(user_id)
ORDER BY history_id;

-- name: MatchTraktTitles :many
-- The one matcher of what a person's Trakt names to the titles here (rule 4): each named film or
-- episode, as [its key, its kind, its TMDB, IMDb and TVDB ids], matches every title of the same
-- kind with one of the same ids, its own (an episode's, never its series'). A play of the history
-- and a resume point are matched by it alike.
SELECT CAST(json_extract(named.value, '$[0]') AS INTEGER) AS named_key, work.id AS work_id
FROM json_each(CAST(sqlc.arg(named_json) AS TEXT)) AS named
CROSS JOIN item_provider_id
  ON (item_provider_id.provider = 'tmdb' AND item_provider_id.provider_id = json_extract(named.value, '$[2]'))
  OR (item_provider_id.provider = 'imdb' AND item_provider_id.provider_id = json_extract(named.value, '$[3]'))
  OR (item_provider_id.provider = 'tvdb' AND item_provider_id.provider_id = json_extract(named.value, '$[4]'))
CROSS JOIN work ON work.id = item_provider_id.item_id AND work.kind = json_extract(named.value, '$[1]')
GROUP BY 1, 2
ORDER BY 1, 2;

-- name: ListTraktResumeFiles :many
-- The files of some titles a resume point from the person's Trakt may be taken into: each live file
-- of a title's live versions, with its length where its probe knows it, how many titles it is filed
-- as and how many files its version has, when the person's position in it was watched (0 for none),
-- and the latest of the title's watches and marks here (0 for none).
SELECT version.work_id, file_filing.file_id,
  CAST(coalesce(file_probe.duration_ms, 0) AS INTEGER) AS duration_ms,
  CAST((SELECT count(DISTINCT other.version_id) FROM file_filing AS other
    WHERE other.file_id = file_filing.file_id) AS INTEGER) AS title_count,
  CAST((SELECT count(*) FROM file_filing AS part WHERE part.version_id = version.id) AS INTEGER) AS part_count,
  CAST(coalesce(play_position.position_read_at, 0) AS INTEGER) AS position_read_at,
  CAST(max(coalesce(work_watched.watched_at, 0), coalesce(work_watched.last_watched_at, 0),
    coalesce(work_watched.marked_at, 0)) AS INTEGER) AS marked_at
FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)) AS listed
CROSS JOIN version ON version.work_id = listed.value AND version.removed_at IS NULL
CROSS JOIN file_filing ON file_filing.version_id = version.id
CROSS JOIN file_place AS own ON own.file_id = file_filing.file_id
LEFT JOIN file_probe ON file_probe.file_id = file_filing.file_id
LEFT JOIN play_position ON play_position.user_id = sqlc.arg(user_id) AND play_position.file_id = file_filing.file_id
LEFT JOIN work_watched ON work_watched.user_id = sqlc.arg(user_id) AND work_watched.work_id = version.work_id
ORDER BY version.work_id, version.id, file_filing.file_id;

-- name: ListTraktLinksDueForRefresh :many
-- The links whose access token expires before a time and that still work: those a refresh keeps.
SELECT user_id FROM trakt_link
WHERE expires_at < sqlc.arg(expires_before) AND needs_link_again = 0
ORDER BY expires_at, user_id;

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
  play_event.happened_at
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
CROSS JOIN version ON version.id = file_filing.version_id AND version.removed_at IS NULL
CROSS JOIN work ON work.id = version.work_id
LEFT JOIN file_probe ON file_probe.file_id = file_filing.file_id
WHERE file_filing.file_id = sqlc.arg(file_id)
ORDER BY work.id;

-- name: ListTraktTitleIDs :many
-- A title's own ids at the sources Trakt accepts (rule 4): the one it follows and those it was
-- found with. An episode's are its own, never its series'.
SELECT CAST(item.followed_source AS TEXT) AS provider, CAST(item.followed_source_id AS TEXT) AS provider_id
FROM item
WHERE item.id = sqlc.arg(work_id) AND item.followed_source IN ('tmdb', 'imdb', 'tvdb')
  AND item.followed_source_id IS NOT NULL
UNION
SELECT item_provider_id.provider, item_provider_id.provider_id
FROM item_provider_id
WHERE item_provider_id.item_id = sqlc.arg(work_id) AND item_provider_id.provider IN ('tmdb', 'imdb', 'tvdb')
ORDER BY 1, 2;

-- name: ListTraktWatchedToSend :many
-- The watched marks still to send: a film's or an episode's last watch, made by playing (a mark by
-- hand or from Trakt is not sent, finding 4) since its person linked, whose link works, and which
-- Trakt was not told at that time (trakt_sent); a rewatch by playing is another. Each with its
-- person's position in the file of the title they played last, as a percentage of its length, 0
-- where it is not known. Oldest first.
SELECT work_watched.user_id, work_watched.work_id, work.kind,
  CAST(work_watched.last_watched_at AS INTEGER) AS watched_at,
  CAST(coalesce((
    SELECT play_position.position_ms * 100.0 / file_probe.duration_ms
    FROM version
    CROSS JOIN file_filing ON file_filing.version_id = version.id
    CROSS JOIN play_position ON play_position.user_id = work_watched.user_id
      AND play_position.file_id = file_filing.file_id
    CROSS JOIN file_probe ON file_probe.file_id = file_filing.file_id AND file_probe.duration_ms > 0
    WHERE version.work_id = work_watched.work_id
    ORDER BY play_position.position_read_at DESC LIMIT 1), 0) AS REAL) AS progress
FROM trakt_link
CROSS JOIN work_watched ON work_watched.user_id = trakt_link.user_id
  AND work_watched.source = 'play' AND work_watched.last_watched_at >= trakt_link.linked_at
CROSS JOIN work ON work.id = work_watched.work_id AND work.kind IN ('movie', 'episode')
LEFT JOIN trakt_sent ON trakt_sent.user_id = work_watched.user_id AND trakt_sent.work_id = work_watched.work_id
WHERE trakt_link.needs_link_again = 0 AND trakt_sent.watched_at IS NOT work_watched.last_watched_at
ORDER BY work_watched.last_watched_at, work_watched.user_id, work_watched.work_id
LIMIT sqlc.arg(limit_count);

-- name: KeepTraktSent :exec
-- Trakt was told of a title's watched mark, or it was passed over.
INSERT INTO trakt_sent (user_id, work_id, watched_at)
VALUES (sqlc.arg(user_id), sqlc.arg(work_id), sqlc.arg(watched_at))
ON CONFLICT (user_id, work_id) DO UPDATE SET watched_at = excluded.watched_at
-- Only when it changes something (D303, DL9).
WHERE trakt_sent.watched_at IS NOT excluded.watched_at;

-- name: DeleteTraktSent :exec
-- Unlinking forgets what was told, and a person's removal, which unlinks first.
DELETE FROM trakt_sent WHERE user_id = sqlc.arg(user_id);
