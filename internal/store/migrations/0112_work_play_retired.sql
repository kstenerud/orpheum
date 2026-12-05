-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A play that goes is retired, not deleted (D622, settled list, the owner 2026-12-05): wherever a
-- play went, by a mark unwatched here, an entry gone at Trakt or a supersede, it is now marked with
-- when, by Orpheum's clock in Unix milliseconds, and why, and no longer counts or shows. An entry that
-- shows again at Trakt brings back the play retired with it; an Undo brings back what its mark retired;
-- plays retired as unwatched or gone are deleted for good after 30 days, superseded ones kept.
--
-- A rebuild, since 0110 made the uniqueness of a person's entry at Trakt a table constraint, which
-- cannot be made partial in place: a superseded play keeps the id of the entry that replaced it, which
-- the newer, live play holds too, so the uniqueness is over live plays alone (standards/sql.md section
-- 6). Its rows and its sequence are carried, so a play keeps its id and an id is never given twice,
-- and trakt_write's reference to work_play(id), by name, holds across the rebuild.
--
-- A write waiting for Trakt goes with its play when the play is retired as when it is deleted (0111;
-- D622 settled list): a trigger does on the retirement what the cascade does on the delete.
--
-- live_work_play is the plays that count, which every reader reads (D173). No released server reads
-- work_play (0110 came after v0.8.28): the step does not raise the compatible version (migrations.md,
-- Additive changes).
CREATE TABLE work_play_new (                                -- class A (D622)
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id          INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  played_at        INTEGER NOT NULL,        -- its source's clock, Unix milliseconds
  how              TEXT NOT NULL CHECK (how IN ('play', 'hand', 'trakt', 'carried')),
  trakt_history_id INTEGER,                 -- the entry at Trakt that holds it; NULL for none yet
  trakt_watched_at INTEGER,                 -- Trakt's clock for that entry, Unix milliseconds; never
                                            -- compared with played_at (D622 section 10)
  removed_at       INTEGER,                 -- when it was retired, Orpheum's clock, Unix ms; NULL live
  removed_why      TEXT CHECK (removed_why IN ('unwatched', 'gone', 'superseded')),
  CHECK ((removed_at IS NULL) = (removed_why IS NULL))
) STRICT;
INSERT INTO work_play_new (id, user_id, work_id, played_at, how, trakt_history_id, trakt_watched_at)
SELECT id, user_id, work_id, played_at, how, trakt_history_id, trakt_watched_at
FROM work_play;
DELETE FROM sqlite_sequence WHERE name = 'work_play_new';
INSERT INTO sqlite_sequence (name, seq) SELECT 'work_play_new', seq FROM sqlite_sequence WHERE name = 'work_play';
DROP TABLE work_play;
ALTER TABLE work_play_new RENAME TO work_play;
-- A person's plays of a title.
CREATE INDEX work_play_title ON work_play(user_id, work_id);
-- One live play a person holds an entry at Trakt; a retired play may share it (the supersede).
CREATE UNIQUE INDEX work_play_live_entry ON work_play(user_id, trakt_history_id) WHERE removed_at IS NULL;
-- A retired play an entry seen again at Trakt brings back.
CREATE INDEX work_play_retired_entry ON work_play(user_id, trakt_history_id) WHERE removed_at IS NOT NULL;
-- The plays retired long enough ago to be deleted for good.
CREATE INDEX work_play_retired ON work_play(removed_at) WHERE removed_at IS NOT NULL;

CREATE VIEW live_work_play AS
SELECT id, user_id, work_id, played_at, how, trakt_history_id, trakt_watched_at
FROM work_play
WHERE removed_at IS NULL;

CREATE TRIGGER work_play_retired_au AFTER UPDATE OF removed_at ON work_play
WHEN new.removed_at IS NOT NULL AND old.removed_at IS NULL BEGIN
  DELETE FROM trakt_write WHERE play_id = new.id;
END;
