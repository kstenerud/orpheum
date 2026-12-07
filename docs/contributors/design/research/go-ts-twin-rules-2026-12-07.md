> **ABOUTME:** Every rule written both in Go and in TypeScript (or twice on one side): where each
> copy is, whether they agree, what a person would see where they do not, what holds them
> together today, and the order in which to make them one source. Research inventory row R8.

# Go and TypeScript Twin Rules

- **Status:** PROPOSED — 2026-12-07. Read from the code on that day; nothing is built, and no
  step starts before the owner's go. **Built 2026-12-07, on the owner's word:** text bounds count
  characters on both sides, through `internal/platform/chars` and the sdk's `characters.ts`, with
  shared vectors and bounds files, and the WebSocket message cap is 256 KiB (D371, amended); the
  server's start steps over at most 120 s of chunks given up, the cap read from one file with the
  player (D500, amended).
- **Inventory:** [research-inventory-2026-12-07.md](research-inventory-2026-12-07.md) R8.
  **R7 is not covered here:** all five of its parts are about where a start begins, which another
  agent is working on.

## 1. Recommendation

Three twins disagree today, and each is fixed by one small change with a shared vector file
(the pattern the commit "test: rules twinned between Go and TypeScript read one set of vectors"
set up). Do those first, then give the schema's bounds one source, the OpenAPI document:

1. **Two byte bounds the web counts in UTF-16 units** (§3.4, §3.5): the core checks the together
   diagnosis text and the cast's track titles and labels with Go's `len()`, which counts bytes,
   and the web cuts or passes them by UTF-16 units. Count runes in Go, as the API's schema
   already does, and add the non-ASCII case to a shared vector file. **S.**
2. **The skip-unmade cap** (§3.3): the player gives up after skipping 120 s of chunks not made;
   the server's start skips any length. Give the server's start the same cap, from one constant
   both read through a vector file. **S.**
3. **The schema's length and range bounds** (§3.6, §3.7): about 25 TypeScript constants copy a
   `maxLength`, `maxItems` or `maximum` of the API. Read them from `api/openapi.json` in the web's
   tests (as `google-cast.test.tsx:514` already reads the document), so a change of one side fails
   a test. **M**, mechanical.
4. **The Watch Together note words** (§3.8): hand-copied word lists per note kind. One vector
   file of each kind's words, read by a Go test and a vitest. **S.**

