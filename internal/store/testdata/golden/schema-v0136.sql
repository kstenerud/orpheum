-- application_id 1447646258
-- user_version 136
-- compatible_version 132
-- sqlite_sequence node_folder 0
-- sqlite_sequence role 2
-- sqlite_sequence work_play 0

-- index artwork_chosen
CREATE UNIQUE INDEX artwork_chosen ON artwork(item_id, kind) WHERE is_chosen = 1 AND removed_at_ms IS NULL;

-- index artwork_item
CREATE INDEX artwork_item ON artwork(item_id, kind);

-- index artwork_source
CREATE INDEX artwork_source ON artwork(source_sha256) WHERE source_sha256 IS NOT NULL;

-- index credit_person
CREATE INDEX credit_person ON credit(person_id, item_id);

-- index device_owner
CREATE INDEX device_owner ON device(user_id) WHERE removed_at_ms IS NULL;

-- index fetched_subtitle_once
CREATE UNIQUE INDEX fetched_subtitle_once ON fetched_subtitle(video_file, provider, provider_file_id);

-- index file_filing_version
CREATE INDEX file_filing_version ON file_filing(version_id) WHERE version_id IS NOT NULL;

-- index file_payload
CREATE INDEX file_payload ON file(payload_hash) WHERE payload_hash IS NOT NULL;

-- index grant_device
CREATE INDEX grant_device ON "grant"(device_id);

-- index grant_locate_hash
CREATE UNIQUE INDEX grant_locate_hash ON "grant"(locate_hash) WHERE locate_hash IS NOT NULL;

-- index grant_parent
CREATE INDEX grant_parent ON "grant"(parent_secret_sha256);

-- index grant_user
CREATE INDEX grant_user ON "grant"(user_id) WHERE revoked_at_ms IS NULL;

-- index invitation_link_invitation
CREATE INDEX invitation_link_invitation ON invitation_link(invitation_id);

-- index invitation_made_user
CREATE INDEX invitation_made_user ON invitation(made_user_id) WHERE made_user_id IS NOT NULL;

-- index invitation_role
CREATE INDEX invitation_role ON invitation(role_id);

-- index item_ambiguous
CREATE INDEX item_ambiguous ON item(identification_state, kind) WHERE identification_state = 'ambiguous';

-- index item_filing_library
CREATE INDEX item_filing_library ON item(filing_library_id, kind) WHERE removed_at_ms IS NULL;

-- index item_followed_source_id
CREATE INDEX item_followed_source_id ON item(followed_source, followed_source_id)
  WHERE followed_source_id IS NOT NULL;

-- index item_genre_genre
CREATE INDEX item_genre_genre ON item_genre(genre_id, item_id);

-- index item_identification
CREATE INDEX item_identification ON item(identification_state, followed_source, kind);

-- index item_kind_found
CREATE INDEX item_kind_found ON item(kind, found_at_ms, found_file_modified_at_ms, id);

-- index item_kind_released
CREATE INDEX item_kind_released ON item(kind, released_on);

-- index item_provider_lookup
CREATE INDEX item_provider_lookup ON item_provider_id(provider, provider_id);

-- index item_text_original
CREATE UNIQUE INDEX item_text_original ON item_text(item_id) WHERE is_original = 1;

-- index item_waiting
CREATE INDEX item_waiting ON item(identification_state, followed_source, kind)
  WHERE identification_state = 'unidentified' AND followed_source = 'none' AND kind != 'episode';

-- index library_root_bounds
CREATE INDEX library_root_bounds ON library_root(node_id,
  CAST(CASE WHEN node_path = '/' THEN '/' ELSE node_path || '/' END AS BLOB),
  CAST(CASE WHEN node_path = '/' THEN '0' ELSE node_path || '0' END AS BLOB)) WHERE retired_at_ms IS NULL;

-- index library_root_node
CREATE UNIQUE INDEX library_root_node ON library_root(node_id, node_path) WHERE retired_at_ms IS NULL;

-- index link_memory_said
CREATE INDEX link_memory_said ON link_memory(said_at_ms);

-- index media_segment_file
CREATE INDEX media_segment_file ON media_segment(file_id, provider);

-- index node_live_name
CREATE UNIQUE INDEX node_live_name ON node(name) WHERE removed_at_ms IS NULL;

-- index other_video_file_name
CREATE INDEX other_video_file_name ON other_video(file_name_key, work_id);

-- index other_video_recorded
CREATE INDEX other_video_recorded ON other_video(recorded_at_ms, work_id);

-- index own_picture_given_up_file
CREATE INDEX own_picture_given_up_file ON own_picture_given_up(file_id);

-- index person_name_key
CREATE INDEX person_name_key ON person(name_key);

-- index person_tmdb
CREATE UNIQUE INDEX person_tmdb ON person(tmdb_id) WHERE tmdb_id IS NOT NULL;

-- index place_attached
CREATE INDEX place_attached ON place(attached_to_place);

-- index place_errored
CREATE INDEX place_errored ON place(read_outcome, node_id, path) WHERE read_outcome = 'errored' AND removed_at_ms IS NULL;

-- index place_file
CREATE INDEX place_file ON place(file_id);

-- index place_live_path
CREATE UNIQUE INDEX place_live_path ON place(node_id, reported_path_raw) WHERE removed_at_ms IS NULL;

-- index place_read_failed
CREATE INDEX place_read_failed ON place(node_id, path) WHERE read_failure IS NOT NULL AND removed_at_ms IS NULL;

-- index place_removed_at_ms
CREATE INDEX place_removed_at_ms ON place(removed_at_ms) WHERE removed_at_ms IS NOT NULL;

-- index play_event_device
CREATE INDEX play_event_device ON play_event(device_id);

-- index play_event_file
CREATE INDEX play_event_file ON play_event(file_id);

-- index play_event_user_file
CREATE INDEX play_event_user_file ON play_event(user_id, file_id, happened_at_ms);

-- index play_position_device
CREATE INDEX play_position_device ON play_position(device_id);

-- index play_position_file
CREATE INDEX play_position_file ON play_position(file_id);

-- index play_span_device
CREATE INDEX play_span_device ON play_span(device_id);

-- index play_span_file
CREATE INDEX play_span_file ON play_span(file_id);

-- index play_span_user
CREATE INDEX play_span_user ON play_span(user_id, started_at_ms);

-- index position_order
CREATE INDEX position_order ON position(ordering_id, sort_order);

-- index position_work
CREATE INDEX position_work ON position(work_id);

-- index preference_scope
CREATE INDEX preference_scope ON preference(scope, scope_id);

-- index problem_report_made_at_ms
CREATE INDEX problem_report_made_at_ms ON problem_report(made_at_ms);

-- index problem_report_sound_file
CREATE INDEX problem_report_sound_file ON problem_report(sound_file_id);

-- index problem_report_user_made
CREATE INDEX problem_report_user_made ON problem_report(user_id, made_at_ms);

-- index purged_watching_version
CREATE INDEX purged_watching_version ON purged_watching(version_id);

-- index realm_key_master
CREATE INDEX realm_key_master ON realm_key(master_realm);

-- index role_library_library
CREATE INDEX role_library_library ON role_library(library_id);

-- index secret_name
CREATE UNIQUE INDEX secret_name ON secret(scope, ifnull(user_id, 0), name);

-- index sequence_files_ordering
CREATE INDEX sequence_files_ordering ON "sequence"(files_ordering_id);

-- index sort_key_item
CREATE INDEX sort_key_item ON sort_key(item_id, listing);

-- index sort_key_listing
CREATE INDEX sort_key_listing ON sort_key(locale, listing, collation_key, item_id);

-- index stream_media
CREATE INDEX stream_media ON stream(video_file, kind);

-- index trakt_link_expires
CREATE INDEX trakt_link_expires ON trakt_link(expires_at_ms) WHERE needs_link_again = 0;

-- index trakt_write_play
CREATE INDEX trakt_write_play ON trakt_write(play_id);

-- index trakt_write_title
CREATE INDEX trakt_write_title ON trakt_write(user_id, work_id);

-- index unavailable_place_root
CREATE INDEX unavailable_place_root ON unavailable_place(node_id, root_path);

-- index user_live_name
CREATE UNIQUE INDEX user_live_name ON user(name) WHERE removed_at_ms IS NULL;

-- index version_work
CREATE INDEX version_work ON version(work_id);

-- index work_play_live_entry
CREATE UNIQUE INDEX work_play_live_entry ON work_play(user_id, trakt_history_id) WHERE removed_at_ms IS NULL;

-- index work_play_retired
CREATE INDEX work_play_retired ON work_play(removed_at_ms) WHERE removed_at_ms IS NOT NULL;

-- index work_play_retired_entry
CREATE INDEX work_play_retired_entry ON work_play(user_id, trakt_history_id) WHERE removed_at_ms IS NOT NULL;

-- index work_play_title
CREATE INDEX work_play_title ON work_play(user_id, work_id);

