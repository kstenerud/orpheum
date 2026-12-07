> **ABOUTME:** An audit of the store, the API, the scanner and the player against the media kinds and
> sets note (2026-11-29): what the design takes later and what it would cost.

# Can today's architecture take media kinds and sets? An audit

- **Status:** Nothing decided; its verdict is summed up in [media-kinds-and-sets.md](../plans/media-kinds-and-sets.md) §10.

2026-11-29. A read-only audit of the repository against
`docs/contributors/design/plans/media-kinds-and-sets.md` (the note). Nothing was changed, run or
committed. Every claim about the code gives a `file:line`. Paths are relative to the repository root.
"Baseline" means `internal/store/migrations/0086_baseline.sql`.

## Verdict

The store holds up better than the note's §10 suggests. Little of what the note needs is costly to
add later because of the data people will have. The two things the note lists as the main store
changes need no early schema work. **A place kept per file** can stay as it is: a place "per thing"
can be worked out from the per-file places, the way Continue Watching already does for a film with
two copies. **Nothing counts plays** is not quite true: every finished play is logged, and the log
is kept. Widening the closed lists of kinds is a one-row schema edit whatever the size of the
database (the project's own SQL standard says so). Every client (the web app and the cast receiver)
is served by the core it talks to, so API shapes are also cheap to change until native apps ship.
The real costs are code and screens, not data. Three things in the code will spread if left: one
work is assumed to sit in exactly one series; the player lives inside the Play page, which is torn
down on every page change; and a few wire names say "episode" or "movie" where a set or a later
kind will need something wider. A sound-only file plays today only when the device can play the
file as it is. If it needs converting, it fails at once, because chunks are cut at the picture's
keyframes.

## Seam by seam

Cost: **S** = a step or a few files; **M** = a feature's worth across packages; **L** = a redesign
touching many packages and screens. "Now" means before beta installs hold real data. "Later" means
after.

| Seam | Holds today? | What would have to change | Cost now / later | Evidence |
| --- | --- | --- | --- | --- |
| Closed lists of kinds (`library.kind`, `file_filing.library_kind`, `item.kind`, `work.kind`, `sequence.kind`) | No: each is a fixed list | Widen each list when a kind arrives | S / S. The SQL standard widens a list by editing its one schema row (`writable_schema`), with no rebuild and no copying of rows, so the size of the data does not matter. The migration runner does not support this yet: the first step that widens a list adds it | Baseline:395 (replaced by 0101_library_check_hours.sql:17), :411, :449, :477, :485; `docs/contributors/standards/sql.md:154-173` |
| An ordered run (`sequence` → `ordering` → `grp` → `position`) | Yes, for series. Groups are "a season, or a disc"; ordering names include "'release' for an album"; `sort_order` is a real number, so a run by date fits | Nothing for books, podcasts or albums as runs | — | Baseline:167-173, :635-649 |
| A set's entries (a series, a season or another set as an entry) | No: a `position` names one `work`. D160's "a member may be a Collection" was designed, then dropped when the schema was rebuilt (D426 §6 kept `collection_member` for box sets only, and the table is no longer there) | A new entries table, plus a check that a set never holds itself (D160 point 2) | M / M. It is a new table, and no existing row has to change | Baseline:642-649 (`work_id NOT NULL`, key `(ordering_id, work_id)`); `docs/contributors/decisions/working-notes.md:12049-12056` (D160 point 1), :26381 (D426 §6); `grep collection_member` in the baseline finds nothing |
| "Which run is this work in?" | **No, by assumption.** The schema lets one work sit in several orderings (the index on `position(work_id)` is not unique). But the code reads an episode's series with a `:one` query over its "aired" positions, so a second sequence holding the work would make it pick one arbitrarily. Up Next, Previous/Next, Home's Next Up and Watch Together's end of film all go through this | Make the sequence explicit wherever "next" is asked (the opened set or run), not looked up from the work | **S now / M later.** The cost grows with every feature built on the assumption, starting with the info page revamp's Previous/Next | Baseline:856; `internal/store/queries/browse.sql:195-202`; `internal/core/library/ordering.go:77-79`; `internal/core/library/next_up.go:296-325`, :330-338; `internal/core/together/film_end.go:12-17` |
| A place (resume point) | Yes, kept per file on purpose (D157: two copies of one film do not share a timeline, PAL speed-up among other reasons). Each file keeps its own place; Continue Watching shows the work once at its most recently watched copy and names the file when two are partway; a title's page lists each file's place | Keep it per file. A book in many files would get its place "per book" as the newest of its files' places, with the files in part order. That is a read-side rule, as Continue Watching already is. Only the podcast held as both sound and video asks for a place to cross files, which D157 forbids (see the questions) | S / S. Nothing in the data has to move | Baseline:186-197; `internal/store/queries/play.sql:54-87`, :302-317; `internal/core/library/home.go:37-90`; working-notes.md:11606 (D157) |
| A work in many files (a book's folder) | **Not really.** The schema has `file_filing.part_index` ("order within a multi-part Version"), but no query writes it: the only inserts into `file_filing` leave it out. The identifier only knows miniseries "part 2" names. Each file of a folder would become its own title today | Teach filing to put many files into one version in order, and make playback, the Play route and the player step from one file to the next | M / M. Nothing stored would have to be redone | Baseline:409-417; `internal/store/queries/file.sql:368-383`; `internal/core/identify/filename.go:95` |
| Chapters | Partly. The node asks FFmpeg for chapters, and the probe keeps them, raw, in `file_probe.probe_json`. Only chapters named like an intro or the credits become segments | Derive a chapter list from the stored probe (or from file edges for a folder book) | S / S. The data is already kept, so a later derivation needs no rescan | `internal/node/probe/probe.go:48`; `internal/nodeproto/probe.go:33`, :142-143; baseline:84-88; `internal/core/library/segments.go:75-95`; `0094_media_segment.sql:1-15` |
| Finding sound files | No. The scan reads files only by a fixed list of video extensions (mkv, mp4, avi and so on). mp3, m4a, m4b, flac and opus are not on it. An mp4 or mkv with sound alone is read and filed as a film (unverified past the extension check) | Add the extensions with the kind. Decide what a sound-only file in a video library becomes | S / S (a list in code) | `internal/platform/videofile/videofile.go:15-31`, :47-51 |
| Dated episodes (podcasts) | No. Dates in names are stripped so they are not taken for episode numbers. Daily shows are outside the beta (D306 §4). The "other" kind's `recorded_at` is a date-led title that already exists | Identify by date | M / M, code only | `internal/core/identify/filename.go:79-81`; baseline:420-426 |
| "Finished" | Percent of the file's length, set server-wide (`finishedAfterPercent`), not per kind | A rule in time for long works (note §4.1) | S / S, logic only | `internal/core/playback/watched.go:126-160`; `internal/core/library/home.go:37-40` |
| Watched marks and rewatching | Yes: watched is kept per (person, work); a rewatched film shows as such. A run does not exist: once a series' last episode is watched, Home's Next Up offers nothing, so rewatching a series means marking it unwatched | A run (who, which set, started when, where it stands) | M / M. A person's first run can be worked out later from today's marks and logs, so nothing now is lost | Baseline:357-370; `internal/core/library/home_next_up.go:80-101`; `internal/store/queries/play.sql:235-247` |
| Counting plays | **Mostly holds.** Every "completed" play event and every watched stretch is logged per person and file, with times, and kept. They are removed only when the person or the file is removed, and a removed file's counts are first summed into `purged_watching.completed_count` | Count from the log (recents, play counts for music) | S / S | Baseline:175-183, :200-210, :325-332; `internal/store/queries/play.sql:132-138`, :181-185; `internal/core/playback/purge.go:26-27`; `internal/core/playback/forget.go:18-19` |
| Settings per show (speed, skipping the start) | Yes: preferences have an item scope and a free-text setting name | Nothing in the store | — | Baseline:593-603 |
| API: kinds on the wire | Mostly. Every `kind` list in a response is marked open (`x-extensible-enum`), and the rules say a client skips a kind it does not know. Continue Watching's `kind` says "movie" where every other answer says "film", which breaks the API's own wording. The generated TypeScript types are closed lists | Fix the odd "movie". Have the web skip kinds it does not know (unverified that it does) | S / S while the core serves every client, M once native apps exist | `internal/core/api/kinds.go:9-13`; `internal/core/api/home.go:22-25`, :126; `internal/core/library/home.go:81-83`; `web/packages/sdk/src/gen/api.ts:4123`; `docs/contributors/design/plans/api-compatibility.md:42-56` |
| API: "next" and "continue" are about one file and one episode | Partly. Up Next answers `upNext.episode`, with season-style `groupNumber` and `numberInGroup`. Continue and Next Up rows carry one `fileId` and a `positionMs`. GET /home takes no list of kinds, although D432 §1 says a list names its kinds | Neutral names for set entries. A place for a whole multi-file work. A `kind` filter on Home before a new kind can appear there | S now / M after native apps. Every client today is the core's own build (the web client through the loader, the cast receiver under `/cast/`), so a renamed field reaches every client in the same release | `internal/core/api/up_next.go:15-30`; `internal/core/api/browse.go:182-192`; `internal/core/api/home.go:33-37`, :89; `docs/contributors/design/plans/client-from-core.md:1-3`; `web/apps/cast-receiver/README.md:3-4` |
| Playing a sound-only file | Partly. The playback decision copes with no picture. But cutting a file into chunks needs a picture: a file with none fails ("has no picture"), and playback answers "cannot be converted for this device". So it plays only when the device can play the file as it is. Sound already has its own stream kinds in the node (`StreamSound`, `StreamSoundCopied`), and a cut by time (`TimeGridOf`) already exists | Cut a sound-only file by time, and offer sound alone | M / M, code only | `internal/core/decide/decide.go:133-153`; `internal/core/decide/classify.go:127-134`; `internal/core/chunks/grid.go:146-157`, :168-182, :229-231; `internal/core/playback/playback.go:31-34`; `internal/node/chunks/arguments.go:406-433` |
| Web: a strip that keeps playing | No. Playing is a page (`play`, by `fileId`) drawn inside the page area, which is rebuilt on every change of address, so leaving the page ends the player (inferred from the structure, not traced). The app shell sits above the pages and stays. Watch Together already hands a kept `<video>` element to the player | Move whatever owns playback up into the shell, with the page and the strip both showing it | M / M, code only | `web/apps/web/src/app.tsx:300-313`, :397-411, :430-441; `web/apps/web/src/screen-load.tsx:338-347`; `web/apps/web/src/film-player.tsx:149`, :314-325; `web/apps/web/src/together-viewer.tsx:408` |
| Web: film and series fixed in routes and menus | Yes, they are fixed. Routes `films`, `series`, `title`, `series-page`; `itemRoute` sends anything not a series to the title page. The top bar lists Films, Series and Libraries. Browse and Home rows are typed "film" or "series" | New routes and menu entries when a kind arrives (note §9 already defers this) | M / M, code only | `web/apps/web/src/router.ts:55-95`, :156-160; `web/apps/web/src/app-shell.tsx:123-184`; `web/apps/web/src/browse.tsx:80`; `web/apps/web/src/home.tsx:49-52` |
| Watch Together's place | A party's place lives only in memory: the file, position, speed and the title it plays as. A restart ends every party. "After this" follows the host's ordering. Guests are short-lived accounts. Nothing is stored about a party | A party that can be kept (an id that outlives a restart, its members, its run) | M / M. Nothing stored today would have to change | `internal/core/together/doc.go:3-10`, :19-21; `internal/core/together/hub.go:138-203`; `internal/core/together/film_end.go:12-17` |

## Cheap now, dear later

Most valuable first. None of these needs a schema step.

1. **Stop assuming a work sits in one series.** `GetEpisodePlace` takes one row of a work's "aired"
   positions (`browse.sql:195-202`), and Up Next, Previous/Next, Home's Next Up and Watch Together's
   end of film all build on it. Today that is true only because nothing else creates sequences. The
   first set, or the box set that "returns with its feature" (baseline:484), makes it silently wrong.
   Every feature that copies the assumption first (the info page revamp's Previous/Next is next)
   makes the fix bigger. The cheap step: pass the sequence being played through these paths, or at
   least add a `TestArch_` claim that fails when a work appears in two sequences.
2. **Fix the API words while every client is the core's own.** Continue Watching's `kind: "movie"`
   (everything else says "film"), Up Next's `episode` field, and Home with no `kind` filter
   (D432 §1). Today a renamed field reaches every client in the same release. Once native apps exist
   (D584), every old field stays for the compatibility window (D273 §7). Small now; not small then.
3. **Settle D157 against the note's "a place belongs to the thing".** The two disagree (see the
   questions). The answer decides whether multi-file books and sound-plus-video podcasts are a
   read-side rule over per-file places (cheap at any time) or a new place table. That table would
   be dear later only because existing per-file places would then have to be turned into it by
   guessing.
4. **Optional, low value: note a Watch Together party on the play log.** A party's plays are logged
   under each viewer as solo plays, with nothing saying they were watched together. If a party's
   run should ever be rebuilt from history, that history is gone for good. A column that can be
   left empty costs one step now. Skip it if a party's run starts only once the feature exists.

## Fine to leave

- The closed kind lists: widening one is the same one-row edit at any database size.
- Positions per file, watched per work, the play log, preferences per item: all hold.
- Chapters: already kept in the raw probe, so they can be worked out later without a rescan.
- Sound-only playback, cutting by time, the strip, new routes and menus, identifying by date,
  multi-file books, "finished" in time: all code, nothing stored to undo.
- Sets themselves: a new entries table and a run table, both additions next to today's data.

## Open questions for the owner

1. **D157 against the note §8.** D157 keeps a place per file because two copies may not share a
   timeline. Should a podcast episode held as both sound and video be the exception (one place
   across the two), on the ground that they are the same recording? And should a book in many files
   count as one timeline made of its files in order (a "version" of several parts)?
2. **A sound-only file found in a video library today** (an mp4 or mkv with no picture): is it a
   film, an "other" video, or held back until sound kinds exist? Today it becomes a film, and it
   fails on any device that cannot play it as it is.
3. **When a work is in several sets, which "after this" wins** on its own page, opened from Home?
   The set it was opened from, the run the person is in, or the series it belongs to?
4. **Does a party's run outlive the party?** Today a party ends with a restart or when it goes
   idle. A run "that belongs to the group" needs the group to be something kept: who is in it, and
   who may resume it.
5. **Rewatching a series:** should "watch again from the start" (a new run) come before sets, since
   finishing a series' last episode leaves Home's Next Up with nothing to offer?
6. **Audiobook and podcast details:** where do they come from (author, narrator, book series)?
   Only the files' own tags and names? The note says nothing is fetched for podcasts, but says
   nothing about books.

## Not verified

- Whether the web client really skips an item of a kind it does not know. The generated types are
  closed lists. No test of skipping was found.
- Whether a sound-only mp4 or mkv on a device that plays it directly shows a usable page. The player
  is a `<video>` element, which can play sound, but the overlay and the stills were not traced.
- Whether leaving the Play page actually stops playback: inferred from the page being rebuilt per
  address, not traced.
- How the cast receiver handles a sound-only file.
- What the node's chunk maker does with no picture stream. The core refuses first
  (`grid.go:229-231`), so the node is never asked.
