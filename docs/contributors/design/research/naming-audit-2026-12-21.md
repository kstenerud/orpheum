> **ABOUTME:** The audit of names across the seams between Orpheum's systems (Go, SQL, the API's
> JSON, the node protocol, TypeScript, browser storage, log keys, enumerations), asked for by the
> owner on 2026-12-21: where one concept has two names, where one name means two things, and the
> units each side spells. It ends with a draft naming standard for the owner to rule on.

# Names across the seams, 2026-12-21

- **Asked by:** the owner, 2026-12-21, on [audit-2026-12-21.md](audit-2026-12-21.md)'s items
  4–8 ("ok go ahead with the audit in the next batch"): find where one concept is spelt
  differently on two sides of a seam, and where one name means two things.
- **How:** the lead read items 4–8 against the code, the browser storage keys, the log keys and
  the problem report. Two read-only reviewers swept the API's JSON against the SDK's types and the
  web's code, and the schema and the node protocol against the Go. The lead re-read every row not
  marked; a row marked † is a reviewer's finding the lead did not re-read line by line.
- **The schema read** is the golden of migration 0123,
  `internal/store/testdata/golden/schema-v0123.sql`, cited as `golden:N`. `api.ts` is
  `web/packages/sdk/src/gen/api.ts`, generated from the Go, so it carries the server's names.
- **Earlier work:** [contract-names-2026-09-29.md](contract-names-2026-09-29.md) renamed every
  contract name under D227; sql.md §1's unit rule for columns and setting keys dates from it. What
  follows grew since.
- **Nothing was renamed.** Every proposal waits for the owner.
- **Ruled (the owner, 2026-12-22, D783):** the draft standard is adopted with rule 3's option (b),
  `…AtMs` / `_at_ms`; keys that are data are camelCase (S9); the renames are built now; a renamed
  storage key is read once under its old name; rule 9's four gates are built. The standard is
  [standards/naming.md](../../standards/naming.md).

## The short answer

