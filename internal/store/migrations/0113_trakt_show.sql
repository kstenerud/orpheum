-- SPDX-License-Identifier: AGPL-3.0-or-later
-- What a read of a person's Trakt compares to find what changed there (D622 section 7): Trakt's
-- watched list gives each film and each show a line, its plays and its last watch, and only a title
-- whose line differs from the one kept has its entries read. A film's line is kept on its title,
-- trakt_work.line (0110); a show is no title here (a series is a sequence), so trakt_show keeps its
-- line by Trakt's own id of the show, whether or not any of its episodes is in the library.
--
-- trakt_work.trakt_show_id is the show at Trakt an episode's entries were last read under: when the
-- show goes from the watched list, the plays of the episodes it held here are those its entries are
-- known to have held, with no request (section 5, a title gone).
--
-- Nothing older reads either: the step does not raise the compatible version (migrations.md,
-- Additive changes).
CREATE TABLE trakt_show (                                   -- class A (D622)
  user_id       INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  trakt_show_id INTEGER NOT NULL,           -- Trakt's own id of the show
  line          TEXT NOT NULL,              -- its line in the watched list as last read (section 7)
  PRIMARY KEY (user_id, trakt_show_id)
) WITHOUT ROWID, STRICT;

ALTER TABLE trakt_work ADD COLUMN trakt_show_id INTEGER;
