-- SPDX-License-Identifier: AGPL-3.0-or-later
-- A file the core knows whose read failed keeps its filing and its filings, so its title stays on
-- disk (D669 section 2): the error's code is kept beside them in read_failure, the platform's detail
-- in error_detail_json, until a read of it succeeds; NULL when its last read did not fail. A listing
-- reads such a file again, and the System page lists it with the places filed errored, by
-- place_read_failed.
ALTER TABLE place ADD COLUMN read_failure TEXT;
CREATE INDEX place_read_failed ON place(node_id, path) WHERE read_failure IS NOT NULL AND removed_at IS NULL;