Generating TypeScript constants through `make generate` was considered and is not recommended
first: the generated `api.ts` carries no bounds today, and a second generator is a gate change
(the owner's); a test reading the document gives the same guarantee with no new tooling.

## 2. What holds twins together today

| Mechanism | Twins it holds |
| --- | --- |
| Generated from the OpenAPI document (`make generate-api`: `go run ./cmd/orpheum openapi`, then `openapi-typescript` into `web/packages/sdk/src/gen/api.ts`) | Every body's shape and every problem code (a generated enum). Not bounds: `api.ts` has no `maxLength`, `maxItems` or `maximum`. |
| Shared vector files read by both a Go test and a vitest | Credits rule (`internal/core/library/testdata/credits-rule.json`), busy note (`internal/core/playback/testdata/busy-note.json`), link-note cut (`internal/core/api/testdata/link-note-cut.json`), key encoding and rekey chain (`discovery/proof/testdata/`), compat golden (`discovery/compat/testdata/golden/compat-v1.json`), RTC end (`internal/core/rtcapi/testdata/end.json`), realm and device-code vectors. |
| A Go test reading a TypeScript constant by regex | `TestTogether_TheCoreAndTheClientSpeakVersion3` (`togetherProtocolVersion`), `TestTogether_TheSilenceLimitIsThreeOfTheClientsPings` (`pingEveryMs`), `TestWebClient_KeepsToTheCoresBounds` in `internal/core/rtcapi/client_limits_internal_test.go` (`maxMessageBytes`, `clientConnections`, `requestsPerConnection`, `grantEvery`), `TestGrantEvery_IsTheBrowsersReaders`, `TestStrangerRoutes_AreTheClientsRoutes` (router.ts), the settings catalogue tests (en-settings.ts keys), `TestLinkNotes_ThePlayerStillWritesTheWordsAnExcusedChunkIsKnownBy` (abr-busy.ts words). |
| A comment naming the other copy | Everything else in §3. |

## 3. The twins

Each entry gives the two sites, whether they agree, what a person would see if not, and what
holds them. Line numbers are of 2026-12-07.

### 3.1 The link note's cut — agree except past the Basic Multilingual Plane

- **Player:** `web/packages/player/src/link-estimate.ts:581-582` (`linkNotesKept = 20`,
  `linkNoteMost = 200`); each note is cut with `note.slice(0, linkNoteMost)` at :595, in UTF-16
  units.
- **Server:** `internal/core/api/report.go:670` `linkNoteMostRunes = 200`; `linkNotesKept`
  (:672-682) cuts by runes; the schema says `linkNotes maxItems=20` (report.go:69).
- **Disagreement:** a note with a character outside the Basic Multilingual Plane is cut shorter by
  the player than by the server, and the player's cut can split a surrogate pair.
- **Seen by a person:** nothing. The notes are written by the player's own code, from numbers and
  fixed words; no such character reaches them.
- **Held by:** `link-note-cut.json`, read by both sides; the astral case is not among its vectors.
- **Proposal:** cut by code points in the player (`Array.from(note).slice(0, 200).join("")`) and
  add an astral vector. XS; optional, since nothing can reach it today.

### 3.2 `highestSteadiness` — agree; three copies

- **Go:** `internal/core/playback/speeds.go:31-33` (`highestSteadiness = 3`); `rememberSteadiness`
  (:96-108) drops a negative level and clamps with `min`.
- **TypeScript:** `web/packages/player/src/steadiness.ts:12` (`3`); :49 clamps and rounds the start
  level.
- **Third copy:** the report schema, `minimum:"0" maximum:"3"` (report.go:43 and :392). It refuses
  an out-of-range level before the Go clamp runs, so the clamp cannot be reached from the API.
- **Seen by a person:** nothing today.
- **Held by:** comments only.
- **Proposal:** covered by step 3 (read the schema's `maximum` in `steadiness.test.ts`), and a Go
  test that `highestSteadiness` equals the schema's maximum. XS.

### 3.3 The skip-unmade rule — disagree

- **Player:** `web/packages/player/src/skip-unmade.ts:66` `skipsAtMostMs = 120_000`. A stretch of
  chunks the server refuses (422, given up) longer than 120 s, or reaching the film's end, ends the
  playback with `cannotMake`.
- **Server:** `internal/core/chunks/failures.go:61-78` `notGivenUpFrom` has no cap. A start uses it
  (`internal/core/chunks/stall.go:180-200` `startAt`): `FromMs` becomes the first chunk not given
  up, however far on. A chunk is given up after `runFailuresToGiveUp = 2` failed runs.
- **Seen by a person:** when more than 120 s of chunks at a start are given up, the person is told
  the film cannot be played, while the server has started making chunks from past the stretch: the
  work is wasted, and the two sides have answered the same question differently. A stretch under
  120 s behaves the same on both. How often a given-up stretch over 120 s happens on real files was
  not measured.
- **Held by:** comments only.
- **Proposal:** one constant, `skipUnmadeMostMs = 120000`, in a vector file
  (`internal/core/chunks/testdata/skip-unmade.json`) with cases (a stretch of 100 s, of 130 s, one
  reaching the end); `startAt` refuses past it with the same outcome the player reports, and both
  test suites read the file. S. **The owner chooses the rule** (§5 Q1).

### 3.4 The together diagnosis text — disagree (bytes against UTF-16 units)

- **Go:** `internal/core/together/messages.go:421-422` `diagnosisTextMost = 300`;
  `note_known.go:208-211` `isKnownDiagnosis` checks each text with `len()`, which counts **bytes**
  (also used at note_known.go:32, :61, :90, :149, :237).
- **TypeScript:** `web/apps/web/src/together-diagnosis.ts:27` `noteTextMost = 300`; `noteSized`
  cuts with `slice`, in **UTF-16 units**. The same pattern holds for `qualitySwitchedTextMost = 300`
  in `web/packages/sdk/src/together-player-events.ts:106`.
- **Seen by a person:** a diagnosis whose last error or mapping holds non-ASCII text (a browser's
  error message in another language, a file name) can be 300 units and up to 900 bytes. The core
  then refuses the note (`internal/core/together/player_log.go:81-84` `logNote` answers
  `MessageRejected` with `codeInvalid`) and the diagnosis line is lost from the log. Only an admin
  reading the logs would notice, by its absence.
- **Held by:** comments only.
- **Proposal:** count runes in Go (`utf8.RuneCountInString`, as Huma's `maxLength` does,
  validate.go:573 of v2.39.1); cut by code points in TypeScript; a shared vector file
  (`internal/core/together/testdata/text-bounds.json`) with an ASCII, a CJK and an astral case. S.

### 3.5 The cast's sound and picture choices — disagree (bytes against an uncut title)

- **Go:** `internal/core/together/playback.go:125-127` (`soundTracksMost = 64`,
  `soundLanguageMost = 35`, `soundTrackTitleMost = 200`), checked with `len()` at :141-159;
  `picture.go:35-37` (`pictureSubtitlesMost = 64`, `subtitleKeyMost = 40`,
  `subtitleLabelMost = 200`), checked with `len()` at :44-58. `Playback.isKnown`
  (playback.go:253-257) requires both, and `hub.go:302` and :310 drop a playback that fails it
  silently (the participant's `playback` is not updated).
- **TypeScript:** `web/apps/cast-receiver/src/sound-panel.ts:33-40` `soundTrackOf` passes the
  API's `containerTitle` uncut; the API's audio track body puts no `maxLength` on it. The picture
  panel builds its labels with `subtitleTrackLabel` (`picture-panel.ts:116`), also uncut.
- **Seen by a person:** a film with a sound track title over 200 bytes (about 67 CJK characters,
  or 200 ASCII) makes the receiver's whole playback state be dropped, so the cast remote probably
  shows no sound or subtitle choices for it. The remote's behaviour is inferred from
  `playback-sound.ts:5`; **not walked on a device.** More than 64 tracks has the same effect.
- **Held by:** comments only.
- **Proposal:** the receiver cuts each title and label by code points to the bound and keeps the
  first 64 tracks; Go counts runes; the bounds move into the vector file of §3.4. S. Whether a cut
  title is acceptable on the remote is §5 Q2.

### 3.6 The schema's length bounds and the web's constants — agree, held by nothing

Every pair below agrees today; none is held by a test.

| TypeScript constant | Value | Go schema bound |
| --- | --- | --- |
| `problem.ts:261` `textMost` | 500 | 500 |
| `problem.ts:374` `pageMost` | 200 | 200 |
| `problem.ts` `strangerMessageMost` | 120 | `stranger_problems.go:31`, 120 |
| `trace.ts` `traceEntriesMost` / `strangerTraceMost` | 20 / 10 | 20 / 10 |
| `report.ts` `bufferedTextMost` | 400 | 400 |
| `report.ts` `pathNameMost` / `pathMovesMost` | 200 / 20 | report context `to`, 200 / 20 |
| `diagnosis.ts` `mappingTextMost` / `stepsTextMost` | 300 / 400 | 300 / 400 |
| `linkSamplesTextMost` | 300 | 300 |
| `videoCodecMost` | 100 | 100 |
| `pictureFreezesSentAtMost` | 5 | 5 |
| `problem-report.tsx` `wordsLimit` | 2000 | 2000 |
| rtc-pairs `pairsReportedMost` / `endMost` / `stateMost` | 16 / 200 / 20 | 16 / 200 / 20 |
| relayed-offer `relayedCandidatesMost` | 10 | rtcapi `MaxRelayedCandidates`, 10 |

- **Within TypeScript:** `loader-at-client-origin.tsx:441-442` (`problemMost = 500`,
  `pageMost = 200`) copies `problem.ts`, because the loader cannot import the sdk.
- **Not checked field by field:** the input `maxLength` attributes in `people-dialogs.tsx` (:113,
  :144, :177) and `together-people.tsx:160` against the API's name (100) and admin note (200)
  bounds.
- **Direction of safety:** Huma counts `maxLength` in runes, and a UTF-16 cut never has more code
  points than units, so a web cut by `slice` never exceeds a rune bound. Only Go code that checks
  with `len()` (§3.4, §3.5) is at risk.
- **Seen by a person on drift:** a report or problem refused with 422, so the report is lost.
- **Proposal:** step 3. One vitest per package reads `api/openapi.json` and asserts each constant
  against its schema path (a table of `[constant, JSON pointer]`). M, about 25 rows.

### 3.7 Sound and subtitle offsets — agree, held by nothing

- **Sound offset ±2000 ms:** ten Go schema literals (in `problem_reports.go:56`, `devices.go:79`,
  `playback.go:131`, `report.go:300-301`, `preferences.go:107`, :455-457, :467) plus
  `together/playback.go:133` `soundOffsetMostMs`; TypeScript `heard-volume.ts:124`
  `longestSoundOffsetMs`, `audio-shift.ts:29`, `sound-latency.ts:19`.
- **Subtitle offset ±600000 ms:** Go `preferences.go:98` (schema) and `together/picture.go:40`;
  TypeScript `subtitles.tsx:432`.
- **Seen by a person on drift:** a saved offset refused, or a cast remote's playback dropped as in
  §3.5.
- **Proposal:** one Go constant per bound, and a Go test that every schema tag naming the bound
  equals it (tags take literals); the web's three copies are checked by step 3. S.

### 3.8 The Watch Together protocol — kinds agree; words copied by hand

- **Kinds:** 29 note kinds. The Go `NoteKind` constants (`internal/core/together/messages.go:192`
  on) and the TypeScript kind union (`web/packages/sdk/src/together-notes.ts:176-329`) agree,
  checked on 2026-12-07 by a diff of the sorted lists.
- **Words:** each kind's "why" words are copied by hand: Go in `note_known.go` (`isNoteWord`,
  `isCatchUpAimedBy`, lists at :37, :40, :48, :58, :72-74, :88, :94, :106, :118, :136, :142, :161,
  :163, :241) against the TypeScript unions. The pairs sampled agree (reconnected, voiceTalk,
  loadHeld, shownAgain "alive", diagnosis, leaderCommand); **not every pair was compared.**
- **Seen by a person on drift:** a note with a new word is refused by the core (`codeInvalid`), so
  whatever it carried (a leader's command, a guest's state) does not reach the others.
- **Held by:** only the version-equality test; nothing checks a message's shape.
- **Proposal:** step 4. A vector file `internal/core/together/testdata/note-words.json` mapping
  each kind to its words; a Go test that `isNoteWord` accepts exactly those, a vitest that the
  TypeScript unions are exactly those (a runtime list the union is derived from). S.

### 3.9 Twins checked and in agreement, held by a comment

`episodesPerPage` (`series.tsx:52`) and `shownSeasonPageSize` (`item.go:208`), 100;
`checkDriftEveryMs` 1000 (`together-follow-options.ts:17`, cited by `leader.go:91`);
`silentAtMostMs` 40000 (`rtc-request.ts:210`, cited by `rtcapi.go:48`); the viewer header
`Orpheum-Viewer` (`media_cookie.go:103`, `media-credentials.ts:23`); the negotiation label
`hello` (`rtcapi.go:71`, `rtc-connect.ts:329`); poster tile sizes 240 and 480
(`nodeproto/artwork.go:48-49`, `poster.tsx:215-218`). Each is one regex test in the style of
§2's third row if the owner wants them held (XS each); none is urgent.

The seven aliases D425 §3 keeps are another inventory row and are not covered here.

## 4. Order and sizes

| Step | What | Size | Behaviour change |
| --- | --- | --- | --- |
| 1 | §3.4 and §3.5: runes in Go, code-point cuts in the web, one vector file | S | A diagnosis with non-ASCII text is logged; a cast with a long track title shows its choices |
| 2 | §3.3: one skip cap, read by both from a vector file | S | A start past a long given-up stretch is refused as the player would end it (or both skip further, by §5 Q1) |
| 3 | §3.2, §3.6, §3.7: the web's bound constants tested against `api/openapi.json` | M | None |
| 4 | §3.8: the note words in a vector file | S | None |
| 5 | §3.1 and §3.9: the astral link-note vector and the comment-held constants | XS | None |

Each step is its own commit with a test that fails when its fix is reverted (D190). Steps 3 to 5
change no behaviour.

## 5. Questions for the owner

1. **The skip cap (§3.3).** Should the server's start refuse past 120 s of given-up chunks, as the
   player does, or should the player skip as far as the server does? Recommended: the server keeps
   to 120 s, because a film that has lost more than two minutes at its start is better reported than
   played.
2. **A long track title on the cast remote (§3.5).** Cut it to 200 characters on the receiver
   (recommended), or raise the core's bound?
3. **Bounds from the document (step 3).** A test reading `api/openapi.json`, as recommended, or
   generated TypeScript constants through `make generate` (a gate change, yours to make)?
4. **The comment-held constants (§3.9).** Hold them with regex tests, or leave them as they are?
