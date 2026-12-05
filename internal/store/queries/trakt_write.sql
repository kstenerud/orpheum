-- SPDX-License-Identifier: AGPL-3.0-or-later
-- What is still to tell a person's Trakt, in the order it was made here (D622 section 8; schema.md,
-- trakt_write), and what Orpheum keeps of each title at their Trakt (trakt_work). Nothing calls these
-- yet but the store's tests (D622, stage 1B).

-- name: InsertTraktWrite :one
-- A change made here that Trakt is to be told: a play to add, or a title's plays to remove.
INSERT INTO trakt_write (user_id, work_id, action, play_id, at, progress, via, is_backfill)
VALUES (sqlc.arg(user_id), sqlc.arg(work_id), sqlc.arg(action), sqlc.narg(play_id), sqlc.arg(at),
  sqlc.narg(progress), sqlc.arg(via), sqlc.arg(is_backfill))
RETURNING id;

-- name: GetNextTraktWrite :one
-- A person's next write to send: the oldest made.
SELECT id, work_id, action, play_id, at, progress, via, is_uncertain, is_backfill
FROM trakt_write
WHERE user_id = sqlc.arg(user_id)
ORDER BY id
LIMIT 1;

-- name: UpdateTraktWriteUncertain :exec
-- A write sent whose outcome is unknown: the title's entries are read before it is sent again.
UPDATE trakt_write SET is_uncertain = 1 WHERE id = sqlc.arg(id) AND is_uncertain = 0;

-- name: DeleteTraktWrite :exec
-- A write Trakt answered, or one found already held, or refused for good.
DELETE FROM trakt_write WHERE id = sqlc.arg(id);

-- name: GetTraktWritesWaitingOfTitle :one
-- Whether a title has an add or a remove waiting for a person: their plays are shown with the unsent
-- writes laid over them (D622 section 8), and a play waiting to be sent is not taken by section 5.
SELECT CAST(coalesce(max(action = 'add'), 0) AS INTEGER) AS has_add,
  CAST(coalesce(max(action = 'remove'), 0) AS INTEGER) AS has_remove
FROM trakt_write
WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id);

-- name: DeleteTraktWritesOfUser :exec
-- Unlinking drops the unsent writes (D622 section 12), and a person's removal, which unlinks first.
DELETE FROM trakt_write WHERE user_id = sqlc.arg(user_id);

-- name: UpsertTraktWork :exec
-- What Orpheum keeps of a title at a person's Trakt, as last learned.
INSERT INTO trakt_work (user_id, work_id, trakt_item_id, line, sent_trakt_at, is_refused)
VALUES (sqlc.arg(user_id), sqlc.arg(work_id), sqlc.narg(trakt_item_id), sqlc.narg(line),
  sqlc.narg(sent_trakt_at), sqlc.arg(is_refused))
ON CONFLICT (user_id, work_id) DO UPDATE SET trakt_item_id = excluded.trakt_item_id, line = excluded.line,
  sent_trakt_at = excluded.sent_trakt_at, is_refused = excluded.is_refused
-- Only when it changes something (D303, DL9).
WHERE (trakt_work.trakt_item_id, trakt_work.line, trakt_work.sent_trakt_at, trakt_work.is_refused)
  IS NOT (excluded.trakt_item_id, excluded.line, excluded.sent_trakt_at, excluded.is_refused);

-- name: GetTraktWork :one
SELECT trakt_item_id, line, sent_trakt_at, is_refused
FROM trakt_work
WHERE user_id = sqlc.arg(user_id) AND work_id = sqlc.arg(work_id);

-- name: DeleteTraktWorksOfUser :exec
-- Unlinking drops what was kept of the titles at Trakt (D622 section 12), and a person's removal.
DELETE FROM trakt_work WHERE user_id = sqlc.arg(user_id);
