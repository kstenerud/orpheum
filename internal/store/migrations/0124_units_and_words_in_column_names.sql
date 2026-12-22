-- SPDX-License-Identifier: AGPL-3.0-or-later
-- orpheum:raises-compatible-version
-- Every column says its unit (D783 section 2, standards/naming.md section 3): an instant, epoch
-- milliseconds on the server's clock, ends _at_ms, not _at; unavailable_place.since is
-- unavailable_since_at_ms, trakt_write.at is made_at_ms, its progress progress_percent, and
-- media_segment.confidence, a share 0 to 1, confidence_share. One word means one thing
-- (naming-audit-2026-12-21 W1, W11, S8): a node's disk is a disk, so device_reader_limit is
-- disk_reader_limit and its device_key disk_key; place.filing, which says how reading the place
-- went, is read_outcome, apart from file_filing.filing; and the path a root and a folder have on the
-- node is node_path, apart from place.path, the NFC path for display.
--
-- Each column is renamed in place (sqlite.org, ALTER TABLE RENAME COLUMN), which rewrites the
-- indexes and CHECKs that name it. The views and the triggers that name a renamed column are dropped
-- first and made again after, so that a view's own column names (item_found's found_at, the
-- triggers reading them) follow too. No stored value changes. It raises the compatible version,
-- since an older binary names the old columns (migrations.md, Expand, then contract).
DROP TRIGGER file_filing_found_ad;
DROP TRIGGER file_filing_found_ai;
DROP TRIGGER file_filing_found_au;
DROP TRIGGER item_found_au;
DROP TRIGGER library_root_folder_ai;
DROP TRIGGER place_found_ad;
DROP TRIGGER place_found_ai;
DROP TRIGGER place_found_au;
DROP TRIGGER position_found_ad;
DROP TRIGGER position_found_ai;
DROP TRIGGER position_found_au;
DROP TRIGGER version_found_ai;
DROP TRIGGER version_found_au;
DROP TRIGGER work_play_retired_au;
DROP VIEW version_library;
DROP VIEW live_work_play;
DROP VIEW library_place;
DROP VIEW item_found;
DROP VIEW file_place;
DROP INDEX place_removed_at;
DROP INDEX problem_report_made_at;

