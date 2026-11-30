-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A player's failure that is a file's fault, for the admin's list of files that failed (D583
-- section 6, D590 section 1): one row for each file and each code, with the newest report's words,
-- the version it was reported on, when it was first and last reported, and how many times. A chunk
-- the server could not make ('cannotMake') is the file's fault at once; a failure to decode
-- ('decode') only once a second device has failed so on the file, so the row keeps the one device
-- that has, NULL once a second has (and for 'cannotMake', which waits for none). It goes with the
-- file. A new table, which an older binary never reads: the step does not raise the compatible
-- version (migrations.md, Additive changes).
CREATE TABLE player_failure (                               -- class O (D590 section 1)
  file_id           INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
  code              TEXT NOT NULL CHECK (code IN ('cannotMake', 'decode')),
  failure           TEXT NOT NULL,                          -- the newest report's words
  failed_on_version TEXT NOT NULL,                          -- the server's version it was last reported on
  first_failed_at   INTEGER NOT NULL,
  last_failed_at    INTEGER NOT NULL CHECK (last_failed_at >= first_failed_at),
  failure_count     INTEGER NOT NULL CHECK (failure_count > 0),
  sole_device_id    INTEGER,                                -- the one device that failed so; NULL once a second has
  PRIMARY KEY (file_id, code)
) WITHOUT ROWID, STRICT;