There is a naming standard per language (go.md §3, §10, §17; typescript.md's Naming; sql.md §1) and
none for a seam. The JSON on the wire is the strongest link: the hand-written TypeScript rarely
renames a field it reads, and sqlc maps columns to Go fields mechanically. The translation layer is
thickest in four places:

1. **The web's own copies of server values** (browser storage keys and the types that hold them):
   `limitedKbps` against `limitedNetworkCapKbps`, `networkLimited` against `isNetworkLimited`.
2. **Units:** a bit rate is `Kbps` and `Bps` side by side, in one struct (`report.go:382–383`); a
   time is `…At`, `…AtMs` and an RFC 3339 string; a length is `durationMs`, `runtimeMs` and
   `lengthMs`; TypeScript's seconds are `S` and `Seconds`. The TypeScript standard's own examples
   (`positionSeconds`, `offsetMilliseconds`, `bitrateBitsPerSecond`) are spelt nowhere in the code.
3. **Words that mean two things:** `device` (a person's browser, and a disk), `person` (a credited
   actor by D416, and a signed-in user in a log), `route` (H1's vocabularies), `path` (a file's
   path, and a connection's way), `level` (four things), `session` (two, on one log line).
4. **Vocabularies for one concept:** the route of a playback has three; "not answering" has three
   spellings; a quality is a `rung`, a `level` and a `quality`.

**Count:** 67 findings in the tables below (A1–A5, W1–W12, H1–H22, S1–S12, N1–N6, K1–K10,
counted once each; the units table restates them and is not counted).

## A. The audit's items 4–8, where each stands

| # | Concept | Each side's name | Where it stands | Proposed |
| --- | --- | --- | --- | --- |
| A1 | The quality for limited networks (item 4) | preference axis `limited_network_cap_kbps` (`internal/store/migrations/0123_limited_network_cap_axis.sql:8`); Go `LimitedNetworkCapKbps` and JSON `limitedNetworkCapKbps` (`internal/core/api/preferences.go:53`, `:279`); web field `limitedKbps` (`web/apps/web/src/quality-choices.ts:41`, `:63`), accessor `caps.limitedKbps()` (`:56`), constants `limitedKbpsKey`, `defaultLimitedKbps` (`web/apps/web/src/data-cap.ts:26`); storage key `orpheum.limitedKbps` (`data-cap.ts:26`, `client-keys.ts:62`) | D780 renamed the axis and the API; the web still holds the old name, and `data-cap.ts` holds both | `limitedNetworkCapKbps` in the web too; storage key `orpheum.limitedNetworkCapKbps` |
| A2 | Whether this network is limited | JSON `isNetworkLimited` (`preferences.go:57`, `:284`); storage key `orpheum.networkLimited`, constant `networkLimitedKey` (`data-cap.ts:35`) | the copy's name drops the predicate | `orpheum.isNetworkLimited`, `isNetworkLimitedKey` |
| A3 | Refused link secrets in the last hour (item 5) | JSON `wrongLinkSecretsLastHour` (`internal/core/api/system.go:187`); translation key `system.wrongLinks` (`web/apps/web/src/system.tsx:137`, `locales/en-system.ts:28`) | the API is renamed (D780); the label's key is not | `system.wrongLinkSecrets` |
| A4 | When a person marked a network limited (item 6) | column `limited_network.marked_at` (`internal/store/migrations/0122…sql`), filled from `clock.Now().UnixMilli()` (`internal/core/preferences/limited_networks.go:94`) | sql.md §1 makes every `…_at` epoch milliseconds on the server's clock, so it has no zone; the unit is in the convention, not the name. The same column name `marked_at` is also a title marked watched (Go `MarkedAt`, `internal/core/playback/watched.go:27`; JSON `markedAt`, `internal/core/api/watched.go:22`, whose unit only its `doc:` says) | the owner's choice in the draft standard, rule 3: keep `…_at` as epoch ms by rule, or spell `…_at_ms` everywhere |
| A5 | The debug switch (item 7) | storage key `orpheum.debug.toolsShown`, constant `debugSwitchKey` (`web/apps/web/src/debug-tools.tsx:24`); "kept per device" (`:26`), from D755 §4's own words | the constant and the key name two things (a switch, tools shown). "Per device" is right by the system's own word: a `device` row is one browser's, its id kept in that browser's storage (`orpheum.deviceId`). What is wrong is that the word is undefined, so a reader takes it as the machine | `orpheum.debug.isToolsShown` with `isToolsShownKey`, or `orpheum.debug.isSwitchOn` with `debugSwitchKey`; and the glossary's `device` (draft rule 8) |

Item 8, the two route vocabularies, is H1 below: there are three.

## W. Words across the whole system

One name meaning two things, or one concept with several names. These cross every seam.

| # | Concept | Each side's name | The mismatch | Proposed |
| --- | --- | --- | --- | --- |
| W1 | A person's browser or app, and a disk | table `device` (`golden:256`) and JSON `deviceId`: a person's browser; table `device_reader_limit.device_key` (`golden:270`) and JSON `deviceKey` (`internal/core/api/system.go:414`): a node's disk, `'zfs:tank'` | one word, two things, one schema | `disk` for the second: `disk_reader_limit.disk_key`, `diskKey` |
| W2 | A signed-in account, and a credited actor | D416 §1 (`people.go:80`: "a user is never a person"); `PersonBody`, `personId` (`internal/core/api/people.go:42`, `:81`) the actor; log value `session=person` for a signed-in user (`internal/core/api/client_problems.go:73`); doc tags "the person's quality" for a user (`preferences.go:53`) | prose and a log word use `person` for the user that D416 says it never is | `user` in names; `person` stays in prose only if D416 is read as names alone. Log value `session=user` |
| W3 | `session` | log key `session` = which kind of client reported (`person`, `guestReceiver`, `togetherGuest`) and `sessionId` = a Watch Together session, on one line (`client_problems.go:131`); `sessions` also a sign-in's (`handOffSession`, `redeemSession`) † | one log line carries `session` and `sessionId` that are not the same session | log key `reporterKind`; `togetherSessionId` for Watch Together (`api.ts` already has it †) |
| W4 | `path` | a file's path almost everywhere (`internal/nodeproto/listing.go:39`, ~40 tags); a WebRTC connection's way, enum `directIpv6…relayed,failed` (`internal/core/api/discovery.go:121`); a voice call's way (`internal/core/together/note_voice.go:41`); an HTTP request line's (`internal/core/rtcapi/channel.go:44`) | the word for a file names a connection's way twice | `connectionWay` or `pairKind` for the two connection fields; `requestPath` for the channel's |
| W5 | `level` | a log level (`internal/core/api/client_problems.go:32`, `internal/nodeproto/recentlog.go:39`, string and int); a quality rung (`playingLevelKbps`, `internal/core/api/report.go:114`, hls.js's word); a loudness 0–1 (`sentLevel`, `note_voice.go:51`; `internal/core/together/playback.go:76`); and `levelling`, loudness normalisation (`internal/core/api/tracks.go:41`) | four meanings | `logLevel`; `rung` for a quality (it already is in the problem report); `loudness` for 0–1; `levelling` stays |
| W6 | A quality on the ladder | `rung` (`internal/core/api/problem_reports.go:89`), `quality` as a string "as the player names it" (`:71`), `qualityKbps` as a number (`report.go:256`), `playingLevelKbps` (`report.go:114`) | one concept, three words, and `quality` is a string here and a rate there | `rung` for the index, `…Kbps` for its rate; no bare `quality` |
| W7 | A media machine | `node` (`internal/node`, `nodeId`); `machineLocked`, `machineOutdated`, `machineSilent` enum values (`api.ts:3304` †); `ServerBody` for the core (†) | `machine` and `node` for one thing | `node…` values |
| W8 | Not answering | `notAnswering`, `silent` / `nodeSilent`, `unavailable` (`api.ts:5123`, `:5528`, `:6084` †) | three words for one state | one word (`notAnswering`), or a documented difference |
| W9 | A film's length | SQL `duration_ms` (`golden:353`) and `runtime_ms` (`golden:1113`); JSON `durationMs` (`internal/core/api/home.go:36`) and `runtimeMs` (`internal/core/api/item.go:157`); `lengthMs` (`internal/nodeproto/fields.go:26`) | three words; two of them differ in meaning (measured against catalogued) and nothing says so | `durationMs` measured, `runtimeMs` catalogued, said in the glossary; `lengthMs` goes |
| W10 | A kind of title | `kind` `film|series|other` and `kind` `film|episode|extra|other` (`api.ts:3692`, `:4293` †) | one key, two vocabularies | `libraryKind` / `itemKind` |
| W11 | A filed place | `place.filing` `('read','skipped','errored')` (`golden:703`) and `file_filing.filing` `('listed','extra','unidentified')` (`golden:335`) | one column name, two vocabularies | `place.read_outcome` |
| W12 | A sign-up link | route `/users/{id}/registration-invitation`, `InviteInputBody`, TS `cancelRegistrationLinks` (†) | invitation, invite, link | `invitation`; `link` only for a shareable URL |

## H. The API's JSON, the Go behind it and the TypeScript reading it

| # | Concept | Each side's name | The mismatch | Proposed |
| --- | --- | --- | --- | --- |
| H1 | A playback's route (item 8) | `api.Route`: `directHome`, `directInternet`, `householdRelay`, `paidRelay` (`internal/core/api/route.go:21–24`), logged under key `route` (`internal/core/api/playback.go:492`); SDK `RouteSeen`: `lan`, `internet`, `householdRelay`, `paidRelay`, `relay` (`web/packages/sdk/src/rtc-pairs.ts:120`); web `LoaderRoute` adds `http` (`web/apps/web/src/loader-interface.ts:50`); JSON `route` enum `http,lan,internet,householdRelay,paidRelay,relay` (`internal/core/api/problem_reports.go:76`), put in words by `routeText` (`internal/core/problemreport/history.go:85`) | one concept, two vocabularies, under one log key and one JSON key; a report holds both. The core's `directHome` is the page's `lan`. A third, finer one is H2 | one Go type and one TS union generated from it: `directHome`, `directInternet`, `householdRelay`, `paidRelay`, `unknownRelay`, `http`; the type `Route` both sides |
| H2 | A WebRTC pair's way | JSON `path` `directIpv6,directIpv4,punchedIpv6,punchedIpv4,hairpinnedIpv4,relayed,failed` (`internal/core/api/discovery.go:121`) | the discovery's view of the same connection, under `path` (W4) | `connectionWay`, said in the glossary as finer than a route |
| H3 | A bit rate in one struct | `StartAtBps` next to `QualityKbps` (`internal/core/api/report.go:382–383`) | bits per second beside kbit/s; and `Bps` reads as bytes per second to many readers | `startAtKbps` |
| H4 | A file's bit rate | JSON `fileBitRateKbps` (`api.ts:6611` †); core `FileBitRateBps` (`internal/core/playback/playback.go:219`) | one value, two units across a seam inside the core | `Kbps` both |
| H5 | An instant on the wire | 82 `…At` tags, about 50 saying "Unix milliseconds" in `doc:` only (`own_link.go:21`, `pairing.go:35`, `together.go:55`); none at all on `createdAt` (`internal/core/api/libraries.go:82`) and others †; `atMs` (`internal/core/api/problem_reports.go:49`, `internal/core/preferences/failed_files.go:29`) | three spellings of an epoch-ms instant | draft rule 3 |
| H6 | `expiresAt` with two types | `int64` Unix ms (`system.go:98`, `accounts.go:38`, `together.go:109`); `time.Time`, an RFC 3339 string (`internal/core/api/airplay.go:68`, `internal/core/api/trakt.go:31`) | one key, a number in five bodies and a string in two | an integer everywhere; no `time.Time` on the wire |
| H7 | A position against an instant | `frameAtMs`, a position in the film (`internal/nodeproto/artwork.go:117`); `recordedAtMs`, `atMs`, wall-clock instants (`internal/nodeproto/probe.go:57`, `problem_reports.go:49`); TS `atS`, a position (`web/packages/player/src/skip-unmade.ts:239`) | `At` is a moment of the clock and a place in the film | `…At` for a clock's instant only; a place in the film is `…PositionMs` (`framePositionMs`) |
| H8 | A span before now | `agoMs` (`problem_reports.go:85`) beside `atMs` (`:49`) | fine in itself; the `…AgoMs`/`…ForMs`/`…AfterMs` family is unlisted | the glossary of suffixes, draft rule 3 |
| H9 | A client's monotonic time | `happenedMonoMs`, `sentMonoMs`, `endedMonoMs` (`api.ts:4039`, `:5882`, `:6467` †); sql.md's `…_mono_ms` (D165) | consistent; noted because it is the one unit rule all sides share | keep |
| H10 | Seconds on the wire | `interestSaidEverySeconds` (`internal/core/api/client_settings.go:26`); query `waitSeconds` (`internal/core/api/playback.go:257`) | every other wire duration is `…Ms` | `…Ms`, or the rule that a cadence a person sets is seconds |
| H11 | A sound offset | number `soundOffsetMs` (`devices.go:30`, `playback.go:132`, `problem_reports.go:56`); object `soundOffset`, a file and a suggestion (`problem_reports.go:33`, `:124`); object `fileSoundOffset` (`playback.go:134`) | one stem, a number and two objects | objects `soundOffsetSuggestion`, `fileSoundOffsetMs` where it is a number |
| H12 | A size | `sizeBytes` throughout; `json:"size"` on Go `SizeBytes` (`internal/core/webclient/manifest.go:30`) | the Go name has the unit, the JSON drops it | `sizeBytes` |
| H13 | `BitRate` against `Bitrate` | `BitRateKbps`, `bitRateBps` (`internal/nodeproto/chunks.go:39`, `probe.go:51`); `bitrate…` in the web and in typescript.md's example | two casings; a grep finds half | `bitRate…` (two words, as ffprobe's `bit_rate`) |
| H14 | A reader count | `readerLimit` (`system.go:304`, `:416`), `reader_limit` (`golden:271`) | no unit; it is a count | keep, with the rule that `Limit` is a count; or `readerCountLimit` |
| H15 | Booleans not predicates | output `gainsReach`, `pending`, `shell`, `isSend` (a verb); query `unwatched`, `genres`, `sections`, `titleCounts`, `discard` (†) | go.md §3 and typescript.md ask predicates; the JSON is not checked | `isPending`, `isSending`, …; query parameters as predicates |
| H16 | A network's kind | `networkKind` `wifi,mobile,unknown`, where `wifi` includes a wired link (`internal/core/api/playback.go:80`) | the value says less than it holds | `unmetered` or `wifiOrWired` |
| H17 | Codec and encoder words | `h264-sdr`, `aac-stereo` (kebab, `playback.go:33` †), `h264_nvenc` (snake, FFmpeg's), `remux`, `x264` | three cases in one family | camelCase for ours; FFmpeg's names kept and marked as FFmpeg's |
| H18 | `Opensubtitles` | `didAskByOpensubtitlesHash` (†) | the service is OpenSubtitles | `didAskByOpenSubtitlesHash` |
| H19 | A copy kept in TS as optional | wire `limitedNetworkCapKbps` 0 = no limit; TS `undefined` = no limit (`web/apps/web/src/data-cap.ts:236` †) | one fact, two encodings | the same encoding both sides |
| H20 | Bits per second in the player | `estimateBps`, `linkBps`, `rateBps`, `startAtBps` (~20 names, `web/packages/player/src/abr.ts:314`), divided by 1000 at the edge (`abr.ts:317`) against wire `linkKbps` | the player's unit is not the wire's; typescript.md's example `bitrateBitsPerSecond` is unused | `…Kbps` at the seam; inside the player either, by rule 3 |
| H21 | Seconds in the player | `positionS` (202 uses), `atS`, `aheadS`, `durationS` against `durationSeconds` (69 uses, `web/packages/player/src/line-fade.ts` and others) | two spellings of seconds; typescript.md's example is `positionSeconds` | one of them, in typescript.md |
| H22 | Login name | `userName`, `accountName` for a Trakt user (`api.ts:7060` †) | `account` is Trakt's, `user` ours | `traktUserName` |

## S. SQL and the Go store, and the stored keys

| # | Concept | Each side's name | The mismatch | Proposed |
| --- | --- | --- | --- | --- |
| S1 | An instant without `_at` | `unavailable_place.since` (`golden:1043`) | sql.md §1 says `…_at` | `unavailable_since_at` |
| S2 | A bare `at` | `trakt_write.at` (`golden:1029`), unit in its comment | the name says neither what nor the unit | `made_at` |
| S3 | A percent without the unit | `trakt_write.progress` REAL, percent watched (`golden:1030`) | unit in a comment | `progress_percent` |
| S4 | A share 0–1 | `media_segment.confidence` (`golden:616`); `concealedShare`, `sentLossShare` in the voice note (`note_voice.go:32`); `…Percent` in settings | a share is `Share`, a percent `Percent`, and a bare word | `…Share` for 0–1, `…Percent` for 0–100 |
| S5 | Booleans without `is_` | `are_removals_approved` (`golden:890`), `may_rebroadcast` (`golden:858`), `should_fetch_images` (`golden:833`) | sql.md asks a predicate, and these are; the prefixes are not the Go and TS lists' | the one prefix list of draft rule 4 |
| S6 | A date as an integer | `item.released_on` YYYYMMDD (`golden:441`) | `_on` is a date, not an instant; unlisted in sql.md | keep `_on`, listed in the standard |
| S7 | A file's modified time | `file.modified_at`, nodeproto `ModifiedAt` (`internal/nodeproto/listing.go:78` †); core `ModifiedAtMs` (`internal/core/artwork/images.go:67`, `internal/core/identify/artwork.go:24`) | the same value is `ModifiedAt` and `ModifiedAtMs` | whichever rule 3 picks, one of them |
| S8 | A path on a node | `library_root.root_path`, `node_folder.path`, `place.path` (NFC, for display) (†) | `path` is a node path, and a display path | `node_path` for the node's |
| S9 | Two casings of stored keys | `setting` keys camelCase (`chunkSoundKbps`, `togetherSeekDriftBeyondMs`, `internal/core/settings/registry.go:106`); `preference` axes snake_case (`limited_network_cap_kbps`, `subtitle_offset_ms`, `internal/core/preferences/preferences.go:130`) | two key casings in one database | draft rule 1: one casing for a key that is data |
| S10 | Preference axes without a predicate or a unit | `dialogue_boost`, `autoplay` (booleans, `preferences.go:139–140`); `sound_range` (a mode: full, light, night, `internal/core/preferences/sound_range.go:20`); `last_played_hidden` (`internal/core/preferences/last_played.go:14`) | sql.md §1 reaches setting keys; these break it | `is_dialogue_boosted`, `is_autoplay_on`, `sound_range_mode` |
| S11 | Setting units off the list | `serverUploadMbps` (`registry.go:109`, all else Kbps), `artworkCacheCeilingGib` (`registry.go:71`, all else bytes) | units with no second user | `serverUploadKbps`, `artworkCacheCeilingBytes`, or the list grows |
| S12 | One family, two units | `chunkKeptAheadSeconds` (`registry.go:119`), `chunkLookaheadSeconds` (`internal/core/settings/registry_sweep.go:46`) against `chunkHoldMs` (`registry.go:117`); `togetherSnapSeeksBeyondSeconds` (`registry_sweep.go:49`) against `togetherSeekDriftBeyondMs` (`registry.go:106`) | siblings disagree; the Go holds `keptAheadMs` for the setting's seconds † | one unit per family |

## N. Core and node (`internal/nodeproto`)

| # | Concept | Each side's name | The mismatch | Proposed |
| --- | --- | --- | --- | --- |
| N1 | A bit rate | `BitRateBps` (`internal/nodeproto/probe.go:51`, `:95`) and `BitRateKbps` (`chunks.go:39`) | two units for one quantity in one package | `Bps` only for ffprobe's raw figure, named `…BitsPerSecond`; `Kbps` otherwise |
| N2 | An instant | `startedAt` (`listing.go:55`), `sentAt` (`report.go:77`) against `recordedAtMs` (`probe.go:57`), `atMs` (`fields.go:19`) | `…At` and `…AtMs` in one package | rule 3 |
| N3 | Cadences | `statusEverySeconds`, `progressEverySeconds` (`hello.go:211`, `:214`) | seconds in a protocol of milliseconds | `…Ms`, or the cadence rule |
| N4 | Throughput | `slowestReadBytesPerSecond` (`hello.go:90`) against `Kbps` for networks | bytes for disks and bits for links is right; unwritten | the rule: disks `BytesPerSecond`, links `Kbps` |
| N5 | A length | `lengthMs` (`fields.go:26`) against `durationMs` (`probe.go:50`, `subtitle.go:21`) | W9 | `durationMs` |
| N6 | Durations in Go | `time.Duration` inside, `int64 …Ms` on the wire, `…Seconds` in settings (†) | three forms of one quantity; go.md §3 allows it, no document names the boundary | write the boundary down (rule 3) |

## K. Browser storage keys and log keys

Storage keys are listed in `web/apps/web/src/client-keys.ts:15–96`.

| # | Concept | Each side's name | The mismatch | Proposed |
| --- | --- | --- | --- | --- |
| K1 | Key and constant disagree | `orpheum.postersARow` / `magnificationKey` (`web/apps/web/src/magnification.ts:48`); `orpheum.controller.ok` / `okChoiceKey` (`controller-choice.ts:23`); `orpheum.reloadedFrom` / `reloadMarkKey` (`reload-mark.ts:29`); `orpheum.pictureBufferLimit` / `formerLimitKey` (`web/packages/player/src/picture-evidence.ts:47`); `orpheum.debug.linkCapKbps` / `linkCapKey`, unit dropped (`link-debug.ts:19`); `orpheum.debug.toolsShown` / `debugSwitchKey` (A5) | a reader at a `getItem` cannot find the key, and back | the constant is the key's last segment plus `Key` |
| K2 | Namespacing | flat `orpheum.limitedKbps`, `orpheum.networkLimited`, `orpheum.postersARow`, `orpheum.transport`, `orpheum.pictureBufferEvidence`; grouped `orpheum.sound.*`, `orpheum.together.*`, `orpheum.debug.*`; the session's `orpheum.` + bare `session`, `kind` (`web/apps/web/src/session.ts:70–74`) | no rule says when a key has an area | `orpheum.<area>.<name>`, the session's keys under `orpheum.session.` |
| K3 | A hyphen | `orpheum-steps` (`web/packages/sdk/src/steps.ts:25`) | every other key uses dots | `orpheum.sdk.steps` |
| K4 | Boolean keys | `toolsShown`, `advancedShown`, `noteDismissed`, `hintCounted`, `networkLimited` | not predicates, as typescript.md asks of a boolean property | `isToolsShown`, … |
| K5 | A listed key with no writer | `orpheum.cast.sending` (`client-keys.ts:67`); no other file names it | stale or built elsewhere: not traced | the owner's list says which |
| K6 | One log key, two meanings | `session` and `sessionId` (W3) | | `reporterKind` |
| K7 | Several keys for one concept | how long an operation took: `tookMs` (`internal/core/api/chunk_sends.go:27`, `internal/core/readthrough/readthrough.go:608`), `elapsedMs` (`internal/core/api/relay.go:43`, `:115`); a wait: `waitMs` (`internal/core/chunks/busy.go:106`, `internal/core/discovery/one_copy.go:89`), `waitedMs` (`internal/core/library/scans.go:536`) | two keys each, where go.md §10 says one event's name is shared | `tookMs`, `waitedMs` |
| K8 | Durations not in ms | `everySeconds` (`internal/node/agent/agent.go:347`); `slog.Duration("waited", …)` (`internal/core/rtcapi/relay_failed.go:141`); `"lasted", ….String()` (`internal/core/providers/trakt/health.go:140`) | go.md §10: a duration is ms under a key ending `Ms` | `everyMs`, `waitedMs`, `lastedMs` |
| K9 | A thing named by kind or bare word | `"file", file` (a path, `internal/core/api/airplay.go:418`; a database file, `cmd/orpheum/config.go:558`); `"playback", voice.Playback` (a state, `internal/core/together/player_log.go:361`) | go.md §10 names ids `<thing>Id`; a bare thing word holds a path or a state | `filePath`, `databaseFile`, `playbackState` |
| K10 | Why, five ways | free-text keys `err`, `why`, `reason`, `cause`, `failure`, `detail`, `problem` (`internal/core/problemreport/fields.go:61`); shape keys `kind` and `jobKind` for one job's kind (`fields.go:28–29`) | five words for a reason, two for a job's kind | `err` for an error, `reason` for a word the code chose; `jobKind` alone |

## Units, side by side

| Quantity | SQL | Go | JSON and nodeproto | TypeScript | Settings | Logs | Name carries the unit? |
| --- | --- | --- | --- | --- | --- | --- | --- |
| An instant | `…_at`, epoch ms by sql.md §1; `since`, `at` (S1, S2) | `int64 …At`, `…AtMs` (S7), `time.Time` inside | `…At` (unit in `doc:` or nowhere), `…AtMs`, an RFC 3339 `expiresAt` (H5, H6) | `…At`, `atMs` | `…_at` axes | `atMs` | by convention only; never for `…At` on the wire |
| A client's monotonic time | `…_mono_ms` | `…MonoMs` | `…MonoMs` | `…MonoMs` | — | — | yes |
| A duration or position | `…_ms` | `time.Duration`, `int64 …Ms` | `…Ms`; `…Seconds` twice (H10, N3) | `…Ms`; seconds as `…S` and `…Seconds` (H21) | `…Ms`, `…Seconds`, `…Minutes`, `…Hours`, `…Days` | `…Ms`; `everySeconds`, a `slog.Duration`, a `String()` (K8) | mostly; seconds spelt two ways in TS |
| A place in the film | `…_ms` | `…Ms` | `positionMs`; `frameAtMs` (H7) | `positionS`, `atS` | — | `positionMs` | yes, but `At` misleads |
| A bit rate | `_kbps` | `…Kbps`, `…Bps` (N1, H4) | `…Kbps`, `startAtBps`, `bitRateBps` | `…Bps` in the player, `…Kbps` at the edge (H20) | `…Kbps`, `serverUploadMbps` (S11) | `…Kbps` | yes, in three units; `Bps` is ambiguous |
| A size | `_bytes` | `…Bytes` | `…Bytes`, `size` (H12) | `…Bytes` | `…Bytes`, `…Gib` (S11) | `…Bytes`, `bytes`, `bytesWritten` | mostly |
| Disk throughput | — | `…BytesPerSecond` | `slowestReadBytesPerSecond` | — | — | — | yes |
| A share | `confidence` REAL 0–1 (S4) | `…Share` | `…Share`, `…Percent` | — | `…Percent` | `…Share` | not for `confidence`, `progress` |
| A count | `reader_limit`, `channel_count` | `…Limit`, `…Count` | `readerLimit` | — | `…Limit`, `…Most`, `…Shown` | `recordCount`, `refusals` | rarely |

## Not covered

- **Not read name by name:** the Watch Together and cast message types (`internal/core/together/*`,
  `internal/core/live/*`) against `web/packages/sdk/src/together*.ts` and `live-connection.ts`;
  the cast receiver (`web/apps/cast-receiver/src`); `pkg/`, `discovery/` and `cmd/` beyond log
  keys; the node's Go names for the protocol's fields (`internal/node`).
- **Not compared:** every TypeScript object literal against `api.ts` (sampled: `data-cap.ts`,
  `quality-choices.ts`, `rtc-pairs.ts`, `loader-interface.ts`, the player's units); sqlc's
  generated names against the columns (sqlc maps them mechanically); every query parameter.
- **Log event names** (`slogx.EventKey`) were not checked for one event spelt two ways; log
  attribute keys were, by a grep for unit suffixes and for the common thing words.
- **Translation keys** (`web/apps/web/src/locales/`) were read only for A3.
- **Rows marked †** are a reviewer's, not re-read by the lead; their line numbers in `api.ts`
  move with every `make generate`.
- **K5** was not traced through git history.

## Draft standard (for the owner)

**A proposal, not a standard.** Nothing below is in `docs/contributors/standards/` and nothing is
enforced. Each rule says the choice it asks of the owner where there is one. Once ruled on, it
would become `standards/naming.md`, with the per-language rules (go.md §3, typescript.md's Naming,
sql.md §1) pointing to it for anything that crosses a seam.

1. **One concept, one stem, spelt by each side's casing alone.** A concept that crosses a seam has
   one name, its stem, made of whole words. Each side spells the stem in its own case and changes
   nothing else:

   | Side | Form | Example |
   | --- | --- | --- |
   | SQL column, preference axis | `snake_case` | `limited_network_cap_kbps` |
   | Go identifier | `PascalCase` / `camelCase`, Go's initialisms (`ID`, `URL`) | `LimitedNetworkCapKbps` |
   | JSON key, nodeproto key, TypeScript, log key, setting key | `camelCase`, an initialism as a word (`Id`, `Url`) | `limitedNetworkCapKbps` |
   | Browser storage key | `orpheum.<area>.<stem>` | `orpheum.dataCap.limitedNetworkCapKbps` |
   | TypeScript constant naming a storage key | `<stem>Key` | `limitedNetworkCapKbpsKey` |

   The map is mechanical: split the stem at its case boundaries, lower-case, join. A rename at a
   seam (`json:"size"` on `SizeBytes`) needs a reason beside it: another program's format, or a
   field kept for an old reader. *Choice for the owner:* whether the `setting` table's keys move to
   snake_case with the preference axes, or the axes to camelCase with the settings (S9); a key that
   is data in a column is one or the other, not both.

2. **A word means one thing in the whole system.** The contested words are fixed in a glossary in
   the standard, one line each: `user` (an account; never `person`, D416), `person` (a credited
   actor), `device` (one browser profile or one app install, as the `device` table and
   `orpheum.deviceId` already mean; a disk is a `disk`), `node` (a media machine; not `machine`),
   `core`, `route` (how a playback's bytes go, one vocabulary), `connectionWay` (a WebRTC pair's
   finer kind), `path` (a file's path only), `rung` (a place on the quality ladder), `loudness`,
   `logLevel`, `session` (qualified always: `togetherSession`, `signInSession`), `invitation`,
   `link`, `durationMs` (measured) against `runtimeMs` (catalogued). A new word that two sides
   share is added to the glossary in the commit that adds it.

3. **A quantity carries its unit in its name, from one closed list,** unless its type carries it
   (`time.Duration`, `time.Time` inside Go). The list:

   | Suffix | Means | Not |
   | --- | --- | --- |
   | `Ms` / `_ms` | milliseconds: a duration or a place in the film | `Millis`, `Milliseconds` |
   | `Seconds` / `_seconds` | seconds, where milliseconds would mislead a person typing it | `S`, `Secs` |
   | `MonoMs` / `_mono_ms` | a client's monotonic clock (D165) | |
   | `Kbps` / `_kbps` | kilobits per second, 1000 bits | `Bps`, `Mbps`, `Kbit` |
   | `Bytes`, `BytesPerSecond` | bytes; a disk's throughput | `Gib`, `size` |
   | `Share` / `Percent` | a fraction 0–1 / a number 0–100 | a bare `confidence`, `progress` |
   | `Count` / `Limit` | a count / a most allowed | |
   | `Db`, `Lufs`, `Pixels` | as written | |

   - **An instant.** *Choice for the owner*, the one item 6 raised. (a) `…At` / `_at` means epoch
     milliseconds on the server's clock (UTC by construction) on every side, said once in the
     standard; `…AtMs` is retired; nothing else is called `At`. Cost: renames S7, N2, H5's `atMs`
     and H7's `frameAtMs`, about 15 names. (b) `…AtMs` / `_at_ms` on every side, as the owner's
     "always put units in the names when it would be unclear otherwise" reads. Cost: every `…_at`
     column (about 60) and every `…At` key (82 in the API alone), and the store's golden. The
     audit's lean is (a), because the unit is then never unclear by rule and a rename of 150
     names buys a suffix; (b) is the owner's words read literally.
   - **Never an instant as a string on the wire** (H6), and never a position called `At` (H7).
   - **One unit per family of settings** (S12), and a cadence is `…Ms` unless a person types it.
   - **Inside a program a side may hold another unit** (the player's seconds), converted at one
     place, named for the unit it holds.

4. **A boolean is a predicate, from one list on every side:** `is`, `has`, `can`, `should`,
   `was`, `did`, `will`, `needs`, `allows`, `shows`, `may` (typescript.md's list, plus `may` for
   SQL's `may_rebroadcast`). This holds for JSON keys, query parameters, preference axes, setting
   keys and storage keys too (H15, S10, K4). A boolean in storage is `"1"` or absent.

5. **An enumeration has one vocabulary,** a Go type with constants that the TypeScript union is
   generated from, never written twice (H1). Its values are camelCase words. A word another
   program defines (an FFmpeg encoder, a codec's profile) is kept as that program spells it and
   said to be its (H17). A word that means "the rest" is `unknown…` or `other`, chosen once.

6. **A browser storage key** is `orpheum.<area>.<stem>`, the area one word from a short list
   (`session`, `together`, `sound`, `debug`, `dataCap`, `loader`, `cast`, …), the stem the
   server's name where the key holds a copy of a server value (A1, A2), and its constant is
   `<stem>Key` (K1). Dots only (K3). Its comment says *this browser* where the scope matters.

7. **A log key** is the JSON stem of the thing it holds: ids `<thing>Id` (go.md §10), durations
   `…Ms`, one key per concept (`tookMs`, `waitedMs`, K7), and never one key for two things on
   one line (K6). A reason the code chose is `reason`, an error `err`; the other free-text keys
   fold into them where they mean the same (K10).

8. **Translation keys follow the field they label** (A3): `system.wrongLinkSecrets` labels
   `wrongLinkSecretsLastHour`.

9. **What a gate could check** (the owner's to rule on; the gates are the owner's): a JSON tag is
   the Go field's name in camelCase (tagliatelle already checks the case, not the match); a unit
   word in a field's `doc:` tag without the unit in its name fails; a storage key's constant is
   its last segment plus `Key`; an `int64` field ending `At` on the wire is the one form, and a
   `time.Time` with a `json` tag fails; the glossary's retired senses go in
   [retired-names.md](../../retired-names.md) once renamed.