ALTER TABLE artwork RENAME COLUMN refused_at TO refused_at_ms;
ALTER TABLE artwork RENAME COLUMN removed_at TO removed_at_ms;
ALTER TABLE device RENAME COLUMN added_at TO added_at_ms;
ALTER TABLE device RENAME COLUMN last_signed_in_at TO last_signed_in_at_ms;
ALTER TABLE device RENAME COLUMN removed_at TO removed_at_ms;
ALTER TABLE device_reader_limit RENAME COLUMN set_at TO set_at_ms;
ALTER TABLE fetch_failure RENAME COLUMN failed_at TO failed_at_ms;
ALTER TABLE fetched_subtitle RENAME COLUMN fetched_at TO fetched_at_ms;
ALTER TABLE field_override RENAME COLUMN set_at TO set_at_ms;
ALTER TABLE file_sound_offset RENAME COLUMN set_at TO set_at_ms;
ALTER TABLE grant RENAME COLUMN expires_at TO expires_at_ms;
ALTER TABLE grant RENAME COLUMN issued_at TO issued_at_ms;
ALTER TABLE grant RENAME COLUMN last_used_at TO last_used_at_ms;
ALTER TABLE grant RENAME COLUMN revoked_at TO revoked_at_ms;
ALTER TABLE guessed_match RENAME COLUMN guessed_at TO guessed_at_ms;
ALTER TABLE invitation RENAME COLUMN issued_at TO issued_at_ms;
ALTER TABLE invitation RENAME COLUMN made_at TO made_at_ms;
ALTER TABLE item RENAME COLUMN added_at TO added_at_ms;
ALTER TABLE item RENAME COLUMN found_at TO found_at_ms;
ALTER TABLE item RENAME COLUMN found_file_modified_at TO found_file_modified_at_ms;
ALTER TABLE item RENAME COLUMN removed_at TO removed_at_ms;
ALTER TABLE item_hidden RENAME COLUMN hidden_at TO hidden_at_ms;
ALTER TABLE library RENAME COLUMN created_at TO created_at_ms;
ALTER TABLE library RENAME COLUMN removed_at TO removed_at_ms;
ALTER TABLE library_root RENAME COLUMN retired_at TO retired_at_ms;
ALTER TABLE limited_network RENAME COLUMN marked_at TO marked_at_ms;
ALTER TABLE link_memory RENAME COLUMN said_at TO said_at_ms;
ALTER TABLE link_memory RENAME COLUMN speed_at TO speed_at_ms;
ALTER TABLE link_memory RENAME COLUMN steadiness_at TO steadiness_at_ms;
ALTER TABLE locator RENAME COLUMN issued_at TO issued_at_ms;
ALTER TABLE loudness RENAME COLUMN measured_at TO measured_at_ms;
ALTER TABLE node RENAME COLUMN enrolled_at TO enrolled_at_ms;
ALTER TABLE node RENAME COLUMN removed_at TO removed_at_ms;
ALTER TABLE node_unconfined_leave RENAME COLUMN accepted_at TO accepted_at_ms;
ALTER TABLE other_video RENAME COLUMN recorded_at TO recorded_at_ms;
ALTER TABLE own_picture_given_up RENAME COLUMN given_up_at TO given_up_at_ms;
ALTER TABLE person_key RENAME COLUMN made_at TO made_at_ms;
ALTER TABLE place RENAME COLUMN first_seen_at TO first_seen_at_ms;
ALTER TABLE place RENAME COLUMN last_seen_at TO last_seen_at_ms;
ALTER TABLE place RENAME COLUMN modified_at TO modified_at_ms;
ALTER TABLE place RENAME COLUMN removed_at TO removed_at_ms;
ALTER TABLE play_event RENAME COLUMN happened_at TO happened_at_ms;
ALTER TABLE play_position RENAME COLUMN position_read_at TO position_read_at_ms;
ALTER TABLE play_position RENAME COLUMN updated_at TO updated_at_ms;
ALTER TABLE play_span RENAME COLUMN ended_at TO ended_at_ms;
ALTER TABLE play_span RENAME COLUMN started_at TO started_at_ms;
ALTER TABLE player_failure RENAME COLUMN first_failed_at TO first_failed_at_ms;
ALTER TABLE player_failure RENAME COLUMN last_failed_at TO last_failed_at_ms;
ALTER TABLE preference RENAME COLUMN set_at TO set_at_ms;
ALTER TABLE problem_report RENAME COLUMN made_at TO made_at_ms;
ALTER TABLE provider_response RENAME COLUMN fetched_at TO fetched_at_ms;
ALTER TABLE provider_response RENAME COLUMN last_asked_at TO last_asked_at_ms;
ALTER TABLE purged_watching RENAME COLUMN last_watched_at TO last_watched_at_ms;
ALTER TABLE realm_key RENAME COLUMN made_at TO made_at_ms;
ALTER TABLE refresh_request RENAME COLUMN requested_at TO requested_at_ms;
ALTER TABLE repeat_measurement RENAME COLUMN measured_at TO measured_at_ms;
ALTER TABLE root_scan RENAME COLUMN completed_at TO completed_at_ms;
ALTER TABLE root_state RENAME COLUMN last_scan_at TO last_scan_at_ms;
ALTER TABLE root_state RENAME COLUMN withheld_scan_started_at TO withheld_scan_started_at_ms;
ALTER TABLE secret RENAME COLUMN set_at TO set_at_ms;
ALTER TABLE setting RENAME COLUMN set_at TO set_at_ms;
ALTER TABLE subtitle_text RENAME COLUMN made_at TO made_at_ms;
ALTER TABLE trakt_link RENAME COLUMN expires_at TO expires_at_ms;
ALTER TABLE trakt_link RENAME COLUMN linked_at TO linked_at_ms;
ALTER TABLE trakt_work RENAME COLUMN sent_trakt_at TO sent_trakt_at_ms;
ALTER TABLE unknown_failure RENAME COLUMN first_failed_at TO first_failed_at_ms;
ALTER TABLE unknown_failure RENAME COLUMN last_failed_at TO last_failed_at_ms;
ALTER TABLE user RENAME COLUMN created_at TO created_at_ms;
ALTER TABLE user RENAME COLUMN removed_at TO removed_at_ms;
ALTER TABLE version RENAME COLUMN created_at TO created_at_ms;
ALTER TABLE version RENAME COLUMN removed_at TO removed_at_ms;
ALTER TABLE video_timeline RENAME COLUMN made_at TO made_at_ms;
ALTER TABLE whole_file_hash RENAME COLUMN hashed_at TO hashed_at_ms;
ALTER TABLE whole_file_hash RENAME COLUMN modified_at TO modified_at_ms;
ALTER TABLE work_play RENAME COLUMN played_at TO played_at_ms;
ALTER TABLE work_play RENAME COLUMN removed_at TO removed_at_ms;
ALTER TABLE work_play RENAME COLUMN trakt_watched_at TO trakt_watched_at_ms;
ALTER TABLE work_watched RENAME COLUMN marked_at TO marked_at_ms;
ALTER TABLE work_watched RENAME COLUMN watched_at TO watched_at_ms;

