-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A person's plays, and what is still to tell their Trakt (D622, stage 1B): for a linked person
-- Trakt is the truth of what is watched, and each play held here references the entry at Trakt that
-- holds it, by Trakt's history id (D622 sections 4 to 6). Nothing reads or writes these tables yet;
-- the watched marks stay as they are until a later step.
--
-- work_play is one row a play a person holds of a title: when, by Orpheum's clock, and how it came.
-- A play from Trakt carries Trakt's history id and Trakt's own time for it, which is compared only
-- with Trakt's times, never with played_at (D622 section 10). The count a title shows is the number
-- of its plays (section 6).
--
-- trakt_write is the durable queue of section 8: each change made here that Trakt is to be told, in
-- the order it was made, sent at most one a second for a person. A write sent whose outcome is
-- unknown is marked uncertain, and the title's entries are read before it is sent again. A write of
-- a play from before linking is a backfill (section 9).
--
-- trakt_work is what Orpheum keeps of each title at a person's Trakt: Trakt's own id of the film or
-- episode, its line in the watched list as last read (the basis of section 7's diff), Trakt's time of
-- the last play or pause Orpheum sent (section 11), and whether Trakt refused the title for good,
-- after which it is Orpheum's own (section 8).
--
-- Every watched mark is carried as its plays: one at its first watch, as the mark says it came (by
-- playing, by hand or from Trakt), "carried" where the mark never said; and a second, "carried", at
-- its last watch where it was watched twice or more and its last watch is not its first. The marks keep only those two times, so a mark watched five times carries two plays. No
-- carried play references Trakt: every link reads its history again, its stamp cleared, and the plays
-- are matched to Trakt's entries from that read.
--
-- trakt_play gains Trakt's id of the film or episode a play was of, so one title's entries can be
-- read; trakt_link gains the answer to section 9's offer at linking, to send what was watched here
-- before.
--
-- New tables, columns added in place with a default or nullable, and rows: an older binary reads
-- none of them, so the step does not raise the compatible version (migrations.md, Additive changes).
CREATE TABLE work_play (                                    -- class A (D622)
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id          INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  played_at        INTEGER NOT NULL,        -- Orpheum's clock, Unix milliseconds
  how              TEXT NOT NULL CHECK (how IN ('play', 'hand', 'trakt', 'carried')),
  trakt_history_id INTEGER,                 -- the entry at Trakt that holds it; NULL for none yet
  trakt_watched_at INTEGER,                 -- Trakt's clock for that entry, Unix milliseconds; never
                                            -- compared with played_at (D622 section 10)
  UNIQUE (user_id, trakt_history_id)
) STRICT;
-- A person's plays of a title: a title's count and its page, and the plays matched to its entries.
CREATE INDEX work_play_title ON work_play(user_id, work_id);

-- The play a write names is deleted only after the write: a play is not deleted while a write still
-- names it (standards/sql.md section 6, ON DELETE RESTRICT), so whatever removes a play removes or
-- sends the writes naming it first. A write that removes plays at Trakt names no play, as the plays
-- here go with the mark unwatched that made it (D622 section 3).
CREATE TABLE trakt_write (                                  -- class A (D622)
  id           INTEGER PRIMARY KEY AUTOINCREMENT,  -- the order the writes were made, and are sent
  user_id      INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id      INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  action       TEXT NOT NULL CHECK (action IN ('add', 'remove')),
  play_id      INTEGER REFERENCES work_play(id) ON DELETE RESTRICT,  -- the play an add sends
  at           INTEGER NOT NULL,            -- when it was made, Orpheum's clock, Unix milliseconds
  progress     REAL,                        -- a scrobble's percent watched; NULL for a history write
  via          TEXT NOT NULL CHECK (via IN ('scrobble', 'history')),
  is_uncertain INTEGER NOT NULL DEFAULT 0 CHECK (is_uncertain IN (0, 1)),  -- sent, outcome unknown
  is_backfill  INTEGER NOT NULL DEFAULT 0 CHECK (is_backfill IN (0, 1))    -- a play from before linking
) STRICT;
-- A person's writes in the order made, and those of one title: the next to send, and whether a
-- title has an add or a remove waiting.
CREATE INDEX trakt_write_title ON trakt_write(user_id, work_id);
-- The writes naming a play, which go before it.
CREATE INDEX trakt_write_play ON trakt_write(play_id);

CREATE TABLE trakt_work (                                   -- class A (D622)
  user_id       INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id       INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  trakt_item_id INTEGER,                    -- Trakt's own id of the film or episode
  line          TEXT,                       -- its line in the watched list as last read (section 7)
  sent_trakt_at INTEGER,                    -- Trakt's time of the last play or pause sent (section 11)
  is_refused    INTEGER NOT NULL DEFAULT 0 CHECK (is_refused IN (0, 1)),  -- Trakt does not know it
  PRIMARY KEY (user_id, work_id)
) WITHOUT ROWID, STRICT;

ALTER TABLE trakt_play ADD COLUMN trakt_item_id INTEGER;
ALTER TABLE trakt_link ADD COLUMN history_offer TEXT NOT NULL DEFAULT 'asked'
  CHECK (history_offer IN ('asked', 'send', 'declined', 'done'));

INSERT INTO work_play (user_id, work_id, played_at, how)
SELECT user_id, work_id, watched_at, coalesce(source, 'carried')
FROM work_watched
WHERE watched_at IS NOT NULL
ORDER BY user_id, work_id;
INSERT INTO work_play (user_id, work_id, played_at, how)
SELECT user_id, work_id, last_watched_at, 'carried'
FROM work_watched
WHERE watched_at IS NOT NULL AND play_count >= 2 AND last_watched_at IS NOT NULL
  AND last_watched_at != watched_at
ORDER BY user_id, work_id;

UPDATE trakt_link SET watched_stamp = NULL WHERE watched_stamp IS NOT NULL;
