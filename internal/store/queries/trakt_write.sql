-- SPDX-License-Identifier: AGPL-3.0-or-later
-- What is still to tell a person's Trakt, in the order it was made here (D622 section 8; schema.md,
-- trakt_write), and what Orpheum keeps of each title at their Trakt (trakt_work). The playback package
-- writes the queue, in the transaction of the change it sends (D622, stage 3); the trakt package
-- sends it, and keeps trakt_work.

-- name: InsertTraktWrite :one
-- A change made here that Trakt is to be told: a play to add, a title's plays to remove, or one entry.
INSERT INTO trakt_write (user_id, work_id, action, play_id, made_at_ms, progress_percent, via, is_backfill, trakt_history_id)
VALUES (sqlc.arg(user_id), sqlc.arg(work_id), sqlc.arg(action), sqlc.narg(play_id), sqlc.arg(made_at_ms),
  sqlc.narg(progress_percent), sqlc.arg(via), sqlc.arg(is_backfill), sqlc.narg(trakt_history_id))
RETURNING id;

-- name: InsertTraktTitleRemove :exec
-- A mark unwatched removes every play of the title at Trakt (D622 section 3): one removal of the
-- title waits, none more while one does, the adds it follows having gone with their plays.
INSERT INTO trakt_write (user_id, work_id, action, made_at_ms, via)
SELECT CAST(sqlc.arg(user_id) AS INTEGER), CAST(sqlc.arg(work_id) AS INTEGER), 'remove',
  CAST(sqlc.arg(made_at_ms) AS INTEGER), 'history'
WHERE NOT EXISTS (
  SELECT 1 FROM trakt_write AS waiting
  WHERE waiting.user_id = sqlc.arg(user_id) AND waiting.work_id = sqlc.arg(work_id)
    AND waiting.action = 'remove' AND waiting.trakt_history_id IS NULL
    AND waiting.entries_before IS NULL);

-- name: InsertTraktRemoveOfUncertainAdd :exec
-- The Undo of a mark watched whose add was tried with no answer (D622, stage 3): Trakt may hold
-- the entry, so a removal waits carrying the entries read before the add's first try, and removes
-- the entry not among them that no play references.
INSERT INTO trakt_write (user_id, work_id, action, made_at_ms, via, entries_before)
SELECT added.user_id, added.work_id, 'remove', CAST(sqlc.arg(made_at_ms) AS INTEGER), 'history', added.entries_before
FROM trakt_write AS added
WHERE added.play_id = CAST(sqlc.arg(play_id) AS INTEGER) AND added.action = 'add' AND added.is_uncertain = 1
  AND added.entries_before IS NOT NULL;

-- name: GetTraktWriteDue :one
-- Whether a change of a title by a person is a write to their Trakt (D622 section 2): they have a
-- link, the title is a film or an episode with an id Trakt accepts (rule 4), and Trakt has not
-- refused it for good (section 8).
SELECT CAST(EXISTS (
  SELECT 1
  FROM trakt_link
  CROSS JOIN work ON work.id = sqlc.arg(work_id) AND work.kind IN ('movie', 'episode')
  WHERE trakt_link.user_id = sqlc.arg(user_id)
    AND (EXISTS (
        SELECT 1 FROM item
        WHERE item.id = work.id AND item.followed_source IN ('tmdb', 'imdb', 'tvdb')
          AND item.followed_source_id IS NOT NULL)
      OR EXISTS (
        SELECT 1 FROM item_provider_id
        WHERE item_provider_id.item_id = work.id AND item_provider_id.provider IN ('tmdb', 'imdb', 'tvdb')))
    AND NOT EXISTS (
      SELECT 1 FROM trakt_work
      WHERE trakt_work.user_id = trakt_link.user_id AND trakt_work.work_id = work.id
        AND trakt_work.is_refused = 1)) AS INTEGER) AS is_due;

-- name: GetNextTraktWrite :one
-- A person's next write to send: the oldest made, with its title's kind and, for an add, when its
-- play was played here, the time a history add carries (D622 settled list).
SELECT trakt_write.id, trakt_write.work_id, work.kind, trakt_write.action, trakt_write.play_id,
  CAST(coalesce(live_work_play.played_at_ms, trakt_write.made_at_ms) AS INTEGER) AS played_at_ms,
  trakt_write.progress_percent, trakt_write.via, trakt_write.is_uncertain, trakt_write.is_backfill,
  trakt_write.trakt_history_id, trakt_write.entries_before