ALTER TABLE unavailable_place RENAME COLUMN since TO unavailable_since_at_ms;
ALTER TABLE trakt_write RENAME COLUMN at TO made_at_ms;
ALTER TABLE trakt_write RENAME COLUMN progress TO progress_percent;
ALTER TABLE media_segment RENAME COLUMN confidence TO confidence_share;
ALTER TABLE device_reader_limit RENAME COLUMN device_key TO disk_key;
ALTER TABLE device_reader_limit RENAME TO disk_reader_limit;
ALTER TABLE place RENAME COLUMN filing TO read_outcome;
ALTER TABLE library_root RENAME COLUMN root_path TO node_path;
ALTER TABLE node_folder RENAME COLUMN path TO node_path;

-- The two indexes named for a column take its new name.
CREATE INDEX place_removed_at_ms ON place(removed_at_ms) WHERE removed_at_ms IS NOT NULL;
CREATE INDEX problem_report_made_at_ms ON problem_report(made_at_ms);

-- The views and triggers, as they were, naming the columns' new names.
CREATE VIEW file_place AS
SELECT place.file_id, place.id AS place_id
FROM place
WHERE place.removed_at_ms IS NULL AND place.id = (
  SELECT first.id FROM place AS first
  WHERE first.file_id = place.file_id AND first.removed_at_ms IS NULL
  ORDER BY first.id <> first.file_id, first.first_seen_at_ms, first.id LIMIT 1);

CREATE VIEW item_found AS
SELECT item.id AS item_id,
  CASE WHEN item.kind = 'series' THEN coalesce((
    SELECT member.found_at_ms FROM series_member CROSS JOIN item AS member ON member.id = series_member.member_work
    WHERE series_member.sequence_id = item.id
    ORDER BY member.found_at_ms DESC, member.found_file_modified_at_ms DESC LIMIT 1
  ), 0) ELSE coalesce((
    SELECT (SELECT min(found.first_seen_at_ms) FROM place AS found WHERE found.file_id = file_place.file_id) AS first_found
    FROM version
    CROSS JOIN file_filing ON file_filing.version_id = version.id
    CROSS JOIN file_place ON file_place.file_id = file_filing.file_id
    CROSS JOIN place ON place.id = file_place.place_id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
    ORDER BY first_found, coalesce(place.modified_at_ms, 0) DESC LIMIT 1
  ), 0) END AS found_at_ms,
  CASE WHEN item.kind = 'series' THEN coalesce((
    SELECT member.found_file_modified_at_ms FROM series_member
    CROSS JOIN item AS member ON member.id = series_member.member_work
    WHERE series_member.sequence_id = item.id
    ORDER BY member.found_at_ms DESC, member.found_file_modified_at_ms DESC LIMIT 1
  ), 0) ELSE coalesce((
    SELECT coalesce(place.modified_at_ms, 0)
    FROM version
    CROSS JOIN file_filing ON file_filing.version_id = version.id
    CROSS JOIN file_place ON file_place.file_id = file_filing.file_id
    CROSS JOIN place ON place.id = file_place.place_id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
    ORDER BY (SELECT min(found.first_seen_at_ms) FROM place AS found WHERE found.file_id = file_place.file_id),
      coalesce(place.modified_at_ms, 0) DESC LIMIT 1
  ), 0) END AS found_file_modified_at_ms
FROM item;

CREATE VIEW library_place AS
SELECT library_root.library_id, library.kind AS library_kind, library_root.node_id, library_root.node_path,
  place.id AS place_id, place.file_id, place.path, place.reported_path_raw, place.read_outcome, place.first_seen_at_ms
FROM place
JOIN library_root ON library_root.node_id = place.node_id AND library_root.retired_at_ms IS NULL
JOIN library ON library.id = library_root.library_id AND library.removed_at_ms IS NULL
WHERE place.removed_at_ms IS NULL
  AND place.reported_path_raw > CAST(CASE WHEN library_root.node_path = '/' THEN '/'
    ELSE library_root.node_path || '/' END AS BLOB)
  AND place.reported_path_raw < CAST(CASE WHEN library_root.node_path = '/' THEN '0'
    ELSE library_root.node_path || '0' END AS BLOB)
  AND library_root.node_path = (
    SELECT above.node_path FROM library_root AS above
    WHERE above.node_id = place.node_id AND above.retired_at_ms IS NULL
      AND place.reported_path_raw > CAST(CASE WHEN above.node_path = '/' THEN '/'
        ELSE above.node_path || '/' END AS BLOB)
      AND place.reported_path_raw < CAST(CASE WHEN above.node_path = '/' THEN '0'
        ELSE above.node_path || '0' END AS BLOB)
    ORDER BY CAST(CASE WHEN above.node_path = '/' THEN '/' ELSE above.node_path || '/' END AS BLOB) DESC
    LIMIT 1);

