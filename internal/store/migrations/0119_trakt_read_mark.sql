-- SPDX-License-Identifier: AGPL-3.0-or-later
-- What a person's Trakt names is matched by every id a title has, the one it follows as well as
-- those it was found with, and a pass at Trakt is read whole again once the matcher or the library
-- has changed since the last one was kept (D746).
--
-- item_source_id is a title's ids at a source, in one place: the one it follows
-- (item.followed_source_id, which is all an episode has, from its series' season listing or episode
-- group) and those it was found with (item_provider_id). The matcher of Trakt's titles and the ids a
-- play is sent with both read it. The index finds a title by the id it follows. It is UNION ALL so
-- that a lookup by an id reaches both tables' indexes: an id both hold is two rows, read as one.
CREATE VIEW item_source_id AS
SELECT item.id AS item_id, item.followed_source AS provider, item.followed_source_id AS provider_id
FROM item
WHERE item.followed_source IN ('tmdb', 'tvdb') AND item.followed_source_id IS NOT NULL
UNION ALL
SELECT item_provider_id.item_id, item_provider_id.provider, item_provider_id.provider_id
FROM item_provider_id;
CREATE INDEX item_followed_source_id ON item(followed_source, followed_source_id)
  WHERE followed_source_id IS NOT NULL;

-- read_mark is the matcher's version and the mark of the library's matchable titles as of the person's
-- last pass kept: a pass whose own differs reads the watched list and every title's entries again.
-- NULL, never kept, differs from every mark.
ALTER TABLE trakt_link ADD COLUMN read_mark TEXT;
