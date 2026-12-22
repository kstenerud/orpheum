-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Each audio track's loudness, as the node measured it (D226 sections 1 and 2).

-- name: ListLoudnessOfPayload :many
-- What was measured of a file's bytes, by every recipe kept: each track's sounds, or why they could
-- not be measured, each with its recipe. Which one levels a sound is the caller's: the newest at or
-- below the version wanted of its track (loudness.Levelling, D649 section 8).
SELECT payload_hash, stream_index, measured_mix, recipe, integrated_lufs, range_lu, true_peak_dbtp, failure,
  measured_at_ms
FROM loudness
WHERE payload_hash = sqlc.arg(payload_hash)
ORDER BY stream_index, measured_mix, recipe;

-- name: GetProbeOfPayload :one
-- The kept probe of a file of the bytes with payload_hash, whose facts say the version of a recipe
-- wanted of each of its tracks (D649 section 2); files of the same bytes have the same facts.
SELECT file_probe.probe_json
FROM file
CROSS JOIN file_probe ON file_probe.file_id = file.id
WHERE file.payload_hash = sqlc.arg(payload_hash)
LIMIT 1;

-- name: UpsertLoudness :exec
-- A measurement, keyed by the recipe it was made with (D536 section 3); a failure names the version it
-- happened on (D583 section 2).
INSERT INTO loudness (payload_hash, stream_index, measured_mix, recipe, integrated_lufs, range_lu, true_peak_dbtp,
  failure, failed_on_version, measured_at_ms)
VALUES (sqlc.arg(payload_hash), sqlc.arg(stream_index), sqlc.arg(measured_mix), sqlc.arg(recipe),
  sqlc.arg(integrated_lufs), sqlc.arg(range_lu), sqlc.arg(true_peak_dbtp), sqlc.arg(failure),
  sqlc.narg(failed_on_version), sqlc.arg(measured_at_ms))
ON CONFLICT (payload_hash, stream_index, measured_mix, recipe) DO UPDATE SET
  integrated_lufs = excluded.integrated_lufs, range_lu = excluded.range_lu,
  true_peak_dbtp = excluded.true_peak_dbtp, failure = excluded.failure,
  failed_on_version = excluded.failed_on_version, measured_at_ms = excluded.measured_at_ms
-- Only when it changes something (D303, DL9).
WHERE (loudness.integrated_lufs, loudness.range_lu, loudness.true_peak_dbtp, loudness.failure,
  loudness.failed_on_version, loudness.measured_at_ms)
  IS NOT (excluded.integrated_lufs, excluded.range_lu, excluded.true_peak_dbtp, excluded.failure,
    excluded.failed_on_version, excluded.measured_at_ms);

-- name: DeleteLoudnessOfSound :execrows
-- What was measured of one track of a file's bytes, both mixes, thrown out once the track's facts in
-- its probe changed: the sweep measures it again (D392 section 3).
DELETE FROM loudness WHERE payload_hash = sqlc.arg(payload_hash) AND stream_index = sqlc.arg(stream_index);

-- name: ForgetLoudnessFailuresOfFiles :execrows
-- The failed measurements of the bytes of the files named, a JSON array of ids: every rescan forgets
-- them, and the read-through sweep measures those bytes again; a measurement made stays (D535
-- section 8).
DELETE FROM loudness
WHERE failure IS NOT NULL AND payload_hash IN (SELECT file.payload_hash FROM file
  WHERE file.id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT))));
