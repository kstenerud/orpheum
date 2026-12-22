-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A person's plays of a title, each referencing the entry at Trakt that holds it once there is one
-- (D622 sections 4 to 6; schema.md, work_play). A title's count is the number of its live plays. The
-- playback package writes them (D622, stage 2). A play that goes is retired, not deleted (D622 settled
-- list; 0112): every read of the plays that count reads live_work_play.

-- name: InsertWorkPlay :one
-- One play of a title, by its source's clock and how it came; from Trakt, with the entry that holds it.
INSERT INTO work_play (user_id, work_id, played_at_ms, how, trakt_history_id, trakt_watched_at_ms)
VALUES (sqlc.arg(user_id), sqlc.arg(work_id), sqlc.arg(played_at_ms), sqlc.arg(how),
  sqlc.narg(trakt_history_id), sqlc.narg(trakt_watched_at_ms))
RETURNING id;

-- name: ListWorkPlays :many
-- A person's live plays of a title, in the order they were held.
SELECT id, played_at_ms, how, trakt_history_id, trakt_watched_at_ms
FROM live_work_play
WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id)
ORDER BY id;

-- name: CountWorkPlays :one
-- How many times a person watched a title (D622 section 6): its live plays.
SELECT count(*) AS plays
FROM live_work_play
WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id);

-- name: GetWorkPlayByTraktHistoryID :one
-- The live play here that references an entry at Trakt: a play is matched to an entry by its id
-- alone (D622 section 4).
SELECT id, work_id, played_at_ms, how, trakt_watched_at_ms
FROM live_work_play
WHERE user_id = sqlc.arg(user_id) AND trakt_history_id = sqlc.arg(trakt_history_id);

-- name: GetComingBackWorkPlay :one
-- The play retired as unwatched or gone that references an entry at Trakt, the last retired: an
-- entry seen again brings it back (D622 settled list). A superseded play never comes back so.
SELECT id, work_id
FROM work_play
WHERE user_id = sqlc.arg(user_id) AND trakt_history_id = sqlc.arg(trakt_history_id)
  AND removed_why IN ('unwatched', 'gone')
ORDER BY removed_at_ms DESC, id DESC
LIMIT 1;

-- name: UpdateWorkPlayTraktEntry :exec
-- The entry at Trakt that holds a play, and Trakt's time for it: an answer to a play sent, or an
-- entry that superseded the one it referenced (D622 section 5), which the retired play keeps too.
UPDATE work_play SET trakt_history_id = sqlc.arg(trakt_history_id), trakt_watched_at_ms = sqlc.arg(trakt_watched_at_ms)
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id)
  AND (trakt_history_id, trakt_watched_at_ms) IS NOT (sqlc.arg(trakt_history_id), sqlc.arg(trakt_watched_at_ms));

-- name: RetireWorkPlay :exec
-- One live play retired, at removed_at_ms, for removed_why: superseded at Trakt (D622 section 5). A
-- write naming it goes with it (0112's trigger).
UPDATE work_play
SET removed_at_ms = CAST(sqlc.arg(removed_at_ms) AS INTEGER), removed_why = CAST(sqlc.arg(removed_why) AS TEXT)
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND removed_at_ms IS NULL;

-- name: RetireWorkPlaysOfWorks :exec
-- Every live play of some titles, retired as unwatched: a mark unwatched by hand (D622 section 3). A
-- write naming one goes with it (0112's trigger).
UPDATE work_play SET removed_at_ms = CAST(sqlc.arg(removed_at_ms) AS INTEGER), removed_why = 'unwatched'
WHERE user_id = sqlc.arg(user_id) AND removed_at_ms IS NULL
  AND work_id IN (SELECT value FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)));

-- name: RetireGoneWorkPlays :execrows
-- The live plays of a title whose entries are gone from Trakt, retired as gone (D622 section 5):
-- those referencing an entry history_ids_json lists, or, is_whole_title, every one, referenced or
-- not. A play whose write still waits to be sent stays: once sent, Trakt holds it.
UPDATE work_play SET removed_at_ms = CAST(sqlc.arg(removed_at_ms) AS INTEGER), removed_why = 'gone'
WHERE work_play.user_id = sqlc.arg(user_id) AND work_play.work_id = sqlc.arg(work_id)
  AND work_play.removed_at_ms IS NULL
  AND (CAST(sqlc.arg(is_whole_title) AS INTEGER) = 1
    OR work_play.trakt_history_id IN (SELECT value FROM json_each(CAST(sqlc.arg(history_ids_json) AS TEXT))))
  AND NOT EXISTS (SELECT 1 FROM trakt_write WHERE trakt_write.play_id = work_play.id);

