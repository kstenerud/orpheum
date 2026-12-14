-- SPDX-License-Identifier: AGPL-3.0-or-later
-- cache.db, never backed up (schema.md, cache.db). Kept by parts (D646): each part begins at its
-- header line, "-- cache part <name> version <n>", and every statement below a header is that
-- part's. The file records the version each part was built at and the objects built for it; at
-- open, a part whose version differs from its header's is dropped and built again from here, empty,
-- and the other parts keep their rows. Raise a part's version on any change to its statements.
-- A part whose rows another part's rows name by a plain column (a job's chunk_store_id) says so on
-- its header, ", discarded with it: <part>, <part>", and those parts are discarded whenever it is.
-- No foreign key crosses parts, and an index or trigger is in its table's part
-- (TestCacheParts_EveryTableIsInAPartAndNothingNamesAnotherPartsRowsUndeclared).
-- Nothing here is referenced by persistent.db, and nothing here references it with a foreign key:
-- SQLite cannot enforce one across files.
-- A job's kind is checked in Go where a job is written (internal/core/jobs' Enqueue, against
-- jobs.Kinds()), not by a CHECK here, since version 54: a new kind changes nothing here, so it
-- discards no cache (the code audit of 2026-11-21, finding 2).

-- cache part work version 1
-- The work queue and the scans and rescans its jobs work through.

CREATE TABLE job (                                         -- the one work queue (D193)
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  kind        TEXT NOT NULL CHECK (kind <> ''),  -- one of jobs.Kinds(), checked where a job is queued
  -- What it works on, one column by kind (D227 section 2): fetch_metadata and make_artwork_sizes
  -- an item, extract_subtitle the file its tracks are in (D340), convert_fetched_subtitle a fetched subtitle,
  -- read_through and hash_whole_file a file, find_repeats a season (a group of an aired ordering,
  -- D101), make_chunks a chunk store, scan a scan (its listing), examine a scan's
  -- batch. At most one is set;
  -- backup, renew_certificate and make_system_videos set none: they work on the whole server (D243
  -- sections 6, 11; D435).
  item_id             INTEGER,
  stream_id           INTEGER,
  fetched_subtitle_id INTEGER,
  file_id             INTEGER,
  scan_id             INTEGER,
  scan_batch_id       INTEGER,
  chunk_store_id      INTEGER,
  group_id            INTEGER,
  -- A kind's own arguments: fetch_metadata's isRefresh and shouldRetryImages; make_artwork_sizes'
  -- artworkSource, refs, sourceSha256 and sizeNames; find_repeats' nodeId, the node whose
  -- videos of the season it compares. The other kinds store '{}'.
  args_json   TEXT NOT NULL DEFAULT '{}',
  priority    INTEGER NOT NULL DEFAULT 0,  -- higher runs first; "play this now" is highest
  -- 'assigned' is a job whose work a node does: no runner waits for it (D234 section 7).
  state       TEXT NOT NULL DEFAULT 'queued'
                CHECK (state IN ('queued','running','assigned','done','failed','cancelled')),
  -- What it needs that can be down (D231 section 5): 'tmdbApi', 'node:3', 'root:3:/media/films';
  -- named when it is queued, or the one it was last parked on. A claim passes over the parked ones.
  destination TEXT,
  runnable_at INTEGER NOT NULL,          -- not before this: rate limits and retry back-off (D170)
  -- Whether a queued job waits for a time it was given (a rate limit, a hold), which a repeat
  -- request never brings forward; 0 when it waits on its start or its back-off (D231 section 8).
  is_snoozed  INTEGER NOT NULL DEFAULT 0 CHECK (is_snoozed IN (0, 1)),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  -- Whether its last attempt ended with the tool failing (a stall, a panic): a second in a row is
  -- the job's own failure (D233 section 6).
  last_attempt_tool_failed INTEGER NOT NULL DEFAULT 0 CHECK (last_attempt_tool_failed IN (0, 1)),
  progress_fraction REAL,                -- 0..1 when known
  reason      TEXT,                      -- why it exists, shown to the user
  -- What its last failure of its own said (FFmpeg's exit and stderr tail, the provider's reply); a
  -- wait (a parking, a snooze, a bump, a give-back) keeps it, and says itself in waiting_on.
  last_failure TEXT,
  created_at  INTEGER NOT NULL,
  finished_at INTEGER,
  -- When an assigned job's time runs out, after which it is its own failure; kept while its
  -- outcome is taken, and NULL once that is written.
  assigned_until INTEGER,
  -- Until when a person waits for play-driven work (D234 section 3, D240 section 6): each play that
  -- asks for it moves it on; past it, the job falls to background priority. NULL for other work.
  wanted_until INTEGER,
  -- What a queued job waits on, as its last answer said: a parking, a snooze, a bump, a give-back,
  -- none of them a failure of its own. NULL while it waits a back-off after its own failure, while
  -- it runs, and once it ended. Since cache schema version 59.
  waiting_on TEXT,
  -- How many of its last attempts in a row the node their work was given to lost (a restart): none
  -- since any other end of an attempt that ran. A loss costs no attempt, and the fifth in a row
  -- gives the job up (D640). Since cache schema version 62.
  losses_in_a_row INTEGER NOT NULL DEFAULT 0 CHECK (losses_in_a_row >= 0),
  CHECK ((item_id IS NOT NULL) + (stream_id IS NOT NULL) +
         (fetched_subtitle_id IS NOT NULL) + (file_id IS NOT NULL) + (scan_id IS NOT NULL) +
         (scan_batch_id IS NOT NULL) + (chunk_store_id IS NOT NULL) + (group_id IS NOT NULL) <= 1)
) STRICT;
-- The paths the queue's statements take (D303; the independent audit's S4): each read the whole
-- table, an enqueue's once per job queued, so a sweep that queued N jobs read the queue N times.
-- A claim takes the queued jobs of its kind in order.
CREATE INDEX job_claim ON job(kind, priority DESC, runnable_at, id) WHERE state = 'queued';
-- An open job of a kind on a target: an enqueue's look for one to merge into, and a wait's mark.
CREATE INDEX job_open_target ON job(kind, item_id, stream_id, fetched_subtitle_id, file_id,
  scan_id, scan_batch_id, chunk_store_id, group_id) WHERE state IN ('queued', 'running', 'assigned');