-- table artwork
CREATE TABLE artwork (                                     -- class O/F; A when chosen
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     INTEGER NOT NULL REFERENCES item(id) ON DELETE RESTRICT,
  kind        TEXT NOT NULL CHECK (kind IN ('poster','backdrop','logo','banner','still','disc')),
  language    TEXT,
  source      TEXT NOT NULL,             -- 'nfo', 'tmdb', 'local'
  source_ref  TEXT,
  source_sha256 BLOB,                    -- the SHA-256 of the source image; its sizes live in cache/ under it
  is_chosen   INTEGER NOT NULL DEFAULT 0 CHECK (is_chosen IN (0,1)),  -- a person picked it
  removed_at_ms  INTEGER
, refused_at_ms INTEGER, refusal TEXT, is_missing_at_source INTEGER NOT NULL DEFAULT 0
  CHECK (is_missing_at_source IN (0, 1)), grp_id INTEGER REFERENCES grp(id) ON DELETE RESTRICT) STRICT;

-- table credit
CREATE TABLE credit (                                       -- class C, derived by the pass
  item_id     INTEGER NOT NULL REFERENCES item(id) ON DELETE RESTRICT,
  job        TEXT NOT NULL CHECK (job IN ('cast', 'director', 'writer')),
  ordinal     INTEGER NOT NULL CHECK (ordinal >= 0),  -- billing order within the role
  person_id   INTEGER NOT NULL REFERENCES person(id) ON DELETE RESTRICT,
  character   TEXT,                          -- a cast member's part; NULL for crew
  PRIMARY KEY (item_id, job, ordinal)
) WITHOUT ROWID, STRICT;

-- table device
CREATE TABLE device (                                      -- class A
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER REFERENCES user(id) ON DELETE RESTRICT,
  name          TEXT NOT NULL,
  platform      TEXT NOT NULL,
  added_at_ms      INTEGER NOT NULL,
  last_signed_in_at_ms INTEGER NOT NULL,
  removed_at_ms    INTEGER
, sound_offset_ms INTEGER NOT NULL DEFAULT 0
  CHECK (sound_offset_ms BETWEEN -2000 AND 2000), name_chosen_at_ms INTEGER) STRICT;

-- table disk_reader_limit
CREATE TABLE "disk_reader_limit" (                          -- D240 section 5
  node_id      INTEGER NOT NULL REFERENCES node(id) ON DELETE CASCADE,
  disk_key   TEXT NOT NULL,             -- the node's name for it: 'zfs:tank', 'disk:sdc'
  reader_limit INTEGER NOT NULL CHECK (reader_limit BETWEEN 1 AND 64),
  set_at_ms       INTEGER NOT NULL,
  PRIMARY KEY (node_id, disk_key)
) WITHOUT ROWID, STRICT;

-- table extra_relation
CREATE TABLE extra_relation (                              -- class O, or A when asserted
  owner_work    INTEGER NOT NULL REFERENCES work(id) ON DELETE RESTRICT,
  extra_work    INTEGER NOT NULL REFERENCES work(id) ON DELETE RESTRICT,
  extra_type    TEXT NOT NULL CHECK (extra_type IN ('trailer','teaser','clip','featurette',
                  'behind_the_scenes','deleted_scene','interview','short','scene',
                  'theme_song','theme_video','unknown')),       -- D97, D162: eleven + unknown
  asserted_by   TEXT NOT NULL CHECK (asserted_by IN ('scanner','user')),
  PRIMARY KEY (owner_work, extra_work)
) WITHOUT ROWID, STRICT;

-- table fetch_failure
CREATE TABLE fetch_failure (                               -- class F
  item_id   INTEGER PRIMARY KEY REFERENCES item(id) ON DELETE RESTRICT,
  failure   TEXT NOT NULL,               -- what the provider or the job said
  failed_at_ms INTEGER NOT NULL
) STRICT;

-- table fetched_subtitle
CREATE TABLE fetched_subtitle (                            -- class A: quota-limited, kept
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  video_file  INTEGER NOT NULL REFERENCES file(id) ON DELETE RESTRICT,
  provider    TEXT NOT NULL,
  provider_file_id TEXT NOT NULL,
  language    TEXT NOT NULL,
  format      TEXT NOT NULL,
  body_gzip   BLOB NOT NULL,             -- a few kB; in the database so the backup carries it
  fetched_by_user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  fetched_at_ms  INTEGER NOT NULL,
  release_name TEXT                      -- the provider's file name for it (D224)
) STRICT;

-- table field_override
CREATE TABLE field_override (                              -- class A (D183)
  item_id     INTEGER NOT NULL REFERENCES item(id) ON DELETE RESTRICT,
  field       TEXT NOT NULL,             -- a field-registry name
  language    TEXT NOT NULL DEFAULT '',  -- '' for language-invariant fields
  override_value TEXT NOT NULL,          -- a frozen copy
  origin      TEXT NOT NULL,             -- 'typed', 'nfo', 'tmdb', 'tvdb' — display only
  set_by_user_id INTEGER REFERENCES user(id) ON DELETE RESTRICT,
  set_at_ms      INTEGER NOT NULL,
  revision    INTEGER NOT NULL DEFAULT 0,  -- raised by every write (sql.md M1)
  PRIMARY KEY (item_id, field, language)
) WITHOUT ROWID, STRICT;

-- table file
CREATE TABLE file (                                        -- class I (identity columns) + O (D426 section 4)
  id            INTEGER PRIMARY KEY AUTOINCREMENT,  -- the id of the place it was first found at
  size_bytes    INTEGER,
  payload_hash  BLOB,                    -- D179: anchored on the media payload; NULL until it is read
  payload_bytes INTEGER,
  opensubtitles_hash TEXT,               -- 16 hex digits of OpenSubtitles' moviehash (D224); NULL until scanned
  sidecar_kind  TEXT CHECK (sidecar_kind IN ('nfo', 'subtitle', 'image'))  -- NULL: a media file
) STRICT;

-- table file_filing
CREATE TABLE file_filing (                                 -- class O; the version is class I
  file_id      INTEGER NOT NULL REFERENCES file(id) ON DELETE RESTRICT,
  library_kind TEXT NOT NULL CHECK (library_kind IN ('movie','series','other')),
  filing       TEXT NOT NULL CHECK (filing IN ('listed','extra','unidentified')),
  filing_reason TEXT,                    -- the rule verbatim, what was tried
  version_id   INTEGER REFERENCES version(id) ON DELETE RESTRICT,
  part_index   INTEGER,                  -- order within a multi-part Version
  identified_from_path TEXT,             -- the path it was identified from (D208 section 1)
  PRIMARY KEY (file_id, library_kind)
) STRICT;

-- table file_nfo
CREATE TABLE file_nfo (                                    -- class O: a rescan sends it again
  file_id     INTEGER PRIMARY KEY REFERENCES file(id) ON DELETE RESTRICT,
  body        BLOB NOT NULL              -- the NFO's bytes, as the node sent them (D182)
) STRICT;

-- table file_probe
CREATE TABLE file_probe (                                  -- class O: what the node probed (D59)
  file_id     INTEGER PRIMARY KEY REFERENCES file(id) ON DELETE RESTRICT,
  probe_json  TEXT NOT NULL,             -- the raw probe output, the input D59 replays
  duration_ms INTEGER NOT NULL DEFAULT 0 -- its format's duration; 0 when it gave none
) STRICT;

-- table file_probe_output
CREATE TABLE file_probe_output (                           -- class O: what the node probed (D868)
  file_id INTEGER PRIMARY KEY REFERENCES file(id) ON DELETE RESTRICT,
  output  BLOB NOT NULL                -- ffprobe's runs and what each wrote, compressed by the node
) STRICT;

-- table file_sound_offset
CREATE TABLE file_sound_offset (                            -- class A (D537)
  file_id   INTEGER PRIMARY KEY REFERENCES file(id) ON DELETE CASCADE,
  offset_ms INTEGER NOT NULL CHECK (offset_ms BETWEEN -2000 AND 2000 AND offset_ms <> 0),
  set_at_ms    INTEGER NOT NULL
) STRICT;

-- table genre
CREATE TABLE genre (                                        -- class F
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,                 -- as its first source spelled it
  name_key    TEXT NOT NULL UNIQUE           -- folded (D48): "Sci-Fi" from two sources is one
) STRICT;

-- table grant
CREATE TABLE "grant" (                                   -- class A (D154)
  secret_sha256 BLOB PRIMARY KEY,        -- SHA-256 of the secret; never the secret
  -- issued_secret: a secret handed to a person to pass on, a registration invitation or a device
  -- code, which its scope names.
  kind        TEXT NOT NULL CHECK (kind IN ('session','link','cast','join','api_key',
                'adapter','node','relay','issued_secret')),
  user_id     INTEGER REFERENCES user(id) ON DELETE RESTRICT,
  scope       TEXT NOT NULL,
  parent_secret_sha256 BLOB REFERENCES "grant"(secret_sha256) ON DELETE RESTRICT,  -- D177: derived grants
  issued_at_ms   INTEGER NOT NULL,
  expires_at_ms  INTEGER,
  last_used_at_ms INTEGER,
  revoked_at_ms  INTEGER,
  device_name TEXT,
  device_id   INTEGER REFERENCES device(id) ON DELETE RESTRICT
, locate_hash BLOB, link_sealed BLOB) WITHOUT ROWID, STRICT;