-- name: UnretireWorkPlay :exec
-- A retired play brought back as it was: its entry seen again at Trakt, or an Undo of the mark
-- unwatched that retired it (D622 settled list).
UPDATE work_play SET removed_at_ms = NULL, removed_why = NULL
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND removed_at_ms IS NOT NULL;

-- name: ListWorkPlaysByID :many
-- A person's plays of play_ids_json, live or retired, with why one was retired: what an Undo names
-- is checked against them.
SELECT work_play.id, work_play.work_id, work_play.trakt_history_id, work_play.removed_why
FROM json_each(CAST(sqlc.arg(play_ids_json) AS TEXT)) AS listed
CROSS JOIN work_play ON work_play.id = listed.value AND work_play.user_id = sqlc.arg(user_id)
ORDER BY work_play.id;

-- name: DeleteWorkPlay :exec
-- One play a mistaken mark watched added, which its Undo takes back: never a watch, so not kept. A
-- write naming it goes first (trakt_write.play_id cascades).
DELETE FROM work_play WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id);

-- name: DeleteWorkPlaysOfUser :exec
-- A person's removal, live and retired alike (D173 section 4.6), after their writes to Trakt went
-- with their link.
DELETE FROM work_play WHERE user_id = sqlc.arg(user_id);

-- name: DeleteRetiredWorkPlays :execrows
-- The plays retired as unwatched or gone before before, deleted for good (D622 settled list: after
-- 30 days); superseded plays are kept, being watches their person never asked to remove.
DELETE FROM work_play
WHERE removed_at_ms < CAST(sqlc.arg(before) AS INTEGER) AND removed_why IN ('unwatched', 'gone');

-- name: ListWorkPlaysOfWorks :many
-- A person's live plays of some titles, those that hold any, in the order they were held: a mark by
-- hand answers their ids for its Undo. The titles drive, by CROSS JOIN.
SELECT live_work_play.work_id, live_work_play.id, live_work_play.played_at_ms, live_work_play.how,
  live_work_play.trakt_history_id, live_work_play.trakt_watched_at_ms
FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)) AS listed
CROSS JOIN live_work_play ON live_work_play.user_id = sqlc.arg(user_id) AND live_work_play.work_id = listed.value
ORDER BY live_work_play.work_id, live_work_play.id;

-- name: InsertHandPlays :exec
-- A mark watched by hand (D370 section 4) adds one play, at the mark, to each title that holds no
-- live one: a title already watched keeps its plays (D622 section 6).
INSERT INTO work_play (user_id, work_id, played_at_ms, how)
SELECT DISTINCT CAST(sqlc.arg(user_id) AS INTEGER), work.id, CAST(sqlc.arg(played_at_ms) AS INTEGER), 'hand'
FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)) AS marked
CROSS JOIN work ON work.id = marked.value AND work.kind IN ('movie', 'episode', 'other')
WHERE NOT EXISTS (
  SELECT 1 FROM live_work_play AS held WHERE held.user_id = sqlc.arg(user_id) AND held.work_id = work.id);

-- name: ForgetTraktEntriesOfUser :exec
-- Unlinking keeps a person's plays, live and retired, and forgets the entries at Trakt they
-- referenced (D622 section 12); each keeps Trakt's time of its entry, by which an entry read once
-- they link again is known as the viewing it already is (GetWorkPlayOfFormerTraktEntry).
UPDATE work_play SET trakt_history_id = NULL
WHERE user_id = sqlc.arg(user_id) AND trakt_history_id IS NOT NULL;

-- name: GetWorkPlayOfFormerTraktEntry :one
-- The live play of a title that references no entry at Trakt and kept, from an entry it referenced
-- before its person unlinked, Trakt's time of that entry: an entry read at that time is that viewing,
-- not another (2026-12-11). Trakt's times alone are compared (D622 section 10).
SELECT id
FROM live_work_play
WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id) AND trakt_history_id IS NULL
  AND trakt_watched_at_ms = sqlc.arg(trakt_watched_at_ms)
ORDER BY id
LIMIT 1;