FROM trakt_write
CROSS JOIN work ON work.id = trakt_write.work_id
LEFT JOIN live_work_play ON live_work_play.id = trakt_write.play_id
WHERE trakt_write.user_id = sqlc.arg(user_id)
ORDER BY trakt_write.id
LIMIT 1;

-- name: ListTraktWriters :many
-- The people with a write waiting whose link works: a link that needs linking again keeps its
-- queue and sends nothing (D622 settled list).
SELECT DISTINCT trakt_write.user_id
FROM trakt_link
CROSS JOIN trakt_write ON trakt_write.user_id = trakt_link.user_id
WHERE trakt_link.needs_link_again = 0
ORDER BY trakt_write.user_id;

-- name: UpdateTraktWriteTried :exec
-- A write tried and not answered as done: any later try of an add is a history add with Orpheum's
-- time for its play (D622 settled list), and one whose outcome is not known is uncertain until the
-- title's entries are read.
UPDATE trakt_write SET via = 'history', is_uncertain = max(is_uncertain, CAST(sqlc.arg(is_uncertain) AS INTEGER))
WHERE id = sqlc.arg(id);

-- name: UpdateTraktWriteEntriesBefore :exec
-- The title's entries at Trakt as read before an add's first try (0111).
UPDATE trakt_write SET entries_before = sqlc.arg(entries_before)
WHERE id = sqlc.arg(id);

-- name: UpdateTraktWriteUncertain :exec
-- A write sent whose outcome is unknown: the title's entries are read before it is sent again.
UPDATE trakt_write SET is_uncertain = 1 WHERE id = sqlc.arg(id) AND is_uncertain = 0;

-- name: DeleteTraktWrite :exec
-- A write Trakt answered, or one found already held, or refused for good.
DELETE FROM trakt_write WHERE id = sqlc.arg(id);

-- name: DeleteTraktWritesOfTitle :exec
-- A title Trakt refused for good: nothing of it is sent for the person again (D622 section 8).
DELETE FROM trakt_write WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id);

-- name: DeleteEveryTraktWrite :exec
-- The admin's switch turned off: what waits is dropped, not kept (D622 settled list).
DELETE FROM trakt_write WHERE user_id IN (SELECT id FROM user);

-- name: GetTraktWritesWaitingOfTitle :one
-- Whether a title has an add or a remove waiting for a person: their plays are shown with the unsent
-- writes laid over them (D622 section 8), and a play waiting to be sent is not taken by section 5.
SELECT CAST(coalesce(max(action = 'add'), 0) AS INTEGER) AS has_add,
  CAST(coalesce(max(action = 'remove'), 0) AS INTEGER) AS has_remove
FROM trakt_write
WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id);

-- name: ListTraktTitlesWaiting :many
-- The titles of a person with a write waiting, each with whether an add and a removal of the whole
-- title wait: a history read of Trakt brings back no title a removal waits for, and takes no entry
-- of a title an add waits for that no play here references (D622, stage 3).
SELECT work_id, CAST(max(action = 'add') AS INTEGER) AS has_add,
  CAST(max(action = 'remove' AND trakt_history_id IS NULL) AS INTEGER) AS has_remove
FROM trakt_write
WHERE user_id = sqlc.arg(user_id)
GROUP BY work_id
ORDER BY work_id;

