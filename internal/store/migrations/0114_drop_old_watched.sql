-- SPDX-License-Identifier: AGPL-3.0-or-later
-- orpheum:raises-compatible-version
-- For a linked person Trakt is the truth, and a title's watches are its plays (D622 section 6, stage
-- 7): how many times it was watched, when last and how are read from work_play, and a watch at Trakt
-- before a mark unwatched here is passed over by the mark itself and the plays it retired. The four
-- columns 0108 added to work_watched for them, play_count, last_watched_at, source and unmarked_at,
-- go; so do trakt_sent, the marks once told to Trakt, which the queue trakt_write replaced, and
-- trakt_play, the history once read whole from Trakt, which the read by changed lines replaced.
--
-- A rebuild, since a column with a CHECK cannot be dropped in place (standards/sql.md section 5): the
-- marks are carried, each its two times. No index, trigger or view names work_watched. It raises the
-- compatible version, since an older binary writes the columns that go (migrations.md, Expand, then
-- contract).
CREATE TABLE work_watched_new (                             -- class A (D370)
  user_id    INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id    INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  -- When it became watched, by playing or by hand; NULL while it is not.
  watched_at INTEGER,
  -- When its person last marked it by hand, watched or unwatched; NULL for never. A position in one
  -- of its files watched at or before it is not where it resumes.
  marked_at  INTEGER,
  -- A row says something: watched, or marked unwatched.
  CHECK (watched_at IS NOT NULL OR marked_at IS NOT NULL),
  PRIMARY KEY (user_id, work_id)
) WITHOUT ROWID, STRICT;
INSERT INTO work_watched_new (user_id, work_id, watched_at, marked_at)
SELECT user_id, work_id, watched_at, marked_at FROM work_watched;
DROP TABLE work_watched;
ALTER TABLE work_watched_new RENAME TO work_watched;

DROP TABLE trakt_sent;
DROP TABLE trakt_play;