-- The open jobs about an item, and about a file: the work a person's interest raises, looked up by
-- the items and files it is in (D324 section 3; the audit of 2026-10-25, C4).
CREATE INDEX job_open_item ON job(item_id) WHERE state IN ('queued', 'running', 'assigned');
CREATE INDEX job_open_file ON job(file_id) WHERE state IN ('queued', 'running', 'assigned');
-- The jobs in a state: the running ones a start requeues, the assigned ones whose time ran out.
CREATE INDEX job_state ON job(state, kind, assigned_until);
-- The jobs a person waits for, which fall to background priority once no one does.
CREATE INDEX job_wanted ON job(wanted_until) WHERE wanted_until IS NOT NULL;
-- The jobs that ended, which are pruned once old.
CREATE INDEX job_finished ON job(finished_at) WHERE finished_at IS NOT NULL;

CREATE TABLE scan (                                        -- D240: a root's scan in progress
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id     INTEGER NOT NULL,          -- persistent.db's node, whose root it is
  root_path   TEXT NOT NULL,
  priority    INTEGER NOT NULL,          -- its jobs': a person's request, or the queue's own
  started_at  INTEGER NOT NULL,
  -- When its listing was taken, NULL before: from then the ingest holds what it compared, which a
  -- restart loses, so such a scan starts again.
  listed_at   INTEGER,
  listed_count  INTEGER NOT NULL DEFAULT 0,  -- the files its listing found (D236 section 2)
  to_examine_count INTEGER NOT NULL DEFAULT 0,  -- of them, those it needs read
  examined_count INTEGER NOT NULL DEFAULT 0, -- and of those, read
  -- Whether a scan was asked for while this one ran: one more follows it (D236 section 3).
  is_another_scan_queued INTEGER NOT NULL DEFAULT 0 CHECK (is_another_scan_queued IN (0, 1)),
  -- What it lists, relative to the root: '.' for the whole root, or the folder a watcher saw change,
  -- whose scan removes nothing outside it (D272 section 9).
  scope_path  TEXT NOT NULL DEFAULT '.',
  -- The scope of the one that follows, widened to cover every request made while this one ran.
  again_scope_path TEXT,
  -- When its listing was last handed to its node, NULL before: until then a scan asked for of the root
  -- joins this one, whose listing will see what the ask is about.
  listing_sent_at INTEGER,
  -- JSON: what it reads again, changed on disk or not, relative to the root: folders and files, '.' for
  -- every file (a full rescan, D392 section 2); an empty list, or NULL, for none, a scan that reads only
  -- what is new or changed. Every NFO and subtitle file in its scope is read again too when it names any.
  read_again_json TEXT,
  -- What the one that follows it reads again, every request made while this one ran together.
  again_read_again_json TEXT,
  -- JSON, as read_again_json: of what it reads again, what has everything made of it thrown out whatever
  -- differs, a rescan's that discards what was made (D535 section 6); empty, or NULL, for none.
  discard_json TEXT,
  -- What the one that follows it discards so, every request made while this one ran together.
  again_discard_json TEXT,
  UNIQUE (node_id, root_path)
) STRICT;

