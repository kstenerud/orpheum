-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A person's plays of a title, each referencing the entry at Trakt that holds it once there is one
-- (D622 sections 4 to 6; schema.md, work_play). A title's count is the number of its plays. Nothing
-- calls these yet but the store's tests (D622, stage 1B).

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
