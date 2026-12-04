-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A person's own link to their Trakt account (D610 section 2; plans/trakt.md, stage a): its tokens,
-- each sealed for this row alone (secrets.Store's SealBoundValue), when the access token expires,
-- the account's name for the person's own card, when it was linked, and whether Trakt refused the
-- tokens, so the person links again (the audit's findings 1 and 10). One per person; a person's
-- removal unlinks first. And the capability "linkTrakt" (the audit's finding 11), which an admin
-- gives a role, in both built-in roles: linking is each person's own choice (the owner, 2026-12-04).
-- A new table, and rows an older binary reads as a capability it does not know: the step does not
-- raise the compatible version (migrations.md, Additive changes).
CREATE TABLE trakt_link (                                   -- class A (D610)
  user_id           INTEGER PRIMARY KEY REFERENCES user(id) ON DELETE RESTRICT,
  access_token      BLOB NOT NULL,           -- sealed, bound to the row; never the token
  refresh_token     BLOB NOT NULL,           -- sealed, bound to the row; single-use at Trakt
  expires_at        INTEGER NOT NULL,        -- when the access token expires, Unix milliseconds
  account_name      TEXT NOT NULL,           -- the Trakt account's username, shown to its person alone
  linked_at         INTEGER NOT NULL,
  needs_link_again  INTEGER NOT NULL DEFAULT 0 CHECK (needs_link_again IN (0, 1))
) STRICT;
-- The links a refresh keeps, by when their access token expires.
CREATE INDEX trakt_link_expires ON trakt_link(expires_at) WHERE needs_link_again = 0;

UPDATE role SET capabilities = 'administer,deleteMedia,download,editMetadata,hostWatchTogether,linkTrakt,remoteAccess',
  revision = revision + 1
WHERE is_builtin = 1 AND name = 'admin';
UPDATE role SET capabilities = 'hostWatchTogether,linkTrakt,remoteAccess', revision = revision + 1
WHERE is_builtin = 1 AND name = 'user';
