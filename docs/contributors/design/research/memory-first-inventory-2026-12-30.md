# What else D891 §2 would hold in memory (2026-12-30)

> **ABOUTME:** For the owner: every SQLite read left on a path run per request or per poll that
> D891 §2's memory-first rule would move into memory, ranked by what it costs now against how hard
> it is to change. An inventory; nothing here is built.

D891 §2 holds a private server's small, hot state in memory, written through one owner and read
again after each write. Who is asking is the first to be so held (the auth service's principals), built and held back
until the owner chooses how a write from another process, `orpheum reset-admin`, reaches it. The
reads below are the rest found on hot paths, read from the code on 2026-12-30. Line numbers are of
that day.

**How hot:** a playback asks for a chunk of each stream it plays once per chunk, a chunk being at
least `hlsSegmentLengthSeconds` long, and reloads its playlists while it plays: a few requests a
second at most across a household's playbacks. A node polls at least every 25 seconds while idle
(`commandPollHold`, internal/core/assembly/nodes.go:84) and at every batch of commands during a
scan. A page of posters asks for each image. None of this is heavy at D891's scale; each read is
small, and the ranking is of where a read is repeated most for what never changes between writes.

**Out of scope:** the catalog itself (items, files, a browse page and its `COUNT`): it is not small
state, it grows with the library, and SQLite's index is the right place for it.

## Ranked

| # | What | Where | How often | Who writes it | How hard |
| --- | --- | --- | --- | --- | --- |
| 1 | A film as it is cut into chunks: its playable file and probe (`PlayableFile`, the probe's JSON parsed) and its timeline (`GetVideoTimeline`, its keyframes and bytes in each second parsed from JSON) | `Service.cut`, internal/core/chunks/grid.go:222, reads at :224 and :250; reached per request through `offeredStream` (offer.go:663) from `StoreFileOf` (files.go:48) and the playlists | every chunk, init and playlist request of every playback, per stream; the timeline's JSON runs to thousands of numbers for a long film | the scan (file, probe); readthrough (`UpsertVideoTimeline`, internal/core/readthrough/readthrough.go) | medium: a per-file cache of `cutFilm` keyed by file id and grid kind, dropped when readthrough writes the timeline or a scan rewrites the file. Readthrough is one writer, but the scan's file writes are many statements; a version of the file row would serve as the drop |
| 2 | A node's configuration for each answer to its poll: reader limits (`ListDeviceReaderLimits`), watched roots (`ListCheckedRoots`), its folders (`ListNodeFoldersOf`), its named card (`GetNodeNamedCard`) | internal/core/nodes/devices.go:98, internal/core/library/schedule.go:164, internal/core/nodes/channel.go:315, internal/core/nodes/card.go:66 | every poll answer of every node | the admin (limits, card); library roots and folders (library service) | easy to medium: since "perf(nodes): a poll's answer leaves out a configuration the node holds (D891 §2)" the answer is not sent again, but it is still read to learn its generation. Holding it in the nodes service, re-read at the writes of the three owners, removes the reads; the library's root writes would tell the nodes service, as its deletion tells the auth service |
| 3 | Where a direct play's bytes are: the playable file, the place to read and its bytes file (`PlayableFile`, `PlaceToRead`, `BytesFileOf`), the probe parsed | `DirectSource`, internal/core/playback/playback.go:611, called at internal/core/api/playback.go:607 | every Range request of a direct play; a browser makes many, more on a seek | the scan; a node's absences (already memory) | medium: the token already holds the playback in memory (`service.tokens`); the source could be resolved once when the token is made and kept on it, re-resolved only when its place is absent. The choice of place follows nodes coming and going, so a held source must be checked against the absences it already reads |
| 4 | Whether a person reaches an image (`IsArtworkReached`) | `Browser.ReachArt`, internal/core/library/reach.go:75, from internal/core/api/art.go:84 | every image asked for by a person not reaching every library: a page of posters is dozens | the scan (an item's artwork); the library's reach (roles, libraries: the auth service) | medium to hard: the artwork-to-library relation grows with the catalog. A bounded memo of (reach, image) answers, dropped at each scan's end and at each auth write, fits D891 better than holding the relation |
| 5 | Typed settings: each value read is held as text and parsed again (`strictjson`) at every `Int`, `Duration`, `String`, `Bool` | internal/core/settings/settings.go:231-260 | many times per request: the media token's idle time at every chunk and Range request (playback.go:713), the sound's rate at every offer (chunks/offer.go), the segment length at every cut | the settings service alone | easy: the values are already in memory (D891 §2 already holds); parse them once when they are read again after a write |

## The rest, colder

- **A person's library preferences** (`ListPreferencesAtScope`): hidden libraries
  (internal/core/preferences/libraries.go:32), their order (library_order.go:35), failed files
  (failed_files.go:55). Per browse page or home. Written by the preferences service alone: easy.
- **Limited networks** (`IsNetworkLimited`, internal/core/preferences/limited_networks.go:97; the
  cap, `LimitedNetworkCapKbpsOf`, :44, read from internal/core/playback/data_cap.go:26,35). Per
  playback start, per preferences read, per device data-saver read. Written by the preferences
  service alone: easy.
- **The name of who set the server's address** (`GetLiveUserByID`, internal/core/home/address.go:216).
  Per read of the address. The auth service now holds every live person: read it there, easy.
- **The unseen problem reports' count** (`CountProblemReportsUnseen`,
  internal/core/problemreport/keeper.go:470), for the admin's notice. Written by the keeper alone:
  easy, but an admin's page alone reads it.
- **A device's own settings** (`GetLiveDeviceOfUser`, internal/core/playback/device_settings.go:27):
  per playback start. Devices are written by the auth service, which could hold them with the
  sessions: easy once it does.
- **Resume, speeds, unplayable** (internal/core/playback/resume.go:18, speeds.go:129,
  unplayable.go:61): per playback start, per person and file; growing with what is watched, so
  not small state. Leave in SQLite.
- **Node hello and lock reads** (internal/core/nodes/ffmpeg_build.go:45, unconfined.go:81): once per
  connection, not hot.

## What it does not settle

- Item 1 and item 3 hold derived state of the catalog, not configuration: D891 §2 speaks of a
  private server's small state, and whether a per-film cache bounded by the playbacks in progress
  is within it is the owner's call.
- A write from another process (`orpheum reset-admin`, D294) is not seen by any held state until
  the server's next write of it or its restart. This holds already for the auth service's people.
