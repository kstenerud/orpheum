-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Every list's other direction (D366 section 2), and films and series by release date (section 1):
-- each the twin of its list in browse.sql, read by the same index the other way.

-- name: ListFilmsByNameDescending :many
-- Films Z to A, as ListFilmsByName reads them A to Z, after a place in this order.
SELECT sort_key.item_id, sort_key.collation_key, item_text.name, item.year, item.identification_state, item.added_at_ms,
  EXISTS (SELECT 1 FROM guessed_match WHERE guessed_match.item_id = item.id) AS is_guessed
FROM sort_key
JOIN item ON item.id = sort_key.item_id
LEFT JOIN item_text ON item_text.item_id = sort_key.item_id AND item_text.is_original = 1
WHERE sort_key.locale = sqlc.arg(locale) AND sort_key.listing = 'movie' AND item.removed_at_ms IS NULL
  AND (sort_key.collation_key < sqlc.arg(after_key) OR (sort_key.collation_key = sqlc.arg(after_key) AND sort_key.item_id < sqlc.arg(after_id)))
  AND EXISTS (
    SELECT 1 FROM version CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY sort_key.collation_key DESC, sort_key.item_id DESC
LIMIT sqlc.arg(max_rows);

-- name: ListFilmsByAddedAscending :many
-- Films oldest first, as ListFilmsByAdded reads them newest first, by item_kind_found from its foot.
SELECT item.id AS item_id, item_text.name, item.year, item.identification_state, item.added_at_ms,
  item.found_at_ms, item.found_file_modified_at_ms,
  EXISTS (SELECT 1 FROM guessed_match WHERE guessed_match.item_id = item.id) AS is_guessed
FROM item
LEFT JOIN item_text ON item_text.item_id = item.id AND item_text.is_original = 1
WHERE item.kind = 'movie' AND item.removed_at_ms IS NULL
  AND (item.found_at_ms, item.found_file_modified_at_ms, item.id)
    > (sqlc.arg(after_found_at_ms), sqlc.arg(after_modified_at_ms), sqlc.arg(after_id))
  AND EXISTS (
    SELECT 1 FROM version CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY item.found_at_ms, item.found_file_modified_at_ms, item.id
LIMIT sqlc.arg(max_rows);

-- name: ListFilmsByReleased :many
-- Films newest released first (D366 section 1), by item_kind_released from its top. A film with no
-- date is none of these, its row value NULL; ListFilmsUndated lists it after them.
SELECT item.id AS item_id, item_text.name, item.year, item.identification_state, item.added_at_ms, item.released_on,
  EXISTS (SELECT 1 FROM guessed_match WHERE guessed_match.item_id = item.id) AS is_guessed
FROM item
LEFT JOIN item_text ON item_text.item_id = item.id AND item_text.is_original = 1
WHERE item.kind = 'movie' AND item.removed_at_ms IS NULL
  AND (item.released_on, item.id) < (CAST(sqlc.arg(before_released_on) AS INTEGER), CAST(sqlc.arg(before_id) AS INTEGER))
  AND EXISTS (
    SELECT 1 FROM version CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY item.released_on DESC, item.id DESC
LIMIT sqlc.arg(max_rows);

-- name: ListFilmsByReleasedAscending :many
-- Films oldest released first, as ListFilmsByReleased reads them newest first, by item_kind_released.
SELECT item.id AS item_id, item_text.name, item.year, item.identification_state, item.added_at_ms, item.released_on,
  EXISTS (SELECT 1 FROM guessed_match WHERE guessed_match.item_id = item.id) AS is_guessed
FROM item
LEFT JOIN item_text ON item_text.item_id = item.id AND item_text.is_original = 1
WHERE item.kind = 'movie' AND item.removed_at_ms IS NULL
  AND (item.released_on, item.id) > (CAST(sqlc.arg(after_released_on) AS INTEGER), CAST(sqlc.arg(after_id) AS INTEGER))
  AND EXISTS (
    SELECT 1 FROM version CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY item.released_on, item.id
LIMIT sqlc.arg(max_rows);

-- name: ListFilmsUndated :many
-- The films with no release date, which a sort by it lists last whichever way it runs (D366 section
-- 3), by id, from item_kind_released's NULLs.
SELECT item.id AS item_id, item_text.name, item.year, item.identification_state, item.added_at_ms, item.released_on,
  EXISTS (SELECT 1 FROM guessed_match WHERE guessed_match.item_id = item.id) AS is_guessed
FROM item
LEFT JOIN item_text ON item_text.item_id = item.id AND item_text.is_original = 1
WHERE item.kind = 'movie' AND item.released_on IS NULL AND item.removed_at_ms IS NULL AND item.id > sqlc.arg(after_id)
  AND EXISTS (
    SELECT 1 FROM version CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY item.id
LIMIT sqlc.arg(max_rows);

-- name: ListSeriesByNameDescending :many
-- Series Z to A, as ListSeriesByName reads them A to Z.
SELECT sort_key.item_id, sort_key.collation_key, item_text.name, item.year, item.identification_state,
  item.added_at_ms, EXISTS (SELECT 1 FROM guessed_match WHERE guessed_match.item_id = item.id) AS is_guessed
FROM sort_key
JOIN item ON item.id = sort_key.item_id
LEFT JOIN item_text ON item_text.item_id = sort_key.item_id AND item_text.is_original = 1
WHERE sort_key.locale = sqlc.arg(locale) AND sort_key.listing = 'series' AND item.removed_at_ms IS NULL
  AND (sort_key.collation_key < sqlc.arg(after_key) OR (sort_key.collation_key = sqlc.arg(after_key) AND sort_key.item_id < sqlc.arg(after_id)))
  AND EXISTS (
    SELECT 1 FROM series_member
    CROSS JOIN version ON version.work_id = series_member.member_work
    CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE series_member.sequence_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY sort_key.collation_key DESC, sort_key.item_id DESC
LIMIT sqlc.arg(max_rows);

-- name: ListSeriesByAddedAscending :many
-- Series oldest first, as ListSeriesByAdded reads them newest first, by item_kind_found.
SELECT item.id AS item_id, item_text.name, item.year, item.identification_state, item.added_at_ms,
  item.found_at_ms, item.found_file_modified_at_ms,
  EXISTS (SELECT 1 FROM guessed_match WHERE guessed_match.item_id = item.id) AS is_guessed
FROM item
LEFT JOIN item_text ON item_text.item_id = item.id AND item_text.is_original = 1
WHERE item.kind = 'series' AND item.removed_at_ms IS NULL
  AND (item.found_at_ms, item.found_file_modified_at_ms, item.id)
    > (sqlc.arg(after_found_at_ms), sqlc.arg(after_modified_at_ms), sqlc.arg(after_id))
  AND EXISTS (
    SELECT 1 FROM series_member
    CROSS JOIN version ON version.work_id = series_member.member_work
    CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE series_member.sequence_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY item.found_at_ms, item.found_file_modified_at_ms, item.id
LIMIT sqlc.arg(max_rows);

-- name: ListSeriesByReleased :many
-- Series newest first by their first air date (D366 section 1), by item_kind_released
-- from its top; ListSeriesUndated lists those with none after them.
SELECT item.id AS item_id, item_text.name, item.year, item.identification_state, item.added_at_ms,
  item.released_on, EXISTS (SELECT 1 FROM guessed_match WHERE guessed_match.item_id = item.id) AS is_guessed
FROM item
LEFT JOIN item_text ON item_text.item_id = item.id AND item_text.is_original = 1
WHERE item.kind = 'series' AND item.removed_at_ms IS NULL
  AND (item.released_on, item.id) < (CAST(sqlc.arg(before_released_on) AS INTEGER), CAST(sqlc.arg(before_id) AS INTEGER))
  AND EXISTS (
    SELECT 1 FROM series_member
    CROSS JOIN version ON version.work_id = series_member.member_work
    CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE series_member.sequence_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY item.released_on DESC, item.id DESC
LIMIT sqlc.arg(max_rows);

-- name: ListSeriesByReleasedAscending :many
-- Series oldest first by their first air date, by item_kind_released.
SELECT item.id AS item_id, item_text.name, item.year, item.identification_state, item.added_at_ms,
  item.released_on, EXISTS (SELECT 1 FROM guessed_match WHERE guessed_match.item_id = item.id) AS is_guessed
FROM item
LEFT JOIN item_text ON item_text.item_id = item.id AND item_text.is_original = 1
WHERE item.kind = 'series' AND item.removed_at_ms IS NULL
  AND (item.released_on, item.id) > (CAST(sqlc.arg(after_released_on) AS INTEGER), CAST(sqlc.arg(after_id) AS INTEGER))
  AND EXISTS (
    SELECT 1 FROM series_member
    CROSS JOIN version ON version.work_id = series_member.member_work
    CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE series_member.sequence_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY item.released_on, item.id
LIMIT sqlc.arg(max_rows);

-- name: ListSeriesUndated :many
-- The series with no first air date, last in a sort by it either way (D366 section 3), by id.
SELECT item.id AS item_id, item_text.name, item.year, item.identification_state, item.added_at_ms,
  item.released_on, EXISTS (SELECT 1 FROM guessed_match WHERE guessed_match.item_id = item.id) AS is_guessed
FROM item
LEFT JOIN item_text ON item_text.item_id = item.id AND item_text.is_original = 1
WHERE item.kind = 'series' AND item.released_on IS NULL AND item.removed_at_ms IS NULL
  AND item.id > sqlc.arg(after_id)
  AND EXISTS (
    SELECT 1 FROM series_member
    CROSS JOIN version ON version.work_id = series_member.member_work
    CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE series_member.sequence_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY item.id
LIMIT sqlc.arg(max_rows);

-- name: ListOtherByNameDescending :many
-- Other videos Z to A, as ListOtherByName reads them A to Z.
SELECT sort_key.item_id, sort_key.collation_key, item_text.name, item.identification_state,
  item.added_at_ms, other_video.recorded_at_ms, other_video.recorded_from, other_video.file_name
FROM sort_key
JOIN item ON item.id = sort_key.item_id
LEFT JOIN item_text ON item_text.item_id = sort_key.item_id AND item_text.is_original = 1
LEFT JOIN other_video ON other_video.work_id = sort_key.item_id
WHERE sort_key.locale = sqlc.arg(locale) AND sort_key.listing = 'other' AND item.removed_at_ms IS NULL
  AND (sort_key.collation_key < sqlc.arg(after_key) OR (sort_key.collation_key = sqlc.arg(after_key) AND sort_key.item_id < sqlc.arg(after_id)))
  AND EXISTS (
    SELECT 1 FROM version CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY sort_key.collation_key DESC, sort_key.item_id DESC
LIMIT sqlc.arg(max_rows);

-- name: ListOtherByAddedAscending :many
-- Other videos oldest added first, as ListOtherByAdded reads them newest first, by item_kind_found.
SELECT item.id AS item_id, item_text.name, item.identification_state, item.added_at_ms,
  item.found_at_ms, item.found_file_modified_at_ms, other_video.recorded_at_ms, other_video.recorded_from,
  other_video.file_name
FROM item
LEFT JOIN item_text ON item_text.item_id = item.id AND item_text.is_original = 1
LEFT JOIN other_video ON other_video.work_id = item.id
WHERE item.kind = 'other' AND item.removed_at_ms IS NULL
  AND (item.found_at_ms, item.found_file_modified_at_ms, item.id)
    > (sqlc.arg(after_found_at_ms), sqlc.arg(after_modified_at_ms), sqlc.arg(after_id))
  AND EXISTS (
    SELECT 1 FROM version CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY item.found_at_ms, item.found_file_modified_at_ms, item.id
LIMIT sqlc.arg(max_rows);

-- name: ListOtherByRecordedAscending :many
-- Other videos oldest recorded first, as ListOtherByRecorded reads them newest first, by
-- other_video_recorded from its foot.
SELECT item.id AS item_id, item_text.name, item.identification_state, item.added_at_ms,
  other_video.recorded_at_ms, other_video.recorded_from, other_video.file_name
FROM other_video
CROSS JOIN item ON item.id = other_video.work_id
LEFT JOIN item_text ON item_text.item_id = other_video.work_id AND item_text.is_original = 1
WHERE item.removed_at_ms IS NULL
  AND (other_video.recorded_at_ms, other_video.work_id) > (sqlc.arg(after_recorded_at_ms), sqlc.arg(after_id))
  AND EXISTS (
    SELECT 1 FROM version CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY other_video.recorded_at_ms, other_video.work_id
LIMIT sqlc.arg(max_rows);

-- name: ListOtherByFileNameDescending :many
-- Other videos by their files' names Z to A, as ListOtherByFileName reads them A to Z.
SELECT item.id AS item_id, other_video.file_name_key, item_text.name, item.identification_state,
  item.added_at_ms, other_video.recorded_at_ms, other_video.recorded_from, other_video.file_name
FROM other_video
CROSS JOIN item ON item.id = other_video.work_id
LEFT JOIN item_text ON item_text.item_id = other_video.work_id AND item_text.is_original = 1
WHERE item.removed_at_ms IS NULL
  AND (other_video.file_name_key, other_video.work_id)
    < (CAST(sqlc.arg(after_key) AS BLOB), CAST(sqlc.arg(after_id) AS INTEGER))
  AND EXISTS (
    SELECT 1 FROM version CROSS JOIN version_library ON version_library.version_id = version.id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
      AND (CAST(sqlc.arg(is_every_library) AS INTEGER) = 1
        OR version_library.library_id IN (SELECT value FROM json_each(CAST(sqlc.arg(library_ids_json) AS TEXT))))
  )
  AND (CAST(sqlc.narg(item_ids_json) AS TEXT) IS NULL
    OR item.id IN (SELECT value FROM json_each(CAST(sqlc.narg(item_ids_json) AS TEXT))))
ORDER BY other_video.file_name_key DESC, other_video.work_id DESC
LIMIT sqlc.arg(max_rows);
