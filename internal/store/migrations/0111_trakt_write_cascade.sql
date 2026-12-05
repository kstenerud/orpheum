-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A write waiting for a person's Trakt goes with the play it sends (D622, settled while planning the
-- build; standards/sql.md section 6): trakt_write.play_id cascades, in place of 0110's RESTRICT, so a
-- play Trakt or its person removes takes its unsent write with it, and nothing deletes in a kept
-- order. A rebuild, since a reference cannot be changed in place; its rows and its sequence are
-- carried, so the writes keep their order and an id is never given twice.
--
-- Two columns come with it. trakt_history_id is the one entry a removal names (an Undo of a mark
-- watched whose play Trakt holds, D622's settled list): such a write names no play, its play gone.
-- entries_before is the title's entries at Trakt as read before an add was first tried, a JSON array
-- of [history id, Trakt's time in Unix milliseconds]: after an outcome not known the entries are read
-- again, and an entry not among them that no play here references is the add's (D622 section 8),
-- with no time of Orpheum's compared with one of Trakt's (section 10).
--
-- Nothing older reads trakt_write but to delete a person's rows, which the new table takes as the old
-- did: the step does not raise the compatible version (migrations.md, Additive changes).
CREATE TABLE trakt_write_new (                              -- class A (D622)
  id               INTEGER PRIMARY KEY AUTOINCREMENT,  -- the order the writes were made, and are sent
  user_id          INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id          INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  action           TEXT NOT NULL CHECK (action IN ('add', 'remove')),
  play_id          INTEGER REFERENCES work_play(id) ON DELETE CASCADE,  -- the play an add sends
  at               INTEGER NOT NULL,        -- when it was made, Orpheum's clock, Unix milliseconds
  progress         REAL,                    -- a scrobble's percent watched; NULL for a history write
  via              TEXT NOT NULL CHECK (via IN ('scrobble', 'history')),
  is_uncertain     INTEGER NOT NULL DEFAULT 0 CHECK (is_uncertain IN (0, 1)),  -- sent, outcome unknown
  is_backfill      INTEGER NOT NULL DEFAULT 0 CHECK (is_backfill IN (0, 1)),   -- a play from before linking
  trakt_history_id INTEGER,                 -- the one entry a removal names; NULL for the whole title
  entries_before   TEXT                     -- the title's entries read before the first try, JSON
) STRICT;
INSERT INTO trakt_write_new (id, user_id, work_id, action, play_id, at, progress, via, is_uncertain, is_backfill)
SELECT id, user_id, work_id, action, play_id, at, progress, via, is_uncertain, is_backfill
FROM trakt_write;
DELETE FROM sqlite_sequence WHERE name = 'trakt_write_new';
INSERT INTO sqlite_sequence (name, seq) SELECT 'trakt_write_new', seq FROM sqlite_sequence WHERE name = 'trakt_write';
DROP TABLE trakt_write;
ALTER TABLE trakt_write_new RENAME TO trakt_write;
-- A person's writes in the order made, and those of one title: the next to send, and whether a
-- title has an add or a remove waiting.
CREATE INDEX trakt_write_title ON trakt_write(user_id, work_id);
-- The write naming a play, which goes with it (the cascade).
CREATE INDEX trakt_write_play ON trakt_write(play_id);