-- table group_text
CREATE TABLE "group_text" (                              -- a season's name, a disc's, a part's
  grp_id      INTEGER NOT NULL REFERENCES grp(id) ON DELETE RESTRICT,
  language    TEXT NOT NULL,
  name        TEXT,
  PRIMARY KEY (grp_id, language)
) WITHOUT ROWID, STRICT;

-- table grp
CREATE TABLE grp (                                         -- a season, or a disc (D426 section 5)
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ordering_id INTEGER NOT NULL REFERENCES ordering(id) ON DELETE RESTRICT,
  number      INTEGER NOT NULL,          -- the season's number, or the disc's
  UNIQUE (ordering_id, number)
) STRICT;

-- table guessed_match
CREATE TABLE guessed_match (                               -- class F (D301)
  item_id     INTEGER PRIMARY KEY REFERENCES item(id) ON DELETE CASCADE,
  guessed_at_ms  INTEGER NOT NULL
) STRICT;

-- table invitation
CREATE TABLE invitation (                                  -- class A (D246 section 2, D318)
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  role_id       INTEGER NOT NULL REFERENCES role(id) ON DELETE RESTRICT,
  admin_note    TEXT NOT NULL CHECK (admin_note <> ''),
  issued_at_ms     INTEGER NOT NULL,
  made_user_id  INTEGER REFERENCES user(id) ON DELETE RESTRICT,  -- the user its use made
  made_at_ms       INTEGER,
  CHECK ((made_user_id IS NULL) = (made_at_ms IS NULL))
) STRICT;

-- table invitation_link
CREATE TABLE invitation_link (                             -- class A (D318): one of an invitation's links
  secret_sha256 BLOB PRIMARY KEY REFERENCES "grant"(secret_sha256) ON DELETE RESTRICT,
  invitation_id INTEGER NOT NULL REFERENCES invitation(id) ON DELETE RESTRICT
) WITHOUT ROWID, STRICT;

-- table item
CREATE TABLE item (                                        -- class I, and O/F/A by column
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  -- What it is, in the API's words (D416, D426 section 2); a title, a collection or a person names
  -- it again, tied here by (id, kind).
  kind        TEXT NOT NULL CHECK (kind IN ('movie','series','episode','extra','other','person')),
  filing_library_id  INTEGER REFERENCES library(id) ON DELETE RESTRICT,
  merged_into INTEGER REFERENCES item(id) ON DELETE RESTRICT,  -- D173
  added_at_ms    INTEGER NOT NULL,
  removed_at_ms  INTEGER,
  -- For shows, the series is what is identified (D209): it carries the year its search is keyed on
  -- and the match state a film carries.
  year        INTEGER,                                    -- O: resolved
  -- The day it was released as yyyymmdd, of its year (D366, released.go); NULL undated.
  released_on INTEGER CHECK (released_on IS NULL OR (released_on >= 10000 AND released_on / 10000 = year)),  -- F/A (D172)
  followed_source    TEXT CHECK (followed_source IN ('nfo','tmdb','tvdb','none')),  -- F/A
  followed_source_id TEXT,                                                          -- F/A
  -- Every kind but a person is identified.
  identification_state TEXT CHECK (identification_state IN
                   ('identified','ambiguous','unidentified','confirmed')),
  -- When it was found, derived by the triggers below as item_found defines it (step 0058), class C:
  -- a work's first-found live file's first_seen_at and that file's modified_at, a series' newest
  -- episode's; 0 with none. A new item has none, so each starts at 0 and the triggers move it.
  found_at_ms               INTEGER NOT NULL DEFAULT 0,
  found_file_modified_at_ms INTEGER NOT NULL DEFAULT 0, search_rules_version INTEGER CHECK (search_rules_version > 0),
  CHECK (followed_source_id IS NULL OR followed_source IS NOT NULL),  -- an id is an id at a source
  CHECK ((kind = 'person') = (identification_state IS NULL)),
  UNIQUE (id, kind)                      -- a subtype row names its item and the item's kind (D303, M5)
) STRICT;

-- table item_fts
CREATE VIRTUAL TABLE item_fts USING fts5(                 -- class C (D48)
  name, search_alternates, overview, content='item_text', content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);

-- table item_fts_config
CREATE TABLE 'item_fts_config'(k PRIMARY KEY, v) WITHOUT ROWID;

-- table item_fts_data
CREATE TABLE 'item_fts_data'(id INTEGER PRIMARY KEY, block BLOB);

-- table item_fts_docsize
CREATE TABLE 'item_fts_docsize'(id INTEGER PRIMARY KEY, sz BLOB);

-- table item_fts_idx
CREATE TABLE 'item_fts_idx'(segid, term, pgno, PRIMARY KEY(segid, term)) WITHOUT ROWID;

-- table item_fts_tri
CREATE VIRTUAL TABLE item_fts_tri USING fts5(
  name, search_alternates, content='item_text', content_rowid='id', tokenize='trigram'
);

-- table item_fts_tri_config
CREATE TABLE 'item_fts_tri_config'(k PRIMARY KEY, v) WITHOUT ROWID;

-- table item_fts_tri_data
CREATE TABLE 'item_fts_tri_data'(id INTEGER PRIMARY KEY, block BLOB);

-- table item_fts_tri_docsize
CREATE TABLE 'item_fts_tri_docsize'(id INTEGER PRIMARY KEY, sz BLOB);

-- table item_fts_tri_idx
CREATE TABLE 'item_fts_tri_idx'(segid, term, pgno, PRIMARY KEY(segid, term)) WITHOUT ROWID;

-- table item_genre
CREATE TABLE item_genre (                                   -- class C, derived by the pass
  item_id     INTEGER NOT NULL REFERENCES item(id) ON DELETE RESTRICT,
  genre_id    INTEGER NOT NULL REFERENCES genre(id) ON DELETE RESTRICT,
  ordinal     INTEGER NOT NULL CHECK (ordinal >= 0),  -- its place in its source's list
  PRIMARY KEY (item_id, genre_id)
) WITHOUT ROWID, STRICT;

-- table item_hidden
CREATE TABLE "item_hidden" (user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  item_id INTEGER NOT NULL REFERENCES item(id) ON DELETE RESTRICT, hidden_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, item_id)) WITHOUT ROWID, STRICT;

-- table item_provider_id
CREATE TABLE item_provider_id (                            -- class I; several per provider (ISRCs)
  item_id     INTEGER NOT NULL REFERENCES item(id) ON DELETE RESTRICT,
  provider    TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  PRIMARY KEY (item_id, provider, provider_id)
) WITHOUT ROWID, STRICT;

-- table item_text
CREATE TABLE "item_text" (                             -- class O/F, resolved (D45)
  id          INTEGER PRIMARY KEY AUTOINCREMENT,  -- the full-text indexes' key for the row
  item_id     INTEGER NOT NULL REFERENCES item(id) ON DELETE RESTRICT,
  language    TEXT NOT NULL,
  is_original INTEGER NOT NULL DEFAULT 0 CHECK (is_original IN (0,1)),
  name        TEXT NOT NULL,
  overview    TEXT,
  tagline     TEXT,
  -- class C: the name folded by the one normaliser in Go (diacritics removed, and the atomic
  -- letters no Unicode option decomposes, such as Ø and ß, spelled out), so "Bjork" finds
  -- "Bjørk" (D48).
  search_alternates TEXT, sort_title TEXT,
  UNIQUE (item_id, language)
) STRICT;

-- table library
CREATE TABLE "library" (                                 -- class A
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  name             TEXT NOT NULL,
  kind             TEXT NOT NULL CHECK (kind IN ('movie','series','other')),
  -- the three questions asked at creation (D184), never defaulted:
  metadata_source  TEXT NOT NULL CHECK (metadata_source IN ('nfo_then_tmdb','tmdb','nfo')),
  change_detection TEXT NOT NULL CHECK (change_detection IN ('watch','interval','manual')),
  -- Hours between checks, kept whatever change_detection is, used only for 'interval' (D541 §1).
  check_every_hours INTEGER NOT NULL CHECK (check_every_hours >= 1),
  is_writable      INTEGER NOT NULL CHECK (is_writable IN (0,1)),
  created_at_ms       INTEGER NOT NULL,
  removed_at_ms       INTEGER,
  revision         INTEGER NOT NULL DEFAULT 0,
  -- An other library is never identified online: it reads NFO files alone (D349 section 10).
  CHECK (kind <> 'other' OR metadata_source = 'nfo')
) STRICT;

-- table library_root
CREATE TABLE library_root (                                -- class O: as the node reports it (D107)
  library_id INTEGER NOT NULL REFERENCES library(id) ON DELETE RESTRICT,
  node_id    INTEGER NOT NULL REFERENCES node(id) ON DELETE RESTRICT,
  node_path  TEXT NOT NULL, retired_at_ms INTEGER,
  PRIMARY KEY (library_id, node_id, node_path)
) WITHOUT ROWID, STRICT;

-- table limited_network
CREATE TABLE limited_network (                              -- class A (D769)
  user_id   INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  -- The network, as clientnet.Of names it from the address the core saw the person at, or "home".
  network   TEXT NOT NULL CHECK (network <> ''),
  marked_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, network)
) WITHOUT ROWID, STRICT;

