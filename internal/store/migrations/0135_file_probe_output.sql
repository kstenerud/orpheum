-- SPDX-License-Identifier: AGPL-3.0-or-later
-- What ffprobe wrote of a file when it was probed, every run of the probe, compressed as the node
-- kept it (D868 section 2): a change to how the output is read reads this again in place of the
-- file, and only a change to how ffprobe runs reads the file. It is the node's own record, opaque
-- here, kept beside the probe read from it, in a table of its own so a read of file_probe never
-- carries it. A file probed before it was kept has no row until it is read again (D868 section 3).
-- It goes with the file's probe: a purge and a copy's merge delete it as they delete the probe.
--
-- A table added: an older binary reads none of it, so the step does not raise the compatible
-- version (migrations.md, Additive changes).
CREATE TABLE file_probe_output (                           -- class O: what the node probed (D868)
  file_id INTEGER PRIMARY KEY REFERENCES file(id) ON DELETE RESTRICT,
  output  BLOB NOT NULL                -- ffprobe's runs and what each wrote, compressed by the node
) STRICT;