CREATE VIEW live_work_play AS
SELECT id, user_id, work_id, played_at_ms, how, trakt_history_id, trakt_watched_at_ms
FROM work_play
WHERE removed_at_ms IS NULL;

CREATE VIEW version_library AS
SELECT file_filing.version_id, file_filing.file_id, library_place.place_id, library_place.library_id
FROM file_filing
JOIN library_place ON library_place.file_id = file_filing.file_id
  AND library_place.library_kind = file_filing.library_kind
WHERE file_filing.version_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM system_library WHERE system_library.library_id = library_place.library_id);

CREATE TRIGGER file_filing_found_ad AFTER DELETE ON file_filing WHEN old.version_id IS NOT NULL BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id = (SELECT version.work_id FROM version WHERE version.id = old.version_id)
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER file_filing_found_ai AFTER INSERT ON file_filing WHEN new.version_id IS NOT NULL BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id = (SELECT version.work_id FROM version WHERE version.id = new.version_id)
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER file_filing_found_au AFTER UPDATE OF version_id ON file_filing
WHEN old.version_id IS NOT new.version_id BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (SELECT version.work_id FROM version WHERE version.id IN (old.version_id, new.version_id))
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER item_found_au AFTER UPDATE OF found_at_ms, found_file_modified_at_ms ON item
WHEN old.found_at_ms IS NOT new.found_at_ms OR old.found_file_modified_at_ms IS NOT new.found_file_modified_at_ms BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (SELECT series_member.sequence_id FROM series_member WHERE series_member.member_work = new.id)
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER library_root_folder_ai AFTER INSERT ON library_root BEGIN
  INSERT INTO node_folder (node_id, node_path) VALUES (new.node_id, new.node_path)
  ON CONFLICT (node_id, node_path) DO NOTHING;
END;

CREATE TRIGGER place_found_ad AFTER DELETE ON place WHEN old.file_id IS NOT NULL BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (
      SELECT version.work_id FROM file_filing CROSS JOIN version ON version.id = file_filing.version_id
      WHERE file_filing.file_id IN (old.file_id))
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER place_found_ai AFTER INSERT ON place WHEN new.file_id IS NOT NULL BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (
      SELECT version.work_id FROM file_filing CROSS JOIN version ON version.id = file_filing.version_id
      WHERE file_filing.file_id IN (new.file_id))
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER place_found_au AFTER UPDATE OF removed_at_ms, modified_at_ms, file_id ON place
WHEN old.removed_at_ms IS NOT new.removed_at_ms OR old.modified_at_ms IS NOT new.modified_at_ms
  OR old.file_id IS NOT new.file_id BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (
      SELECT version.work_id FROM file_filing CROSS JOIN version ON version.id = file_filing.version_id
      WHERE file_filing.file_id IN (old.file_id, new.file_id))
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER position_found_ad AFTER DELETE ON position BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id = (SELECT ordering.sequence_id FROM ordering WHERE ordering.id = old.ordering_id AND ordering.name = 'aired')
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER position_found_ai AFTER INSERT ON position BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id = (SELECT ordering.sequence_id FROM ordering WHERE ordering.id = new.ordering_id AND ordering.name = 'aired')
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER position_found_au AFTER UPDATE OF ordering_id, work_id ON position
WHEN old.ordering_id IS NOT new.ordering_id OR old.work_id IS NOT new.work_id BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (
      SELECT ordering.sequence_id FROM ordering
      WHERE ordering.id IN (old.ordering_id, new.ordering_id) AND ordering.name = 'aired')
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER version_found_ai AFTER INSERT ON version BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id = new.work_id
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER version_found_au AFTER UPDATE OF work_id, removed_at_ms ON version
WHEN old.work_id IS NOT new.work_id OR old.removed_at_ms IS NOT new.removed_at_ms BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (old.work_id, new.work_id)
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

CREATE TRIGGER work_play_retired_au AFTER UPDATE OF removed_at_ms ON work_play
WHEN new.removed_at_ms IS NOT NULL AND old.removed_at_ms IS NULL BEGIN
  DELETE FROM trakt_write WHERE play_id = new.id;
END;
