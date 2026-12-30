-- SPDX-License-Identifier: AGPL-3.0-or-later
-- The problem reports, each kept as gathered for the household's admin alone (D524 sections 2 to 4).

-- name: AddProblemReport :one
-- A report someone made, as gathered, with the file and sound offset it suggests, if any (D537).
INSERT INTO problem_report (user_id, made_at_ms, version, words, gathered_json, sound_file_id, sound_offset_ms)
VALUES (sqlc.arg(user_id), sqlc.arg(made_at_ms), sqlc.arg(version), sqlc.arg(words), sqlc.arg(gathered_json),
  sqlc.narg(sound_file_id), sqlc.narg(sound_offset_ms))
RETURNING id;

-- name: ListProblemReports :many
-- A page of the reports made since a time (60 days ago: one older is deleted by the next sweep), the
-- newest first, from before a report's (made_at_ms, id), at most a limit, without what was gathered:
-- Problem reports' list, paged by its cursor (D891 section 3). Who made it is named by their account's
-- name, NULL once the account is deleted. A report suggesting a file's sound offset says the file
-- and the offset (D537), the file NULL once it is deleted. seen_at_ms is NULL until an admin saw it.
SELECT problem_report.id, problem_report.user_id, user.name AS user_name, problem_report.made_at_ms,
  problem_report.version, problem_report.words, problem_report.sound_file_id, problem_report.sound_offset_ms,
  problem_report.seen_at_ms
FROM problem_report
LEFT JOIN user ON user.id = problem_report.user_id
WHERE problem_report.made_at_ms >= sqlc.arg(since)
  AND (problem_report.made_at_ms, problem_report.id)
    < (CAST(sqlc.arg(before_made_at_ms) AS INTEGER), CAST(sqlc.arg(before_id) AS INTEGER))
ORDER BY problem_report.made_at_ms DESC, problem_report.id DESC
LIMIT sqlc.arg(row_limit);

-- name: GetProblemReport :one
-- One report made since a time, with everything gathered, to render a download.
SELECT problem_report.id, problem_report.user_id, user.name AS user_name, problem_report.made_at_ms,
  problem_report.version, problem_report.words, problem_report.gathered_json
FROM problem_report
LEFT JOIN user ON user.id = problem_report.user_id
WHERE problem_report.id = sqlc.arg(id) AND problem_report.made_at_ms >= sqlc.arg(since);

-- name: CountProblemReportsByAfter :one
-- How many reports one person has made after a time: the rate a person may make them at.
SELECT count(*) FROM problem_report
WHERE user_id = sqlc.arg(user_id) AND made_at_ms > sqlc.arg(after);

-- name: CountProblemReportsUnseen :one
-- How many reports made since a time no admin has seen: the new-report notice (D837 section 8).
SELECT count(*) FROM problem_report
WHERE seen_at_ms IS NULL AND made_at_ms >= sqlc.arg(since);

-- name: SetProblemReportsSeen :execrows
-- The reports up to an id that an admin saw listed are seen at a time. One seen before keeps its time,
-- and one made after the list was read stays new.
UPDATE problem_report SET seen_at_ms = sqlc.arg(at_ms)
WHERE seen_at_ms IS NULL AND id <= sqlc.arg(newest_id);

-- name: DeleteProblemReport :execrows
-- One report the admin deleted.
DELETE FROM problem_report WHERE id = sqlc.arg(id);

-- name: DeleteProblemReportsMadeBefore :execrows
-- The reports made before a time: those past their 60 days (D524 section 4).
DELETE FROM problem_report WHERE made_at_ms < sqlc.arg(before);

-- name: ListProblemReportKnownNames :many
-- Every name in the database that can say whose a report is, of its kind, marked when it is an other
-- video's (D349 section 10): each title in each language, each library's name and root, each
-- person's, device's and node's name. A download looks for them in a report's free text (D524).
SELECT CAST('item' AS TEXT) AS kind, item_text.name AS value,
  CAST(item.kind = 'other' OR coalesce(library.kind, '') = 'other' AS INTEGER) AS is_other
FROM item_text
JOIN item ON item.id = item_text.item_id
LEFT JOIN library ON library.id = item.filing_library_id
UNION ALL
SELECT CAST('path' AS TEXT), library_root.node_path, CAST(library.kind = 'other' AS INTEGER)
FROM library_root
JOIN library ON library.id = library_root.library_id
UNION ALL
SELECT CAST('text' AS TEXT), library.name, CAST(library.kind = 'other' AS INTEGER) FROM library
UNION ALL
SELECT CAST('user' AS TEXT), user.name, CAST(0 AS INTEGER) FROM user
UNION ALL
SELECT CAST('device' AS TEXT), device.name, CAST(0 AS INTEGER) FROM device
UNION ALL
SELECT CAST('node' AS TEXT), node.name, CAST(0 AS INTEGER) FROM node;

-- name: ListProblemReportDevices :many
-- The account devices a problem report names by id, removed ones too (proposals-2026-12-02 E3c):
-- what each is and whose, never its owner's credentials: a report leaves out the lines of another
-- person's devices (D643 section 7). CROSS JOIN reads each id's row by its key.
SELECT device.id, device.user_id, device.name, device.platform, device.added_at_ms, device.last_signed_in_at_ms,
  device.removed_at_ms
FROM json_each(CAST(sqlc.arg(ids_json) AS TEXT)) AS named
CROSS JOIN device ON device.id = named.value;