-- table link_memory
CREATE TABLE link_memory (                                  -- class C (D257 section 1); persistent.db again since step 0073 (D427)
  -- Who measured it, "device 3" or a session with no device's "session <key>", and on which
  -- network, the address the core saw its request come from, as clientnet.Of names it.
  player           TEXT NOT NULL,
  network          TEXT NOT NULL,
  -- Its speed, kbit/s, and the spread of the natural logs of the samples it rested on; NULL while
  -- it has said only its steadiness.
  speed_kbps       INTEGER CHECK (speed_kbps > 0),
  speed_log_spread REAL CHECK (speed_log_spread >= 0),
  speed_at_ms         INTEGER,
  -- Its steadiness level (D352 section 3); NULL while it has said only its speed.
  steadiness       INTEGER CHECK (steadiness BETWEEN 0 AND 3),
  steadiness_at_ms    INTEGER,
  -- When it last said anything of the link, the later of the two: what a stale row is found by.
  said_at_ms          INTEGER NOT NULL,
  CHECK ((speed_kbps IS NULL) = (speed_at_ms IS NULL)),
  CHECK ((steadiness IS NULL) = (steadiness_at_ms IS NULL)),
  CHECK (speed_at_ms IS NOT NULL OR steadiness_at_ms IS NOT NULL),
  PRIMARY KEY (player, network)
) WITHOUT ROWID, STRICT;

-- table locator
CREATE TABLE locator (                                     -- class A (discovery-core.md K7)
  session_secret_sha256 BLOB PRIMARY KEY REFERENCES "grant"(secret_sha256) ON DELETE RESTRICT,
  hash        BLOB NOT NULL UNIQUE,      -- SHA-256 of the locator; never the locator
  issued_at_ms   INTEGER NOT NULL
) WITHOUT ROWID, STRICT;

-- table loudness
CREATE TABLE "loudness" (                                -- class O: what the node measured
  payload_hash    BLOB NOT NULL,
  stream_index    INTEGER NOT NULL,
  measured_mix    TEXT NOT NULL CHECK (measured_mix IN ('multichannel','stereo')),  -- as it is, or as stereo
  recipe          INTEGER NOT NULL CHECK (recipe >= 1),  -- how it was measured (D536 §3)
  integrated_lufs REAL,                  -- -70 for silence; NULL when it failed
  range_lu        REAL,
  true_peak_dbtp  REAL,                  -- NULL for silence, which has no peak, or a failure
  failure         TEXT,                  -- FFmpeg's words when it could not be measured
  measured_at_ms     INTEGER NOT NULL, failed_on_version TEXT,
  PRIMARY KEY (payload_hash, stream_index, measured_mix, recipe)
) WITHOUT ROWID, STRICT;

-- table media_segment
CREATE TABLE media_segment (                               -- class O; a person's rows class A
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id     INTEGER NOT NULL REFERENCES file(id) ON DELETE RESTRICT,
  type        TEXT NOT NULL CHECK (type IN ('intro','recap','preview','credits','commercial','unknown',
                'episode_boundary')),
  start_ms    INTEGER NOT NULL CHECK (start_ms >= 0),
  end_ms      INTEGER NOT NULL CHECK (end_ms > start_ms),
  provider    TEXT NOT NULL CHECK (provider IN ('chapters','fingerprint','person')),
  confidence_share  REAL NOT NULL CHECK (confidence_share >= 0 AND confidence_share <= 1)  -- 1 for a chapter's title, a person's
) STRICT;

-- table node
CREATE TABLE node (                                        -- class I + O (the last three)
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  enrolled_at_ms INTEGER NOT NULL,
  removed_at_ms  INTEGER, ffmpeg_sha256 TEXT, named_card TEXT, secret_sha256 BLOB) STRICT;

-- table node_folder
CREATE TABLE node_folder (                                  -- class O: as the node reports it (D107)
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id INTEGER NOT NULL REFERENCES node(id) ON DELETE RESTRICT,
  node_path    TEXT NOT NULL,                   -- absolute on the node, as library_root.root_path
  UNIQUE (node_id, node_path)
) STRICT;

-- table node_pairing_code
CREATE TABLE node_pairing_code (                            -- class I: an admin made it (D894)
  name          TEXT PRIMARY KEY,                       -- the node's configured name it is for
  code_sha256   BLOB NOT NULL,
  made_at_ms    INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL
) STRICT;

-- table node_unconfined_leave
CREATE TABLE node_unconfined_leave (                       -- class A: an admin's acceptance (D450)
  node_id             INTEGER NOT NULL PRIMARY KEY REFERENCES node(id) ON DELETE RESTRICT,
  accepted_by_user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  accepted_at_ms         INTEGER NOT NULL
) STRICT;

-- table ordering
CREATE TABLE ordering (                                    -- D96, D159
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  sequence_id INTEGER NOT NULL REFERENCES "sequence"(id) ON DELETE RESTRICT,
  name          TEXT NOT NULL,           -- 'aired', 'dvd', 'absolute', a person's; 'release' for an album
  provider      TEXT, kind TEXT, source_id TEXT, label TEXT, listed_count INTEGER, is_unlisted INTEGER NOT NULL DEFAULT 0 CHECK (is_unlisted IN (0, 1)),                    -- NULL when user-authored
  UNIQUE (sequence_id, name)
) STRICT;

-- table other_video
CREATE TABLE other_video (                                 -- class C (D349 section 4)
  work_id      INTEGER PRIMARY KEY REFERENCES "work"(id) ON DELETE RESTRICT,
  recorded_at_ms   INTEGER NOT NULL,          -- Unix milliseconds
  recorded_from TEXT NOT NULL CHECK (recorded_from IN ('tag','name','file','user')),
  file_name     TEXT NOT NULL,             -- its file's name, the last part of its path
  file_name_key BLOB NOT NULL              -- file_name's CLDR sort key in the sort_locale, BINARY order
) STRICT;

-- table own_picture_given_up
CREATE TABLE own_picture_given_up (                         -- class A (D493)
  device_id   INTEGER NOT NULL REFERENCES device(id) ON DELETE CASCADE,
  file_id     INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
  given_up_at_ms INTEGER NOT NULL,
  PRIMARY KEY (device_id, file_id)
) WITHOUT ROWID, STRICT;

-- table person
CREATE TABLE person (                                       -- class F, an item of kind 'person'
  id          INTEGER PRIMARY KEY REFERENCES item(id) ON DELETE RESTRICT,
  kind        TEXT NOT NULL CHECK (kind = 'person'),       -- the pair names the item and its kind
  -- Their id at TMDB, whose person ids are numbered apart from its films', so kept here and not in
  -- item_provider_id; NULL for one only an NFO names.
  tmdb_id     TEXT,
  -- Their name as the one normaliser folds it, which finds the person an NFO names again; the
  -- name itself is the item's text, which the full-text indexes read (D48).
  name_key    TEXT NOT NULL,
  -- Their picture as their source names it, a TMDB profile path or an NFO's thumb; not fetched.
  picture_ref TEXT, named_by_item_id INTEGER,
  FOREIGN KEY (id, kind) REFERENCES item(id, kind) ON UPDATE CASCADE ON DELETE RESTRICT
) STRICT;

-- table person_key
CREATE TABLE person_key (                                   -- class A (D527)
  user_id  INTEGER PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  key      BLOB NOT NULL,           -- proof.PersonKey, 32 bytes
  made_at_ms  INTEGER NOT NULL
) STRICT;

-- table place
CREATE TABLE place (                                       -- class I (identity columns) + O (D363 section 2)
  -- Its file's id where the file was first found; a confirmed copy keeps the id it was found with.
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id       INTEGER REFERENCES file(id) ON DELETE RESTRICT,  -- what is here
  node_id       INTEGER NOT NULL REFERENCES node(id) ON DELETE RESTRICT,
  path          TEXT NOT NULL,           -- NFC form, for display and search
  reported_path_raw BLOB NOT NULL,       -- class I: the bytes the node reported, the place's key (D211)
  filesystem_device INTEGER,
  inode         INTEGER,
  modified_at_ms   INTEGER,
  first_seen_at_ms INTEGER NOT NULL,
  last_seen_at_ms  INTEGER NOT NULL,
  removed_at_ms    INTEGER,                 -- tombstone: only on a positive report (D34, D179)
  read_outcome        TEXT NOT NULL CHECK (read_outcome IN ('read', 'skipped', 'errored')),
  filing_reason TEXT,                    -- the rule verbatim, the error code, what was tried
  error_detail_json TEXT,                -- owner, group, mode; the platform's text (D163)
  attached_to_place INTEGER REFERENCES place(id) ON DELETE RESTRICT, is_unconfirmed INTEGER NOT NULL DEFAULT 0 CHECK (is_unconfirmed IN (0, 1)), read_failure TEXT,  -- a sidecar's video's place
  CHECK (file_id IS NOT NULL OR read_outcome IN ('skipped', 'errored'))
) STRICT;

-- table play_event
CREATE TABLE play_event (                                  -- class A (D165)
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  file_id     INTEGER NOT NULL REFERENCES file(id) ON DELETE RESTRICT,
  device_id   INTEGER REFERENCES device(id) ON DELETE RESTRICT,
  kind        TEXT NOT NULL CHECK (kind IN ('started','paused','seeked','completed','abandoned')),
  position_ms INTEGER NOT NULL,
  happened_at_ms INTEGER NOT NULL,
  happened_mono_ms INTEGER
) STRICT;