CREATE TABLE scan_batch (                                  -- D240 section 8: a batch to examine
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id     INTEGER NOT NULL REFERENCES scan(id) ON DELETE CASCADE,
  files_json  TEXT NOT NULL,             -- the files, as the examine command names them
  file_count  INTEGER NOT NULL,
  is_done     INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1))
) STRICT;
CREATE INDEX scan_batch_of_scan ON scan_batch(scan_id);

-- D357: an admin's rescan in progress, of one library or of one film or series in it: its scope's
-- files scanned, then every film and series in it matched again from what its files say. Kept as a
-- scan is, from the request to its end; lost with cache.db, it is asked for again.
CREATE TABLE rescan (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  library_id  INTEGER NOT NULL,          -- persistent.db's library
  item_id     INTEGER,                   -- the one film or series it rescans; NULL for the whole library
  requested_at INTEGER NOT NULL,
  -- When its scan was over and its films and series were listed to match again; NULL while it scans.
  listed_at   INTEGER,
  item_count  INTEGER NOT NULL DEFAULT 0,  -- the films and series it listed
  -- Of them, those matched again: to another work, to the same, left alone (a person's choice,
  -- an NFO's), left unsettled (several, or none, to choose from), or failed.
  changed_count   INTEGER NOT NULL DEFAULT 0,
  unchanged_count INTEGER NOT NULL DEFAULT 0,
  left_alone_count INTEGER NOT NULL DEFAULT 0,
  unsettled_count INTEGER NOT NULL DEFAULT 0,
  failed_count    INTEGER NOT NULL DEFAULT 0,
  -- Whether it is a full rescan: every file in its scope read again, changed on disk or not, and what
  -- a difference touches thrown out (D392).
  is_full     INTEGER NOT NULL DEFAULT 0 CHECK (is_full IN (0, 1)),
  -- Whether it discards what was made (D535 section 6): everything the app made or fetched for its
  -- scope's files thrown out, whatever differs, the provider's kept answers and images among it, and
  -- only what a person did kept.
  is_discarding INTEGER NOT NULL DEFAULT 0 CHECK (is_discarding IN (0, 1))
) STRICT;
-- One rescan of a scope at a time: a second press while one runs adds nothing (D357 section 5).
CREATE UNIQUE INDEX rescan_scope ON rescan(library_id, coalesce(item_id, 0));
-- A library whose rescan gave up, its files changing every time the sweep read them, which Needs
-- attention lists until a later rescan of the library finishes (the owner, 2026-11-13).
CREATE TABLE rescan_given_up (
  library_id  INTEGER PRIMARY KEY,       -- persistent.db's library
  given_up_at INTEGER NOT NULL
) STRICT;

-- D357: a film or series a rescan matches again, and what its files and NFOs say it is, read once
-- the scan was over: the fetch_metadata job that runs for it, whichever, matches it from these.
CREATE TABLE rematch (
  item_id     INTEGER PRIMARY KEY,       -- persistent.db's film or series
  rescan_id   INTEGER NOT NULL REFERENCES rescan(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,             -- the name and year to search for
  year        INTEGER NOT NULL,          -- 0 for none
  ids_json    TEXT NOT NULL              -- JSON: the provider ids they give, by provider
) STRICT;
CREATE INDEX rematch_of_rescan ON rematch(rescan_id);

-- Who holds an assigned job's work (D234 section 7, node-work-design-2026-12-07 phase 2): the
-- node's attempt at it, by its token, so the node's word on it resolves the job, after a restart
-- too. Written by the queue alone, in the one statement's transaction that records the job
-- assigned (TestArch_OnlyTheQueueWritesWhoHoldsAJob), and gone once the job is no longer
-- assigned (job_au): a holder exists only while its job is assigned. Its kind and
-- priority are the job's, read from its row.
CREATE TABLE job_holder (
  job_id      INTEGER PRIMARY KEY REFERENCES job(id) ON DELETE CASCADE,
  attempt_token TEXT NOT NULL UNIQUE,    -- made for this sending; every result names it (D238 section 2)
  node_id     INTEGER NOT NULL,          -- persistent.db's node it was sent to
  -- The start of that node it was given to, as its hello named it: a hello naming another start
  -- is a node that started again and lost it, whether or not the core restarted too (D238 section 3).
  node_start_id TEXT NOT NULL,
  work_json   TEXT NOT NULL,             -- JSON: the work as sent, without the bytes it carried
  sent_at     INTEGER NOT NULL
) STRICT;
CREATE TRIGGER job_au AFTER UPDATE OF state ON job WHEN NEW.state <> 'assigned'
BEGIN
  DELETE FROM job_holder WHERE job_id = NEW.id;
END;

-- cache part chunks version 1, discarded with it: work
-- The chunk stores a make_chunks job targets by its chunk_store_id: a store's id given again to
-- another store would have a queued job make the wrong one.

CREATE TABLE chunk_store (                                 -- D247 section 10: one stream of a film on one grid
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source_file INTEGER NOT NULL,          -- persistent.db's file
  stream      TEXT NOT NULL,             -- the stream's name: picture, q1200k480p, sound0, sound0-boost
  -- The hash of the grid it is cut on, then of the probe's facts it is made from (D392 section 3)
  store_key   TEXT NOT NULL,
  UNIQUE (source_file, stream, store_key)
) STRICT;

-- cache part pictures version 1
-- A video's scrub-bar pictures.

-- A video's scrub-bar pictures (trickplay.md section 4), rebuildable, so here and not in
-- persistent.db: by its bytes' payload hash and the version its file wants them at
-- (trickplay.StoredVersionOf: the trickplay and trickplayRecipe raises that concern the file, D649
-- section 1), so a file a raise concerns has its pictures made again by the sweep, the older
-- version's served until the new is done and then removed (D649 section 3). A probe whose picture's
-- facts changed forgets them (library.DerivedDroppers.Trickplay, D392 section 3). Each version kept
-- is written beside its sheets too, as cache/trickplay/index/<payload hash>-<version>.json: a start
-- that finds this part discarded, or cache.db gone, keeps its rows again from those files, so a
-- discard makes nothing again that was made (D649 section 5).
CREATE TABLE trickplay (                                   -- trickplay.md section 4: one run's end
  payload_hash       BLOB NOT NULL,      -- persistent.db's file.payload_hash
  version            INTEGER NOT NULL,
  video_stream_index INTEGER NOT NULL,   -- the picture it was made of, as the probe numbers it
  failure            TEXT,               -- FFmpeg's word that it cannot: a fact, not asked again
  done_at            INTEGER,            -- when the node said every sheet was made
  -- When it failed and the Orpheum version it failed on (D583 section 2); since cache schema
  -- version 60, NULL with no failure
  failed_at          INTEGER,
  failed_on_version  TEXT,
  CHECK (failure IS NULL OR done_at IS NULL),
  PRIMARY KEY (payload_hash, version)
) WITHOUT ROWID, STRICT;

CREATE TABLE trickplay_sheet (                             -- trickplay.md section 4: one sheet of 10 x 10
  payload_hash     BLOB NOT NULL,
  version          INTEGER NOT NULL,
  sheet_index      INTEGER NOT NULL CHECK (sheet_index >= 0),  -- from 0 at the video's start
  -- Its WebP's SHA-256: the file cache/trickplay/<it>.webp, content-addressed as artwork is
  sheet_sha256_hex TEXT NOT NULL,
  size_bytes       INTEGER NOT NULL CHECK (size_bytes > 0),
  -- Each picture's height, as the node read it from the WebP (nodeproto.TrickplaySheet), for the
  -- scrub bar to cut them by (trickplay.md section 5); since cache schema version 57
  picture_height   INTEGER NOT NULL CHECK (picture_height > 0),
  made_at          INTEGER NOT NULL,
  PRIMARY KEY (payload_hash, version, sheet_index)
) WITHOUT ROWID, STRICT;
CREATE INDEX trickplay_sheet_file ON trickplay_sheet(sheet_sha256_hex);
-- Once the sweep's read of the runs ended at one version; since D649 section 1 each file wants its
-- own version, and no read needs it but HasAnyTrickplay's. Dropping it would raise the part's version
-- and discard every picture's rows, so it stays until the part changes for a reason of its own.
CREATE INDEX trickplay_version ON trickplay(version);

-- cache part small version 1
-- What is cheap to lose: kept candidates, artwork's last-served days, telemetry, nodes' speeds.

CREATE TABLE match_candidate (                             -- D172: kept so choosing costs nothing
  item_id     INTEGER NOT NULL,          -- a film, or a series (D209)
  rank        INTEGER NOT NULL,
  provider    TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  name        TEXT, year INTEGER, runtime_ms INTEGER, provider_poster_path TEXT,
  votes       INTEGER,                   -- D301: the most voted settles a year shared
  PRIMARY KEY (item_id, rank)
) STRICT;

CREATE TABLE art_served (                                  -- D212 section 6: recency, to the day
  source_sha256_hex TEXT PRIMARY KEY,    -- an image's directory under cache/art/
  last_served_epoch_day INTEGER NOT NULL  -- days since the Unix epoch it was last served
) WITHOUT ROWID, STRICT;

-- Telemetry, written every minute or at each player's word: here, not in persistent.db, so the
-- hourly backup can skip a persistent.db nothing changed (sql.md section 13, M8; D426 section 9).
-- A discarded cache forgets them: a link is measured again, and the System page's hours start over.
CREATE TABLE resource_use (                                 -- class C (toolkit.md); cache.db since step 0070 (D426 section 9)
  -- When it was measured, by the core's clock, and whose: the core's own, or a node's by its name.
  at           INTEGER NOT NULL,
  process      TEXT NOT NULL CHECK (process IN ('core', 'node')),
  node_name    TEXT NOT NULL DEFAULT '' CHECK ((process = 'node') = (node_name <> '')),
  -- What was measured: 'cgroup', the process's group with what it started, a node's FFmpeg runs
  -- among them; or 'process', the process alone (selfuse.Scope).
  scope        TEXT NOT NULL CHECK (scope IN ('cgroup', 'process')),
  -- The CPU time it used since its row before, in microseconds, over elapsed_ms of its own clock;
  -- NULL for the first row after a start, or after a restart reset its counter.
  cpu_micros   INTEGER CHECK (cpu_micros >= 0),
  elapsed_ms   INTEGER CHECK (elapsed_ms > 0),
  -- The memory it held, the files' pages kept for it, and the most it had held since its start;
  -- peak_bytes NULL where the kernel does not say.
  held_bytes   INTEGER NOT NULL CHECK (held_bytes >= 0),
  cache_bytes  INTEGER NOT NULL CHECK (cache_bytes >= 0),
  peak_bytes   INTEGER CHECK (peak_bytes >= 0),
  -- What it was doing: on the core's row, the playbacks playing; on a node's, the work it was
  -- running, as a JSON object of each kind of job's count, {"make_chunks":2}.
  plays        INTEGER NOT NULL DEFAULT 0 CHECK (plays >= 0),
  running_json TEXT NOT NULL DEFAULT '{}',
  CHECK ((cpu_micros IS NULL) = (elapsed_ms IS NULL)),
  PRIMARY KEY (at, process, node_name)
) WITHOUT ROWID, STRICT;

-- Each fair run of a quality a node made, alone on it, at least half a minute of film
-- (start-quality-by-node-speed.md section 3): once three of a node's runs of a kind of film and a
-- quality are kept, their middle one is what the core expects of the node there, over its start-up
-- trials' (internal/core/chunks). Kept under the node's FFmpeg, encoder and quality recipe
-- (speed_key), so a node whose one changed starts them over, as its trials do; only the last
-- chunks.runSpeedsKept of a kind and quality are kept. Since cache schema version 58. A discarded
-- cache forgets them: the trials judge again until runs are counted anew.
CREATE TABLE node_run_speed (                              -- start-quality-by-node-speed.md section 3
  id             INTEGER PRIMARY KEY AUTOINCREMENT,  -- the order they ended in
  node_id        INTEGER NOT NULL,       -- persistent.db's node that made it
  -- Its FFmpeg's version and SHA-256, its chosen encoder and the quality recipe, as its hello said.
  speed_key      TEXT NOT NULL CHECK (speed_key <> ''),
  -- The kind of film: its picture's codec as the probe names it, its bit depth and its height.
  codec          TEXT NOT NULL CHECK (codec <> ''),
  bit_depth      INTEGER NOT NULL CHECK (bit_depth >= 0),
  height         INTEGER NOT NULL CHECK (height >= 0),
  -- The quality made: its bit rate and height.
  quality_kbps   INTEGER NOT NULL CHECK (quality_kbps > 0),
  quality_height INTEGER NOT NULL CHECK (quality_height > 0),
  speed_percent  INTEGER NOT NULL CHECK (speed_percent > 0),  -- the film made over the run's time
  film_made_ms   INTEGER NOT NULL CHECK (film_made_ms > 0),
  decoded_on     TEXT NOT NULL CHECK (decoded_on IN ('gpu', 'cpu')),
  made_at        INTEGER NOT NULL
) STRICT;
-- A start's read of a node's runs of a kind (ListNodeRunSpeedsOfKind), and the trim to the last kept.
CREATE INDEX node_run_speed_kind ON node_run_speed(node_id, codec, bit_depth, height, quality_kbps,
  quality_height);

-- cache part unowned version 1
-- What no library owns, and from when its cached data may go (D671 section 9).

-- A file with a live place no library owns any more: its rows stay in persistent.db, its queued work
-- is cancelled, and from evictable_from, a day after it was last owned, its artwork is among what
-- the artwork ceiling may evict under pressure, and no sooner (D363 section 10). A library owning it
-- again forgets the row; each start gives a fresh day to an unowned file with none. A discarded cache
-- gives every unowned file a fresh day at the next start.
CREATE TABLE file_unowned (                                -- D671 section 9
  file_id        INTEGER PRIMARY KEY,    -- persistent.db's file
  evictable_from INTEGER NOT NULL        -- unix ms, by the core's clock
) STRICT;

-- cache part fields version 1
-- Which pictures were looked at for woven fields (D721).

-- A look at the pixels of a picture coded progressive, for fields woven into it or telecined (D721),
-- by its bytes' payload hash: looked at once, and again only when the bytes change. What it found is
-- kept in persistent.db, as the probe's field order (library.Ingester.RecordFieldsFound, D676 section
-- 5), so this is rebuildable, and here: a discarded part looks at each picture again, finding what it
-- found. A failure is kept as a look, as trickplay's is, so a file FFmpeg cannot read is not looked at
-- each hour; a stall or a refusal keeps nothing.
CREATE TABLE field_look (                                  -- D721
  payload_hash       BLOB NOT NULL,      -- persistent.db's file.payload_hash
  video_stream_index INTEGER NOT NULL,   -- the picture looked at, as the probe numbers it
  -- What was found: none woven, woven, or telecined (and so woven); NULL where it failed
  finding            TEXT CHECK (finding IN ('progressive', 'woven', 'telecined')),
  failure            TEXT,               -- the node's word why it could not look
  looked_at          INTEGER NOT NULL,   -- unix ms, by the core's clock
  CHECK ((finding IS NULL) <> (failure IS NULL)),
  PRIMARY KEY (payload_hash)
) WITHOUT ROWID, STRICT;
