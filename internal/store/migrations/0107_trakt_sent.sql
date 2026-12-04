-- SPDX-License-Identifier: AGPL-3.0-or-later
-- What a person's Trakt was told of their watched marks (D610, D615 section 3; plans/trakt.md,
-- stage b and the audit's finding 1): each title's mark, by when it became watched, once a stop was
-- sent for it, or once it was passed over (no id Trakt accepts, Trakt not knowing it, or the admin's
-- switch off). What is still to send is a person's marks made by playing since they linked that
-- have no row here with the same time: kept in persistent.db, so a restart or Trakt being down
-- loses none. Unlinking, and a person's removal, which unlinks first, delete a person's rows.
-- A new table: the step does not raise the compatible version (migrations.md, Additive changes).
CREATE TABLE trakt_sent (                                   -- class A (D610)
  user_id    INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id    INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  watched_at INTEGER NOT NULL,             -- the mark's work_watched.watched_at that was told
  PRIMARY KEY (user_id, work_id)
) WITHOUT ROWID, STRICT;