-- table play_position
CREATE TABLE play_position (                               -- class A (D81, D157)
  user_id     INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  file_id     INTEGER NOT NULL REFERENCES file(id) ON DELETE RESTRICT,
  position_ms INTEGER NOT NULL,
  report_seq  INTEGER NOT NULL,          -- the report's number within its playback: a repeat is not new
  device_id   INTEGER REFERENCES device(id) ON DELETE RESTRICT,
  updated_at_ms  INTEGER NOT NULL,
  -- The moment of watching the position is for (D217 section 7): the device's monotonic time
  -- anchored to the server's clock when the report arrived (D165). The guard: a report about an
  -- earlier moment does not move it.
  position_read_at_ms INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, file_id)
) WITHOUT ROWID, STRICT;

-- table play_span
CREATE TABLE play_span (                                   -- class A (D165)
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  file_id     INTEGER NOT NULL REFERENCES file(id) ON DELETE RESTRICT,
  device_id   INTEGER REFERENCES device(id) ON DELETE RESTRICT,
  from_position_ms INTEGER NOT NULL,
  to_position_ms   INTEGER NOT NULL,
  started_at_ms  INTEGER NOT NULL,
  ended_at_ms    INTEGER NOT NULL,
  is_unattended   INTEGER NOT NULL DEFAULT 0 CHECK (is_unattended IN (0,1))  -- after "still watching?" went unanswered (D188): never completes anything
) STRICT;

-- table player_failure
CREATE TABLE player_failure (                               -- class O (D590 section 1)
  file_id           INTEGER NOT NULL REFERENCES file(id) ON DELETE CASCADE,
  code              TEXT NOT NULL CHECK (code IN ('cannotMake', 'decode')),
  failure           TEXT NOT NULL,                          -- the newest report's words
  failed_on_version TEXT NOT NULL,                          -- the server's version it was last reported on
  first_failed_at_ms   INTEGER NOT NULL,
  last_failed_at_ms    INTEGER NOT NULL CHECK (last_failed_at_ms >= first_failed_at_ms),
  failure_count     INTEGER NOT NULL CHECK (failure_count > 0),
  sole_device_id    INTEGER,                                -- the one device that failed so; NULL once a second has
  PRIMARY KEY (file_id, code)
) WITHOUT ROWID, STRICT;

-- table position
CREATE TABLE "position" (                                -- season/episode, or disc/track
  ordering_id INTEGER NOT NULL REFERENCES ordering(id) ON DELETE RESTRICT,
  work_id    INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  grp_id      INTEGER REFERENCES grp(id) ON DELETE RESTRICT,  -- its season, or disc; NULL: none
  number_in_group INTEGER,               -- episode, or track
  sort_order  REAL NOT NULL,             -- a total order within the ordering
  PRIMARY KEY (ordering_id, work_id)
) STRICT;

-- table preference
CREATE TABLE preference (                                  -- class A (D24, D57, D90, D103, D230, D428)
  user_id     INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  scope       TEXT NOT NULL CHECK (scope IN ('user','library','item','device','file')),
  scope_id    INTEGER NOT NULL DEFAULT 0,  -- 0 for 'user'; an item's is its film's or its series'
  axis        TEXT NOT NULL,               -- a file's 'subtitle_offset_ms', 'subtitle_used',
                                           -- 'audio_used'; an item's 'subtitle_language',
                                           -- 'audio_language', a series' 'episode_ordering';
                                           -- a user's own 'dialogue_boost', 'levelling'
  value_json  TEXT NOT NULL,               -- JSON; a switch is true or false, and unset is not false
  set_at_ms      INTEGER NOT NULL,
  PRIMARY KEY (user_id, scope, scope_id, axis)
) WITHOUT ROWID, STRICT;

-- table problem_report
CREATE TABLE problem_report (                               -- class A (D524)
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  -- Who made it; NULL once their account is deleted, the report kept for its own 60 days.
  user_id   INTEGER REFERENCES user(id) ON DELETE SET NULL,
  made_at_ms   INTEGER NOT NULL,
  version   TEXT NOT NULL,
  words     TEXT NOT NULL,
  gathered_json TEXT NOT NULL CHECK (json_valid(gathered_json))
, sound_file_id INTEGER REFERENCES file(id) ON DELETE SET NULL, sound_offset_ms INTEGER
  CHECK (sound_offset_ms BETWEEN -2000 AND 2000), seen_at_ms INTEGER) STRICT;

-- table provider_response
CREATE TABLE provider_response (                           -- class F: the stored input (D170)
  item_id     INTEGER NOT NULL REFERENCES item(id) ON DELETE RESTRICT,
  provider    TEXT NOT NULL,
  part        TEXT NOT NULL DEFAULT '',  -- '' the item itself; 'season/N' a series' season listing
  fetched_at_ms  INTEGER NOT NULL,          -- when body_gzip was fetched: the body's age
  last_asked_at_ms INTEGER NOT NULL,        -- when the provider was last asked, with or without a new body
  body_gzip   BLOB NOT NULL,             -- compressed; cast and crew are read from here in Cut A
  PRIMARY KEY (item_id, provider, part)
) STRICT;

-- table purged_watching
CREATE TABLE purged_watching (                             -- class A (D306 section 8)
  user_id         INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  version_id      INTEGER NOT NULL REFERENCES version(id) ON DELETE RESTRICT,
  completed_count INTEGER NOT NULL CHECK (completed_count >= 0),  -- the 'completed' events of its deleted files
  watched_ms      INTEGER NOT NULL CHECK (watched_ms >= 0),       -- the time in their spans
  last_watched_at_ms INTEGER NOT NULL,                               -- the latest of either
  PRIMARY KEY (user_id, version_id)
) WITHOUT ROWID, STRICT;

-- table realm_key
CREATE TABLE realm_key (                                   -- class A (D297)
  user_id       INTEGER PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  master_realm  TEXT NOT NULL,           -- the master realm the key was made for (proof.MasterRealm)
  key           BLOB NOT NULL,           -- proof.RealmKey, 32 bytes
  made_at_ms       INTEGER NOT NULL
) STRICT;

-- table refresh_request
CREATE TABLE refresh_request (                             -- class A
  item_id      INTEGER PRIMARY KEY REFERENCES item(id) ON DELETE RESTRICT,
  requested_at_ms INTEGER NOT NULL,
  -- Whether to ask again for the item's images that were missing or refused.
  should_fetch_images INTEGER NOT NULL CHECK (should_fetch_images IN (0, 1))
) STRICT;

-- table repeat_measurement
CREATE TABLE repeat_measurement (                          -- class O: what the node measured
  payload_hash BLOB NOT NULL,                                -- the file's payload hash
  version      INTEGER NOT NULL CHECK (version > 0),         -- the core's measurement version
  outcome      TEXT NOT NULL CHECK (outcome IN ('found','none','failed')),
  failure      TEXT,                                         -- FFmpeg's words; set only when it failed
  measured_at_ms  INTEGER NOT NULL,
  CHECK ((outcome = 'failed') = (failure IS NOT NULL)),
  PRIMARY KEY (payload_hash, version)
) WITHOUT ROWID, STRICT;

-- table role
CREATE TABLE role (                                        -- class A (D130)
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL UNIQUE,
  is_builtin    INTEGER NOT NULL DEFAULT 0 CHECK (is_builtin IN (0,1)),
  capabilities  TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0) STRICT;

-- table role_library
CREATE TABLE role_library (                                -- class A (D243 section 4)
  role_id          INTEGER NOT NULL REFERENCES role(id) ON DELETE CASCADE,
  library_id       INTEGER NOT NULL REFERENCES library(id) ON DELETE RESTRICT,
  may_rebroadcast  INTEGER NOT NULL DEFAULT 0 CHECK (may_rebroadcast IN (0,1)),
  PRIMARY KEY (role_id, library_id)
) WITHOUT ROWID, STRICT;

-- table root_mount
CREATE TABLE root_mount (                                  -- class O
  node_id           INTEGER NOT NULL REFERENCES node(id) ON DELETE RESTRICT,
  root_path         TEXT NOT NULL,
  mount_path        TEXT NOT NULL,       -- NFC, absolute on the node, like file.path
  filesystem_device INTEGER NOT NULL,    -- st_dev when it was last seen where expected
  is_present        INTEGER NOT NULL CHECK (is_present IN (0, 1)),
  PRIMARY KEY (node_id, mount_path)
) WITHOUT ROWID, STRICT;

-- table root_scan
CREATE TABLE root_scan (                                   -- class O
  node_id      INTEGER NOT NULL REFERENCES node(id) ON DELETE RESTRICT,
  root_path    TEXT NOT NULL,
  completed_at_ms INTEGER NOT NULL,         -- the last scan of this root that finished
  PRIMARY KEY (node_id, root_path)
) WITHOUT ROWID, STRICT;

