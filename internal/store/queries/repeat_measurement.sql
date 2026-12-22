-- SPDX-License-Identifier: AGPL-3.0-or-later
-- The fingerprint detector's seasons (D101, D115; plans/media-segments.md): which videos of each
-- season of an aired ordering its sound can be compared across, and which of their bytes were.

-- name: ListSeasonVideos :many
-- The live videos of each season, a group of a series' aired ordering, whose sound can be measured,
-- by season, node and file, with their kept probe and their bytes' newest measurement, its version
-- 0 and its outcome empty when there is none, so the detector asks the raises which are owed one
-- (D649 section 1): a video filed as an episode in a live version, read at its own place in a
-- library, probed with a length, with a sound track. group_id 0 lists every season's; another lists
-- that season's alone.
SELECT DISTINCT CAST(position.grp_id AS INTEGER) AS group_id, own.node_id, version.work_id, f.id AS file_id, f.payload_hash,
  file_probe.probe_json,
  CAST(coalesce(measured.version, 0) AS INTEGER) AS measured_version,
  CAST(coalesce(measured.outcome, '') AS TEXT) AS measured_outcome
FROM ordering
CROSS JOIN position ON position.ordering_id = ordering.id
CROSS JOIN item AS episode ON episode.id = position.work_id
CROSS JOIN version ON version.work_id = position.work_id
CROSS JOIN file_filing ON file_filing.version_id = version.id
CROSS JOIN file AS f ON f.id = file_filing.file_id
CROSS JOIN file_place ON file_place.file_id = f.id
CROSS JOIN place AS own ON own.id = file_place.place_id
CROSS JOIN file_probe ON file_probe.file_id = f.id
LEFT JOIN repeat_measurement AS measured
  ON measured.payload_hash = f.payload_hash AND measured.version = (SELECT max(newest.version)
    FROM repeat_measurement AS newest WHERE newest.payload_hash = f.payload_hash)
WHERE ordering.name = 'aired' AND position.grp_id IS NOT NULL
  AND (position.grp_id = sqlc.arg(group_id) OR sqlc.arg(group_id) = 0)
  AND episode.kind = 'episode' AND episode.removed_at_ms IS NULL AND version.removed_at_ms IS NULL
  AND file_filing.filing = 'listed' AND f.sidecar_kind IS NULL AND f.payload_hash IS NOT NULL
  AND own.removed_at_ms IS NULL AND own.read_outcome = 'read' AND file_probe.duration_ms > 0
  AND EXISTS (SELECT 1 FROM stream WHERE stream.video_file = f.id AND stream.kind = 'audio')
  AND EXISTS (SELECT 1 FROM library_place WHERE library_place.place_id = own.id)
ORDER BY position.grp_id, own.node_id, f.id;

-- name: UpsertRepeatMeasurement :exec
-- A video's bytes measured at a version: what the comparison found, or FFmpeg's failure.
INSERT INTO repeat_measurement (payload_hash, version, outcome, failure, measured_at_ms)
VALUES (sqlc.arg(payload_hash), sqlc.arg(version), sqlc.arg(outcome), sqlc.narg(failure), sqlc.arg(measured_at_ms))
ON CONFLICT (payload_hash, version) DO UPDATE SET
  outcome = excluded.outcome, failure = excluded.failure, measured_at_ms = excluded.measured_at_ms
WHERE (repeat_measurement.outcome, repeat_measurement.failure) IS NOT (excluded.outcome, excluded.failure);

-- name: DeleteRepeatMeasurements :execrows
-- What was measured of a video's bytes, at every version: a discarding rescan throws it out, to be
-- measured again (D535 section 6).
DELETE FROM repeat_measurement WHERE payload_hash = sqlc.arg(payload_hash);

-- name: ForgetFailedRepeatMeasurementsOfFiles :execrows
-- The failed measurements of the bytes of the files named, a JSON array of ids, at every version:
-- every rescan forgets them, and their seasons are measured again; one that found repeats, or found
-- none, is an answer and stays (D535 section 8).
DELETE FROM repeat_measurement
WHERE outcome = 'failed' AND payload_hash IN (SELECT file.payload_hash FROM file
  WHERE file.id IN (SELECT value FROM json_each(CAST(sqlc.arg(file_ids_json) AS TEXT))));
