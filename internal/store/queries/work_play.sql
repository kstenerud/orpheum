-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A person's plays of a title, each referencing the entry at Trakt that holds it once there is one
-- (D622 sections 4 to 6; schema.md, work_play). A title's count is the number of its plays. The
-- playback package writes them (D622, stage 2).

-- name: InsertWorkPlay :one
-- One play of a title, by Orpheum's clock and how it came; from Trakt, with the entry that holds it.
INSERT INTO work_play (user_id, work_id, played_at, how, trakt_history_id, trakt_watched_at)
VALUES (sqlc.arg(user_id), sqlc.arg(work_id), sqlc.arg(played_at), sqlc.arg(how),
  sqlc.narg(trakt_history_id), sqlc.narg(trakt_watched_at))
RETURNING id;

-- name: ListWorkPlays :many
-- A person's plays of a title, in the order they were held.
SELECT id, played_at, how, trakt_history_id, trakt_watched_at
FROM work_play
WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id)
ORDER BY id;

-- name: CountWorkPlays :one
-- How many times a person watched a title (D622 section 6).
SELECT count(*) AS plays
FROM work_play
WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id);

-- name: GetWorkPlayByTraktHistoryID :one
-- The play here that references an entry at Trakt: a play is matched to an entry by its id alone
-- (D622 section 4).
SELECT id, work_id, played_at, how, trakt_watched_at
FROM work_play
WHERE user_id = sqlc.arg(user_id) AND trakt_history_id = sqlc.arg(trakt_history_id);

-- name: UpdateWorkPlayTraktEntry :exec
-- The entry at Trakt that holds a play, and Trakt's time for it: an answer to a play sent, or an
-- entry that superseded the one it referenced (D622 section 5).
UPDATE work_play SET trakt_history_id = sqlc.arg(trakt_history_id), trakt_watched_at = sqlc.arg(trakt_watched_at)
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id)
  AND (trakt_history_id, trakt_watched_at) IS NOT (sqlc.arg(trakt_history_id), sqlc.arg(trakt_watched_at));

-- name: DeleteWorkPlay :exec
-- One play whose entry is gone from Trakt, or superseded (D622 section 5). A write naming it goes
-- first (trakt_write.play_id restricts).
DELETE FROM work_play WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id);

-- name: DeleteWorkPlaysOfTitle :exec
-- Every play of a title: a mark unwatched (D622 section 3), or Trakt holding none of it (section 5).
DELETE FROM work_play WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id);

-- name: DeleteWorkPlaysOfUser :exec
-- A person's removal (D173 section 4.6), after their writes to Trakt went with their link.
DELETE FROM work_play WHERE user_id = sqlc.arg(user_id);

-- name: ListWorkPlaysOfWorks :many
-- A person's plays of some titles, those that hold any, in the order they were held: a mark by hand
-- answers them for its Undo. The titles drive, by CROSS JOIN.
SELECT work_play.work_id, work_play.id, work_play.played_at, work_play.how, work_play.trakt_history_id,
  work_play.trakt_watched_at
FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)) AS listed
CROSS JOIN work_play ON work_play.user_id = sqlc.arg(user_id) AND work_play.work_id = listed.value
ORDER BY work_play.work_id, work_play.id;

-- name: InsertHandPlays :exec
-- A mark watched by hand (D370 section 4) adds one play, at the mark, to each title that holds none:
-- a title already watched keeps its plays (D622 section 6).
INSERT INTO work_play (user_id, work_id, played_at, how)
SELECT DISTINCT CAST(sqlc.arg(user_id) AS INTEGER), work.id, CAST(sqlc.arg(played_at) AS INTEGER), 'hand'
FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)) AS marked
CROSS JOIN work ON work.id = marked.value AND work.kind IN ('movie', 'episode', 'other')
WHERE NOT EXISTS (
  SELECT 1 FROM work_play AS held WHERE held.user_id = sqlc.arg(user_id) AND held.work_id = work.id);

-- name: DeleteWorkPlaysOfWorks :exec
-- Every play of some titles: a mark unwatched by hand (D622 section 3).
DELETE FROM work_play
WHERE user_id = sqlc.arg(user_id)
  AND work_id IN (SELECT value FROM json_each(CAST(sqlc.arg(work_ids_json) AS TEXT)));

-- name: RestoreWorkPlays :exec
-- An undo puts back plays of titles as they were held before a mark by hand, each named [title id,
-- played_at, how, trakt_history_id, trakt_watched_at]; a title one does not mark is passed over.
INSERT INTO work_play (user_id, work_id, played_at, how, trakt_history_id, trakt_watched_at)
SELECT CAST(sqlc.arg(user_id) AS INTEGER), work.id, json_extract(restored.value, '$[1]'),
  json_extract(restored.value, '$[2]'), json_extract(restored.value, '$[3]'), json_extract(restored.value, '$[4]')
FROM json_each(CAST(sqlc.arg(plays_json) AS TEXT)) AS restored
CROSS JOIN work ON work.id = json_extract(restored.value, '$[0]') AND work.kind IN ('movie', 'episode', 'other')
ORDER BY restored.key;