-- table root_state
CREATE TABLE root_state (                                  -- class O
  node_id           INTEGER NOT NULL REFERENCES node(id) ON DELETE RESTRICT,
  root_path         TEXT NOT NULL,
  filesystem_device INTEGER,             -- st_dev at the last complete scan
  is_mount_point    INTEGER CHECK (is_mount_point IN (0, 1)),
  last_scan_outcome TEXT NOT NULL CHECK (last_scan_outcome IN ('complete', 'unreadable', 'withheld')),
  last_scan_at_ms      INTEGER NOT NULL,
  withheld_scan_started_at_ms INTEGER,      -- the withheld scan's start: what it did not see goes
  withheld_reason   TEXT,                --   once the admin confirms
  are_removals_approved INTEGER NOT NULL DEFAULT 0
    CHECK (are_removals_approved IN (0, 1)), is_last_scan_partial INTEGER NOT NULL DEFAULT 0
  CHECK (is_last_scan_partial IN (0, 1)),  -- class A: the admin said the files are gone
  PRIMARY KEY (node_id, root_path)
) WITHOUT ROWID, STRICT;

-- table schema_meta
CREATE TABLE schema_meta (
  id                 INTEGER PRIMARY KEY CHECK (id = 1),
  compatible_version INTEGER NOT NULL  -- oldest schema whose code can still use this file
) STRICT;

-- table schema_step
CREATE TABLE schema_step (                                 -- class I: the runner's own record
  version INTEGER PRIMARY KEY,
  sha256  TEXT NOT NULL                  -- hex, of the step file's bytes
) STRICT;

-- table secret
CREATE TABLE secret (                                      -- class A, sealed (D194)
  scope       TEXT NOT NULL CHECK (scope IN ('server','user')),
  user_id     INTEGER REFERENCES user(id) ON DELETE RESTRICT,  -- NULL for 'server'
  name        TEXT NOT NULL,             -- 'tmdb_api_key', 'opensubtitles_password', 'turn_secret'…
  key_id      INTEGER NOT NULL,          -- which secret.key sealed it (rotation)
  nonce       BLOB NOT NULL,             -- 24 bytes, XChaCha20-Poly1305
  ciphertext  BLOB NOT NULL,             -- ciphertext; the associated data is (scope, user_id, name)
  last_chars  TEXT,                      -- last four characters of an API key; NULL for a password
  set_by_user_id INTEGER REFERENCES user(id) ON DELETE RESTRICT,
  set_at_ms      INTEGER NOT NULL,
  CHECK ((scope = 'server') = (user_id IS NULL))
) STRICT;

-- table sequence
CREATE TABLE "sequence" (                                  -- class A or O
  id          INTEGER PRIMARY KEY REFERENCES item(id) ON DELETE RESTRICT,
  -- A collection is a series, as its item says (D426 section 2); a box set returns with its feature.
  kind        TEXT NOT NULL CHECK (kind = 'series'),
  created_by  TEXT NOT NULL CHECK (created_by IN ('scanner','provider','user')), files_ordering_id INTEGER REFERENCES ordering(id) ON DELETE SET NULL,
  FOREIGN KEY (id, kind) REFERENCES item(id, kind) ON UPDATE CASCADE ON DELETE RESTRICT
) STRICT;

-- table setting
CREATE TABLE setting (                                     -- class A: the server's (D200)
  key         TEXT NOT NULL PRIMARY KEY, -- a name from the settings registry in code
  value_json  TEXT NOT NULL,             -- JSON
  set_by_user_id INTEGER REFERENCES user(id) ON DELETE RESTRICT,  -- NULL: the setup wizard
  set_at_ms      INTEGER NOT NULL,
  -- Whether a person set it (D201 section 1): any manual set marks it, even to its starting
  -- value; "set to default" clears it; a release that changes a starting value moves every
  -- unmarked row to the new one.
  is_modified INTEGER NOT NULL DEFAULT 0 CHECK (is_modified IN (0, 1))
, revision INTEGER NOT NULL DEFAULT 0) STRICT;

-- table sort_key
CREATE TABLE sort_key (                                     -- class C (D47)
  item_id       INTEGER NOT NULL,
  locale       TEXT NOT NULL,
  listing       TEXT NOT NULL,           -- the list it sorts in: its item's kind (audit 1)
  collation_key BLOB NOT NULL,           -- CLDR sort-key bytes, BINARY order
  PRIMARY KEY (item_id, locale),
  FOREIGN KEY (item_id, listing) REFERENCES item(id, kind) ON UPDATE CASCADE ON DELETE CASCADE
) WITHOUT ROWID, STRICT;

-- table sqlite_sequence
CREATE TABLE sqlite_sequence(name,seq);

-- table stream
CREATE TABLE stream (                                      -- class O; not "track" (D186)
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  bytes_file  INTEGER NOT NULL REFERENCES file(id) ON DELETE RESTRICT, -- where the bytes are
  video_file  INTEGER NOT NULL REFERENCES file(id) ON DELETE RESTRICT, -- the video it serves
  stream_index INTEGER,                  -- NULL for a whole-file sidecar
  kind        TEXT NOT NULL CHECK (kind IN ('video','audio','subtitle','attachment')),
  codec       TEXT,
  container_language TEXT,               -- as the container carried it
  language    TEXT,                      -- BCP 47, normalised (D24)
  container_title TEXT,
  disposition_flags INTEGER NOT NULL DEFAULT 0,  -- FFmpeg's flags, as found
  channel_count INTEGER, is_attached_picture INTEGER NOT NULL
  GENERATED ALWAYS AS ((disposition_flags & 1024) <> 0) VIRTUAL,
  UNIQUE (bytes_file, stream_index)
) STRICT;

-- table subtitle_text
CREATE TABLE subtitle_text (                               -- class O: what the node made
  source_hash  BLOB NOT NULL,
  stream_index INTEGER NOT NULL,         -- the track's stream index in that file; 0 for a fetched subtitle
  ass          BLOB,                     -- for JASSUB; NULL when it could not be made
  vtt          BLOB,                     -- for the cast receiver; NULL when it could not be made
  failure      TEXT,                     -- why it could not be made: FFmpeg's exit and stderr tail
  made_at_ms      INTEGER NOT NULL, failed_on_version TEXT,
  PRIMARY KEY (source_hash, stream_index),
  CHECK ((failure IS NULL) = (ass IS NOT NULL AND vtt IS NOT NULL))
) STRICT;

-- table system_library
CREATE TABLE system_library (                              -- class A: the server's own (D435)
  kind       TEXT NOT NULL PRIMARY KEY CHECK (kind IN ('system')),
  library_id INTEGER NOT NULL UNIQUE REFERENCES library(id) ON DELETE RESTRICT
) WITHOUT ROWID, STRICT;

-- table trakt_link
CREATE TABLE trakt_link (                                   -- class A (D610)
  user_id           INTEGER PRIMARY KEY REFERENCES user(id) ON DELETE RESTRICT,
  access_token      BLOB NOT NULL,           -- sealed, bound to the row; never the token
  refresh_token     BLOB NOT NULL,           -- sealed, bound to the row; single-use at Trakt
  expires_at_ms        INTEGER NOT NULL,        -- when the access token expires, Unix milliseconds
  account_name      TEXT NOT NULL,           -- the Trakt account's username, shown to its person alone
  linked_at_ms         INTEGER NOT NULL,
  needs_link_again  INTEGER NOT NULL DEFAULT 0 CHECK (needs_link_again IN (0, 1))
, watched_stamp TEXT, history_offer TEXT NOT NULL DEFAULT 'asked'
  CHECK (history_offer IN ('asked', 'send', 'declined', 'done')), read_mark TEXT) STRICT;

-- table trakt_show
CREATE TABLE trakt_show (                                   -- class A (D622)
  user_id       INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  trakt_show_id INTEGER NOT NULL,           -- Trakt's own id of the show
  line          TEXT NOT NULL, series_mark TEXT NOT NULL DEFAULT '',              -- its line in the watched list as last read (section 7)
  PRIMARY KEY (user_id, trakt_show_id)
) WITHOUT ROWID, STRICT;

-- table trakt_work
CREATE TABLE trakt_work (                                   -- class A (D622)
  user_id       INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id       INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  trakt_item_id INTEGER,                    -- Trakt's own id of the film or episode
  line          TEXT,                       -- its line in the watched list as last read (section 7)
  sent_trakt_at_ms INTEGER,                    -- Trakt's time of the last play or pause sent (section 11)
  is_refused    INTEGER NOT NULL DEFAULT 0 CHECK (is_refused IN (0, 1)), trakt_show_id INTEGER,  -- Trakt does not know it
  PRIMARY KEY (user_id, work_id)
) WITHOUT ROWID, STRICT;

-- table trakt_write
CREATE TABLE "trakt_write" (                              -- class A (D622)
  id               INTEGER PRIMARY KEY AUTOINCREMENT,  -- the order the writes were made, and are sent
  user_id          INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id          INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  action           TEXT NOT NULL CHECK (action IN ('add', 'remove')),
  play_id          INTEGER REFERENCES work_play(id) ON DELETE CASCADE,  -- the play an add sends
  made_at_ms               INTEGER NOT NULL,        -- when it was made, Orpheum's clock, Unix milliseconds
  progress_percent         REAL,                    -- a scrobble's percent watched; NULL for a history write
  via              TEXT NOT NULL CHECK (via IN ('scrobble', 'history')),
  is_uncertain     INTEGER NOT NULL DEFAULT 0 CHECK (is_uncertain IN (0, 1)),  -- sent, outcome unknown
  is_backfill      INTEGER NOT NULL DEFAULT 0 CHECK (is_backfill IN (0, 1)),   -- a play from before linking
  trakt_history_id INTEGER,                 -- the one entry a removal names; NULL for the whole title
  entries_before   TEXT                     -- the title's entries read before the first try, JSON
) STRICT;

