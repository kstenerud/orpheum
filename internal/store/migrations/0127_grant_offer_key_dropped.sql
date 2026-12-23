-- SPDX-License-Identifier: AGPL-3.0-or-later
-- orpheum:raises-compatible-version
-- A grant's offer key goes (the owner, 2026-12-23): it has been NULL since D776, whose proofs derive
-- from link_sealed, and a row with it was a link of before D776, which the discovery queries left
-- out by "offer_key IS NULL". Such a link's secret derives no root key, so its locate hash locates
-- nothing: it is cleared, and the row stays out of discovery by "locate_hash IS NOT NULL" as it
-- was. Its sealed link stays, so its person is shown it as before. Used, such an invitation now ends
-- as a grant of before links did, and no longer takes the place of its person's own link.
--
-- It raises the compatible version, since an older binary reads the column that goes
-- (migrations.md, Expand, then contract).
UPDATE "grant" SET locate_hash = NULL WHERE offer_key IS NOT NULL;
ALTER TABLE "grant" DROP COLUMN offer_key;
