-- SPDX-License-Identifier: AGPL-3.0-or-later
-- The card an admin named for a node's VAAPI encodes, a render node's path as its hello named it (D599
-- section 2); NULL for Automatic, where the node encodes on the first card whose trial passes. A node
-- whose named card fails its trial encodes in software. A new column an older binary never reads: the
-- step does not raise the compatible version (migrations.md, Additive changes).
ALTER TABLE node ADD COLUMN named_card TEXT;