-- table unavailable_place
CREATE TABLE unavailable_place (                           -- class O (D328): a place that cannot be read now
  node_id   INTEGER NOT NULL REFERENCES node(id) ON DELETE RESTRICT,
  path      TEXT NOT NULL,             -- the root, or the disk's mount point inside it; NFC, absolute
  root_path TEXT NOT NULL,             -- the root it is, or is inside
  unavailable_since_at_ms     INTEGER NOT NULL,          -- the first time in a row it was found so
  cause     TEXT NOT NULL CHECK (cause IN ('not_answering', 'unread', 'missing', 'not_named')),
  PRIMARY KEY (node_id, path)
) STRICT;

-- table unknown_failure
CREATE TABLE unknown_failure (                              -- class O (D511)
  kind            TEXT NOT NULL CHECK (kind <> ''),
  -- What the failure was for, as its kind names it: a job's target, a file, an item.
  subject         TEXT NOT NULL CHECK (subject <> ''),
  error_text      TEXT NOT NULL,
  -- What the tool said besides its error, FFmpeg's standard error among it; '' when it said none.
  output          TEXT NOT NULL DEFAULT '',
  version         TEXT NOT NULL,
  first_failed_at_ms INTEGER NOT NULL,
  last_failed_at_ms  INTEGER NOT NULL CHECK (last_failed_at_ms >= first_failed_at_ms),
  failure_count   INTEGER NOT NULL CHECK (failure_count > 0),
  -- The start of the server it last failed on (a random name, D511 section 4): one an earlier start
  -- left is tried once more at the next.
  start_id        TEXT NOT NULL,
  PRIMARY KEY (kind, subject)
) WITHOUT ROWID, STRICT;

-- table user
CREATE TABLE user (                                        -- class A
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  role_id       INTEGER NOT NULL REFERENCES role(id) ON DELETE RESTRICT,
  password_hash BLOB,
  created_at_ms    INTEGER NOT NULL,
  removed_at_ms    INTEGER,
  admin_note    TEXT                     -- who the account is for, the admin's alone (D246 section 2)
, revision INTEGER NOT NULL DEFAULT 0, sign_in_failures INTEGER NOT NULL DEFAULT 0, last_sign_in_failure_at_ms INTEGER, last_sign_in_failure_address TEXT) STRICT;

-- table version
CREATE TABLE version (                                     -- class I
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  work_id    INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  created_at_ms  INTEGER NOT NULL,
  removed_at_ms  INTEGER
) STRICT;

-- table video_timeline
CREATE TABLE video_timeline (                              -- class O: what the node read (D247 section 10)
  payload_hash BLOB NOT NULL,            -- the bytes it was read from, as file.payload_hash (D179)
  video_stream_index INTEGER NOT NULL,   -- the picture's stream, as ffprobe numbers every stream
  keyframes_ms_json TEXT NOT NULL DEFAULT '[]',  -- JSON: its keyframes' times in ms, ascending: where a chunk can begin
  bytes_in_each_second_json TEXT NOT NULL DEFAULT '[]',  -- JSON: its bytes in each second of the film, by the second
  failure     TEXT,                      -- FFmpeg's words when the file could not be read through; the JSON is then empty
  made_at_ms     INTEGER NOT NULL,
  read_failure TEXT, failed_on_version TEXT,                     -- FFmpeg's words when a full read failed after the index gave the keyframes; NULL otherwise
  PRIMARY KEY (payload_hash, video_stream_index)
) WITHOUT ROWID, STRICT;

-- table whole_file_hash
CREATE TABLE whole_file_hash (                             -- class C
  file_id     INTEGER PRIMARY KEY REFERENCES file(id) ON DELETE RESTRICT,
  sha256      BLOB,                      -- NULL when the node could not read it through
  size_bytes  INTEGER,                   -- the file's, when it was read
  modified_at_ms INTEGER,
  failure     TEXT,                      -- why it could not be read through
  hashed_at_ms   INTEGER NOT NULL
, failed_on_version TEXT) STRICT;

-- table work
CREATE TABLE "work" (                                       -- mixed: see the columns
  id             INTEGER PRIMARY KEY REFERENCES item(id) ON DELETE RESTRICT,
  -- A title is a movie, an episode, an extra or an other video, as its item says (D426 section 2).
  kind           TEXT NOT NULL CHECK (kind IN ('movie','episode','extra','other')),
  runtime_ms     INTEGER,                                    -- O: resolved
  FOREIGN KEY (id, kind) REFERENCES item(id, kind) ON UPDATE CASCADE ON DELETE RESTRICT
) STRICT;

-- table work_play
CREATE TABLE "work_play" (                                -- class A (D622)
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id          INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  played_at_ms        INTEGER NOT NULL,        -- its source's clock, Unix milliseconds
  how              TEXT NOT NULL CHECK (how IN ('play', 'hand', 'trakt', 'carried')),
  trakt_history_id INTEGER,                 -- the entry at Trakt that holds it; NULL for none yet
  trakt_watched_at_ms INTEGER,                 -- Trakt's clock for that entry, Unix milliseconds; never
                                            -- compared with played_at (D622 section 10)
  removed_at_ms       INTEGER,                 -- when it was retired, Orpheum's clock, Unix ms; NULL live
  removed_why      TEXT CHECK (removed_why IN ('unwatched', 'gone', 'superseded')),
  CHECK ((removed_at_ms IS NULL) = (removed_why IS NULL))
) STRICT;

-- table work_watched
CREATE TABLE "work_watched" (                             -- class A (D370)
  user_id    INTEGER NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  work_id    INTEGER NOT NULL REFERENCES "work"(id) ON DELETE RESTRICT,
  -- When it became watched, by playing or by hand; NULL while it is not.
  watched_at_ms INTEGER,
  -- When its person last marked it by hand, watched or unwatched; NULL for never. A position in one
  -- of its files watched at or before it is not where it resumes.
  marked_at_ms  INTEGER,
  -- A row says something: watched, or marked unwatched.
  CHECK (watched_at_ms IS NOT NULL OR marked_at_ms IS NOT NULL),
  PRIMARY KEY (user_id, work_id)
) WITHOUT ROWID, STRICT;

-- trigger file_filing_found_ad
CREATE TRIGGER file_filing_found_ad AFTER DELETE ON file_filing WHEN old.version_id IS NOT NULL BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id = (SELECT version.work_id FROM version WHERE version.id = old.version_id)
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger file_filing_found_ai
CREATE TRIGGER file_filing_found_ai AFTER INSERT ON file_filing WHEN new.version_id IS NOT NULL BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id = (SELECT version.work_id FROM version WHERE version.id = new.version_id)
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger file_filing_found_au
CREATE TRIGGER file_filing_found_au AFTER UPDATE OF version_id ON file_filing
WHEN old.version_id IS NOT new.version_id BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (SELECT version.work_id FROM version WHERE version.id IN (old.version_id, new.version_id))
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger item_found_au
CREATE TRIGGER item_found_au AFTER UPDATE OF found_at_ms, found_file_modified_at_ms ON item
WHEN old.found_at_ms IS NOT new.found_at_ms OR old.found_file_modified_at_ms IS NOT new.found_file_modified_at_ms BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (SELECT series_member.sequence_id FROM series_member WHERE series_member.member_work = new.id)
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger item_text_ad
CREATE TRIGGER item_text_ad AFTER DELETE ON item_text BEGIN
  INSERT INTO item_fts(item_fts, rowid, name, search_alternates, overview)
    VALUES ('delete', old.id, old.name, old.search_alternates, old.overview);
  INSERT INTO item_fts_tri(item_fts_tri, rowid, name, search_alternates)
    VALUES ('delete', old.id, old.name, old.search_alternates);
END;

-- trigger item_text_ai
CREATE TRIGGER item_text_ai AFTER INSERT ON item_text BEGIN
  INSERT INTO item_fts(rowid, name, search_alternates, overview)
    VALUES (new.id, new.name, new.search_alternates, new.overview);
  INSERT INTO item_fts_tri(rowid, name, search_alternates)
    VALUES (new.id, new.name, new.search_alternates);
END;

-- trigger item_text_au
CREATE TRIGGER item_text_au AFTER UPDATE OF name, search_alternates, overview ON item_text
WHEN old.name IS NOT new.name OR old.search_alternates IS NOT new.search_alternates
  OR old.overview IS NOT new.overview BEGIN
  INSERT INTO item_fts(item_fts, rowid, name, search_alternates, overview)
    VALUES ('delete', old.id, old.name, old.search_alternates, old.overview);
  INSERT INTO item_fts(rowid, name, search_alternates, overview)
    VALUES (new.id, new.name, new.search_alternates, new.overview);
END;

