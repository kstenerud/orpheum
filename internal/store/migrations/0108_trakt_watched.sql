-- SPDX-License-Identifier: AGPL-3.0-or-later
-- The play count, and what a person watched at Trakt (D610 section 4; plans/trakt.md, the play
-- count, the audit's findings 3, 4, 5 and 9, and stage c).
--
-- A watched mark keeps how many times the title was watched, when last, and how that last watch
-- came: by playing, by hand or from Trakt. watched_at stays the first watch since the title was last
-- marked unwatched, which Next Up orders by; unmarked_at is when it was last marked unwatched by
-- hand, and a watch at Trakt older than it is not counted. Every mark already kept counts one: a
-- mark kept only says the title was watched, not how often (the logged completions miss every
-- finish by the watched point). Its last watch is its first, by hand where the last mark by hand
-- came after it, else by playing; where the last mark by hand came before the watch, it was an
-- unmark.
--
-- trakt_play is each linked person's history read from their own Trakt: one row a play, by the ids
-- Trakt gave its film or episode, matched here to titles by their own ids. trakt_link keeps what
-- Trakt last said of when the person's watching changed, so a read is made only after a change.
-- Unlinking, and a person's removal, which unlinks first, delete both.
--
-- Columns added in place, nullable or with a default, and a new table: an older binary leaves the
-- count at its default, so the step does not raise the compatible version (migrations.md, Additive
-- changes).
ALTER TABLE work_watched ADD COLUMN play_count INTEGER NOT NULL DEFAULT 0 CHECK (play_count >= 0);
ALTER TABLE work_watched ADD COLUMN last_watched_at INTEGER;
ALTER TABLE work_watched ADD COLUMN source TEXT CHECK (source IN ('play', 'hand', 'trakt'));
ALTER TABLE work_watched ADD COLUMN unmarked_at INTEGER;

UPDATE work_watched SET play_count = 1, last_watched_at = watched_at,
  source = CASE WHEN marked_at >= watched_at THEN 'hand' ELSE 'play' END
WHERE watched_at IS NOT NULL;
UPDATE work_watched SET unmarked_at = marked_at
WHERE marked_at IS NOT NULL AND (watched_at IS NULL OR marked_at < watched_at);

ALTER TABLE trakt_link ADD COLUMN watched_stamp TEXT;

CREATE TABLE trakt_play (                                   -- class A (D610)
  user_id    INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  history_id INTEGER NOT NULL,             -- Trakt's id of the play in the person's history
  kind       TEXT NOT NULL CHECK (kind IN ('movie', 'episode')),
  watched_at INTEGER NOT NULL,
  tmdb       TEXT,                         -- the ids Trakt gave the film or the episode itself
  imdb       TEXT,
  tvdb       TEXT,
  PRIMARY KEY (user_id, history_id)
) WITHOUT ROWID, STRICT;