-- name: ListTraktBackfillPlays :many
-- A person's plays from before they linked that their Trakt holds no entry for and no write waits
-- to send, oldest first: what the offer at linking sends when they answer yes (D622 section 9). A
-- play read from Trakt is there already. A carried play is a viewing the person had of another title
-- before its file was filed anew as this one (D671 section 7): carried_from_work_id names that title,
-- a film or an episode a file of this title is filed as by another kind of library, of which the
-- person held a play before this one was made, live or retired by anything but a mark unwatched (its
-- viewing went to Trakt or was taken from there); 0 for none, as for every play not carried and for
-- migration 0110's, which are a title's own. Retired plays are read, the history this is about.
SELECT live_work_play.id, live_work_play.work_id, live_work_play.played_at_ms,
  CAST(CASE WHEN live_work_play.how = 'carried' THEN coalesce((
    SELECT min(viewed_before.work_id)
    FROM version AS own_version
    CROSS JOIN file_filing AS own_filing ON own_filing.version_id = own_version.id
    CROSS JOIN file_filing AS other_filing ON other_filing.file_id = own_filing.file_id
      AND other_filing.library_kind <> own_filing.library_kind
    CROSS JOIN version AS other_version ON other_version.id = other_filing.version_id
      AND other_version.work_id <> own_version.work_id
    CROSS JOIN work AS other_work ON other_work.id = other_version.work_id AND other_work.kind IN ('movie', 'episode')
    CROSS JOIN work_play AS viewed_before ON viewed_before.user_id = live_work_play.user_id
      AND viewed_before.work_id = other_work.id AND viewed_before.id < live_work_play.id
      AND viewed_before.removed_why IS NOT 'unwatched'
    WHERE own_version.work_id = live_work_play.work_id), 0) ELSE 0 END AS INTEGER) AS carried_from_work_id
FROM live_work_play
CROSS JOIN trakt_link ON trakt_link.user_id = live_work_play.user_id
WHERE live_work_play.user_id = sqlc.arg(user_id) AND live_work_play.trakt_history_id IS NULL
  AND live_work_play.how <> 'trakt' AND live_work_play.played_at_ms < trakt_link.linked_at_ms
  AND NOT EXISTS (SELECT 1 FROM trakt_write WHERE trakt_write.play_id = live_work_play.id)
ORDER BY live_work_play.played_at_ms, live_work_play.id;

-- name: DeleteTraktBackfillsBeforeTheLast :exec
-- Once Trakt is seen to hold one entry for a title however often it is played, the offer at linking
-- sends only the last play of each title (D622 section 9): the earlier waiting are dropped, but for
-- one already sent whose outcome is unknown.
DELETE FROM trakt_write
WHERE trakt_write.user_id = sqlc.arg(user_id) AND trakt_write.is_backfill = 1 AND trakt_write.action = 'add'
  AND trakt_write.is_uncertain = 0
  AND EXISTS (
    SELECT 1 FROM trakt_write AS later
    WHERE later.user_id = trakt_write.user_id AND later.work_id = trakt_write.work_id
      AND later.is_backfill = 1 AND later.action = 'add' AND later.id > trakt_write.id
  );

-- name: DeleteTraktWritesOfUser :exec
-- Unlinking drops the unsent writes (D622 section 12), and a person's removal, which unlinks first.
DELETE FROM trakt_write WHERE user_id = sqlc.arg(user_id);

-- name: UpsertTraktWork :exec
-- What Orpheum keeps of a title at a person's Trakt, as last learned.
INSERT INTO trakt_work (user_id, work_id, trakt_item_id, line, sent_trakt_at_ms, is_refused)
VALUES (sqlc.arg(user_id), sqlc.arg(work_id), sqlc.narg(trakt_item_id), sqlc.narg(line),
  sqlc.narg(sent_trakt_at_ms), sqlc.arg(is_refused))
ON CONFLICT (user_id, work_id) DO UPDATE SET trakt_item_id = excluded.trakt_item_id, line = excluded.line,
  sent_trakt_at_ms = excluded.sent_trakt_at_ms, is_refused = excluded.is_refused
-- Only when it changes something (D303, DL9).
WHERE (trakt_work.trakt_item_id, trakt_work.line, trakt_work.sent_trakt_at_ms, trakt_work.is_refused)
  IS NOT (excluded.trakt_item_id, excluded.line, excluded.sent_trakt_at_ms, excluded.is_refused);

-- name: KeepTraktPauseSettled :exec
-- Trakt's time of the latest pause of a title Orpheum has settled, the rest of what is kept
-- unchanged: one it sent, as Trakt's saved pauses said it when read back once after sending, or one
-- it took as a resume point, which is not taken again (D622 section 11 and its settled list).
INSERT INTO trakt_work (user_id, work_id, sent_trakt_at_ms)
VALUES (sqlc.arg(user_id), sqlc.arg(work_id), sqlc.arg(sent_trakt_at_ms))
ON CONFLICT (user_id, work_id) DO UPDATE SET sent_trakt_at_ms = excluded.sent_trakt_at_ms
-- Only when it changes something (D303, DL9).
WHERE trakt_work.sent_trakt_at_ms IS NOT excluded.sent_trakt_at_ms;