-- trigger item_text_au_trigram
CREATE TRIGGER item_text_au_trigram AFTER UPDATE OF name, search_alternates ON item_text
WHEN old.name IS NOT new.name OR old.search_alternates IS NOT new.search_alternates BEGIN
  INSERT INTO item_fts_tri(item_fts_tri, rowid, name, search_alternates)
    VALUES ('delete', old.id, old.name, old.search_alternates);
  INSERT INTO item_fts_tri(rowid, name, search_alternates)
    VALUES (new.id, new.name, new.search_alternates);
END;

-- trigger library_root_folder_ai
CREATE TRIGGER library_root_folder_ai AFTER INSERT ON library_root BEGIN
  INSERT INTO node_folder (node_id, node_path) VALUES (new.node_id, new.node_path)
  ON CONFLICT (node_id, node_path) DO NOTHING;
END;

-- trigger place_found_ad
CREATE TRIGGER place_found_ad AFTER DELETE ON place WHEN old.file_id IS NOT NULL BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (
      SELECT version.work_id FROM file_filing CROSS JOIN version ON version.id = file_filing.version_id
      WHERE file_filing.file_id IN (old.file_id))
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger place_found_ai
CREATE TRIGGER place_found_ai AFTER INSERT ON place WHEN new.file_id IS NOT NULL BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (
      SELECT version.work_id FROM file_filing CROSS JOIN version ON version.id = file_filing.version_id
      WHERE file_filing.file_id IN (new.file_id))
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger place_found_au
CREATE TRIGGER place_found_au AFTER UPDATE OF removed_at_ms, modified_at_ms, file_id ON place
WHEN old.removed_at_ms IS NOT new.removed_at_ms OR old.modified_at_ms IS NOT new.modified_at_ms
  OR old.file_id IS NOT new.file_id BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (
      SELECT version.work_id FROM file_filing CROSS JOIN version ON version.id = file_filing.version_id
      WHERE file_filing.file_id IN (old.file_id, new.file_id))
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger position_found_ad
CREATE TRIGGER position_found_ad AFTER DELETE ON position BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id = (SELECT ordering.sequence_id FROM ordering WHERE ordering.id = old.ordering_id AND ordering.name = 'aired')
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger position_found_ai
CREATE TRIGGER position_found_ai AFTER INSERT ON position BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id = (SELECT ordering.sequence_id FROM ordering WHERE ordering.id = new.ordering_id AND ordering.name = 'aired')
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger position_found_au
CREATE TRIGGER position_found_au AFTER UPDATE OF ordering_id, work_id ON position
WHEN old.ordering_id IS NOT new.ordering_id OR old.work_id IS NOT new.work_id BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (
      SELECT ordering.sequence_id FROM ordering
      WHERE ordering.id IN (old.ordering_id, new.ordering_id) AND ordering.name = 'aired')
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger version_found_ai
CREATE TRIGGER version_found_ai AFTER INSERT ON version BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id = new.work_id
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger version_found_au
CREATE TRIGGER version_found_au AFTER UPDATE OF work_id, removed_at_ms ON version
WHEN old.work_id IS NOT new.work_id OR old.removed_at_ms IS NOT new.removed_at_ms BEGIN
  UPDATE item SET
    found_at_ms = (SELECT derived.found_at_ms FROM item_found AS derived WHERE derived.item_id = item.id),
    found_file_modified_at_ms = (
      SELECT derived.found_file_modified_at_ms FROM item_found AS derived WHERE derived.item_id = item.id)
  WHERE item.id IN (old.work_id, new.work_id)
    AND EXISTS (
      SELECT 1 FROM item_found AS derived WHERE derived.item_id = item.id
        AND (item.found_at_ms IS NOT derived.found_at_ms
          OR item.found_file_modified_at_ms IS NOT derived.found_file_modified_at_ms));
END;

-- trigger work_play_retired_au
CREATE TRIGGER work_play_retired_au AFTER UPDATE OF removed_at_ms ON work_play
WHEN new.removed_at_ms IS NOT NULL AND old.removed_at_ms IS NULL BEGIN
  DELETE FROM trakt_write WHERE play_id = new.id;
END;

-- view file_place
CREATE VIEW file_place AS
SELECT place.file_id, place.id AS place_id
FROM place
WHERE place.removed_at_ms IS NULL AND place.id = (
  SELECT first.id FROM place AS first
  WHERE first.file_id = place.file_id AND first.removed_at_ms IS NULL
  ORDER BY first.id <> first.file_id, first.first_seen_at_ms, first.id LIMIT 1);

-- view item_found
CREATE VIEW item_found AS
SELECT item.id AS item_id,
  CASE WHEN item.kind = 'series' THEN coalesce((
    SELECT member.found_at_ms FROM series_member CROSS JOIN item AS member ON member.id = series_member.member_work
    WHERE series_member.sequence_id = item.id
    ORDER BY member.found_at_ms DESC, member.found_file_modified_at_ms DESC LIMIT 1
  ), 0) ELSE coalesce((
    SELECT (SELECT min(found.first_seen_at_ms) FROM place AS found WHERE found.file_id = file_place.file_id) AS first_found
    FROM version
    CROSS JOIN file_filing ON file_filing.version_id = version.id
    CROSS JOIN file_place ON file_place.file_id = file_filing.file_id
    CROSS JOIN place ON place.id = file_place.place_id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
    ORDER BY first_found, coalesce(place.modified_at_ms, 0) DESC LIMIT 1
  ), 0) END AS found_at_ms,
  CASE WHEN item.kind = 'series' THEN coalesce((
    SELECT member.found_file_modified_at_ms FROM series_member
    CROSS JOIN item AS member ON member.id = series_member.member_work
    WHERE series_member.sequence_id = item.id
    ORDER BY member.found_at_ms DESC, member.found_file_modified_at_ms DESC LIMIT 1
  ), 0) ELSE coalesce((
    SELECT coalesce(place.modified_at_ms, 0)
    FROM version
    CROSS JOIN file_filing ON file_filing.version_id = version.id
    CROSS JOIN file_place ON file_place.file_id = file_filing.file_id
    CROSS JOIN place ON place.id = file_place.place_id
    WHERE version.work_id = item.id AND version.removed_at_ms IS NULL
    ORDER BY (SELECT min(found.first_seen_at_ms) FROM place AS found WHERE found.file_id = file_place.file_id),
      coalesce(place.modified_at_ms, 0) DESC LIMIT 1
  ), 0) END AS found_file_modified_at_ms
FROM item;

-- view item_source_id
CREATE VIEW item_source_id AS
SELECT item.id AS item_id, item.followed_source AS provider, item.followed_source_id AS provider_id
FROM item
WHERE item.followed_source IN ('tmdb', 'tvdb') AND item.followed_source_id IS NOT NULL
UNION ALL
SELECT item_provider_id.item_id, item_provider_id.provider, item_provider_id.provider_id
FROM item_provider_id;

-- view library_place
CREATE VIEW library_place AS
SELECT library_root.library_id, library.kind AS library_kind, library_root.node_id, library_root.node_path,
  place.id AS place_id, place.file_id, place.path, place.reported_path_raw, place.read_outcome, place.first_seen_at_ms
FROM place
JOIN library_root ON library_root.node_id = place.node_id AND library_root.retired_at_ms IS NULL
JOIN library ON library.id = library_root.library_id AND library.removed_at_ms IS NULL
WHERE place.removed_at_ms IS NULL
  AND place.reported_path_raw > CAST(CASE WHEN library_root.node_path = '/' THEN '/'
    ELSE library_root.node_path || '/' END AS BLOB)
  AND place.reported_path_raw < CAST(CASE WHEN library_root.node_path = '/' THEN '0'
    ELSE library_root.node_path || '0' END AS BLOB)
  AND library_root.node_path = (
    SELECT above.node_path FROM library_root AS above
    WHERE above.node_id = place.node_id AND above.retired_at_ms IS NULL
      AND place.reported_path_raw > CAST(CASE WHEN above.node_path = '/' THEN '/'
        ELSE above.node_path || '/' END AS BLOB)
      AND place.reported_path_raw < CAST(CASE WHEN above.node_path = '/' THEN '0'
        ELSE above.node_path || '0' END AS BLOB)
    ORDER BY CAST(CASE WHEN above.node_path = '/' THEN '/' ELSE above.node_path || '/' END AS BLOB) DESC
    LIMIT 1);

-- view live_work_play
CREATE VIEW live_work_play AS
SELECT id, user_id, work_id, played_at_ms, how, trakt_history_id, trakt_watched_at_ms
FROM work_play
WHERE removed_at_ms IS NULL;

-- view series_member
CREATE VIEW series_member AS
SELECT ordering.sequence_id, position.work_id AS member_work, position.sort_order
FROM ordering
JOIN position ON position.ordering_id = ordering.id
WHERE ordering.name = 'aired';

-- view version_library
CREATE VIEW version_library AS
SELECT file_filing.version_id, file_filing.file_id, library_place.place_id, library_place.library_id
FROM file_filing
JOIN library_place ON library_place.file_id = file_filing.file_id
  AND library_place.library_kind = file_filing.library_kind
WHERE file_filing.version_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM system_library WHERE system_library.library_id = library_place.library_id);