-- name: GetTraktWork :one
-- What Orpheum keeps of a title at a person's Trakt.
SELECT trakt_item_id, line, sent_trakt_at_ms, is_refused
FROM trakt_work
WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id);

-- name: DeleteTraktWorksOfUser :exec
-- Unlinking drops what was kept of the titles at Trakt (D622 section 12), and a person's removal.
DELETE FROM trakt_work WHERE user_id = sqlc.arg(user_id);

-- name: ListTraktFilmLines :many
-- The films at a person's Trakt whose line in the watched list was kept (D622 section 7): each title
-- here, Trakt's own id of the film and its line as last read.
SELECT work_id, CAST(trakt_item_id AS INTEGER) AS trakt_item_id, CAST(line AS TEXT) AS line
FROM trakt_work
WHERE user_id = sqlc.arg(user_id) AND line IS NOT NULL AND trakt_item_id IS NOT NULL
ORDER BY work_id;

-- name: KeepTraktWorkListed :exec
-- A title here as a read of a person's Trakt last found it (D622 section 7): Trakt's own id of the
-- film or episode, the show an episode's entries were read under, and a film's line in the watched
-- list, NULL once the film is gone from it.
INSERT INTO trakt_work (user_id, work_id, trakt_item_id, trakt_show_id, line)
VALUES (sqlc.arg(user_id), sqlc.arg(work_id), sqlc.narg(trakt_item_id), sqlc.narg(trakt_show_id), sqlc.narg(line))
ON CONFLICT (user_id, work_id) DO UPDATE SET
  trakt_item_id = coalesce(excluded.trakt_item_id, trakt_work.trakt_item_id),
  trakt_show_id = coalesce(excluded.trakt_show_id, trakt_work.trakt_show_id), line = excluded.line
-- Only when it changes something (D303, DL9).
WHERE (coalesce(excluded.trakt_item_id, trakt_work.trakt_item_id),
    coalesce(excluded.trakt_show_id, trakt_work.trakt_show_id), excluded.line)
  IS NOT (trakt_work.trakt_item_id, trakt_work.trakt_show_id, trakt_work.line);

-- name: ListTraktWorksOfShow :many
-- The titles here whose entries were last read under a show at a person's Trakt.
SELECT work_id
FROM trakt_work
WHERE user_id = sqlc.arg(user_id) AND trakt_show_id = sqlc.arg(trakt_show_id)
ORDER BY work_id;

-- name: ListTraktShowLines :many
-- The shows at a person's Trakt, their lines in the watched list as last read (D622 section 7) and
-- the mark of the series here each matched then (D748 section 2).
SELECT trakt_show_id, line, series_mark
FROM trakt_show
WHERE user_id = sqlc.arg(user_id)
ORDER BY trakt_show_id;

-- name: SetTraktShowLine :exec
-- A show's line in the watched list of a person's Trakt, as read, and the mark of the series here it
-- matched when its entries were (D748 section 2).
INSERT INTO trakt_show (user_id, trakt_show_id, line, series_mark)
VALUES (sqlc.arg(user_id), sqlc.arg(trakt_show_id), sqlc.arg(line), sqlc.arg(series_mark))
ON CONFLICT (user_id, trakt_show_id) DO UPDATE SET line = excluded.line, series_mark = excluded.series_mark
-- Only when it changes something (D303, DL9).
WHERE (trakt_show.line, trakt_show.series_mark) IS NOT (excluded.line, excluded.series_mark);

-- name: DeleteTraktShowLine :exec
-- A show gone from the watched list of a person's Trakt.
DELETE FROM trakt_show WHERE user_id = sqlc.arg(user_id) AND trakt_show_id = sqlc.arg(trakt_show_id);

-- name: DeleteTraktShowsOfUser :exec
-- Unlinking drops the shows' lines kept of the person's Trakt (D622 section 12), and their removal.
DELETE FROM trakt_show WHERE user_id = sqlc.arg(user_id);
