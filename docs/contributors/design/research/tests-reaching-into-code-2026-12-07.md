> **ABOUTME:** An inventory of the tests that read source files (2026-12-07), sorted by whether they
> break D642, what was converted, what is owed on the TypeScript side, and a proposed gate.

# Tests that reach into the code (2026-12-07)

- **Status:** Inventory done; the Go class (c) tests are converted, the scan assignees' second
  take (A117) is removed, the TypeScript halves are written and the setting keys have their shared
  files. The gate is built (`make check-tests-read-code`, its list `scripts/tests_read_code.allow`):
  the (b) files are listed, and the (d) files with `logo.test.tsx` are listed until the owner rules.

What was asked: every test that reads a source file, Go outside `internal/archtest/` and web alike,
sorted under [D642](../../decisions/working-notes.md#d642--a-test-does-not-reach-into-the-code-it-states-what-it-expects):
a test states what it expects, as its own literal, or reads a shared vectors file that both sides
of a twinned rule read. A test that reads a file it or the code under test wrote (a temporary
directory, `/proc`, `/sys`, a HAR, a chunk made) reads no source and is not listed.

The classes:

- **(a)** reads a shared vectors or data file: fine.
- **(b)** a shape or architecture claim about the code as a whole, or about a shipped artefact that
  is itself the subject: stays, and goes on the gate's exempt list.
- **(c)** reads a value or text out of source to compare with its own side: breaks D642, to convert.
- **(d)** unclear, with why.

## Counts

| | Go | Web |
| --- | ---: | ---: |
| (a) vectors or data | 15 | 21 |
| (b) shape, architecture, shipped artefact | 30 | 19 |
| (c) a value read out of source | 9 tests in 8 files, all converted | 2 |
| (d) unclear | 3 files | 6 |

## Go

### (c): converted

Each now reads a shared vectors file under the Go package's `testdata/`, which the TypeScript test
is to read too, and states the expected value as its own literal besides.

| Test | Read | Claimed | Now |
| --- | --- | --- | --- |
| `internal/core/playback/link_notes_words_test.go` `TestLinkNotes_ThePlayerStillWritesTheWordsAnExcusedChunkIsKnownBy` | the template strings in `web/packages/player/src/abr-busy.ts` | the player writes the words the core knows an excused chunk by | each note of `testdata/busy-note.json` carries the words, stated as literals. Nothing owed: `abr-busy.test.ts` already holds `busyText` to the file |
| `internal/core/api/stranger_problems_internal_test.go` `TestStrangerRoutes_AreTheClientsRoutes` | the `pattern:` regexes of `web/apps/web/src/router.ts` | each client route is a page a stranger's report may name | new `discovery/strangerreport/testdata/client-routes.json` (`patterns`, `paths`) |
| `internal/core/settings/start_test.go` `TestRegistry_TheWebPlayersMarginBeforeTheServerSaysIsTheReadyAheadSettingsStart` | `readyAheadOfNextChunkPercent` in `web/packages/sdk/src/ready-ahead.ts` | the SDK's margin is the setting's start | new `internal/core/settings/testdata/client-starts.json`, and 150 as a literal |
| `internal/core/settings/settings_test.go` `TestRegistry_TheWebClientsWaitsBeforeItReadsThemAreTheScreenRefreshSettingsStarts` | `backgroundChangeWaits` in `web/apps/web/src/polling.ts` | the client's waits are the screen-refresh settings' starts | the same file, and 2 s, 30 s, 5 s as literals |
| `internal/core/settings/settings_test.go` `TestRegistry_TheWebPlayersShareBeforeAnOfferSaysIsTheLinkShareSettingsStart` | `linkShareForQuality` in `web/packages/player/src/abr-choice.ts` | the player's share is the setting's start | the same file, and 70 % as a literal |
| `internal/core/rtcapi/client_limits_internal_test.go` `TestWebClient_KeepsToTheCoresBounds` | five constants of `web/packages/sdk/src/rtc-request.ts`, `rtc-transport-link.ts`, `rtc-connect.ts` | the client's transport keeps to the core's bounds | new `internal/core/rtcapi/testdata/client-limits.json`, and 64 KiB, 2 and 300 ms as literals |
| `internal/core/rtcapi/rtcapitest/grant_internal_test.go` `TestGrantEvery_IsTheBrowsersReaders` | `grantEvery` in `rtc-request.ts` | the test client grants as the browser does | `../testdata/client-limits.json`, and 16 as a literal |
| `internal/core/api/together_test.go` `TestTogether_TheSilenceLimitIsThreeOfTheClientsPings` | `pingEveryMs` in `web/packages/sdk/src/together-connection.ts` | the silence limit is three of the client's pings | new `internal/core/api/testdata/together-client.json`, and 15 s as a literal |
| `internal/core/api/together_version_test.go` `TestTogether_TheCoreAndTheClientSpeakVersion3` | `togetherProtocolVersion` in `web/packages/sdk/src/together.ts` | both speak version 3 | the same file (its literal 3 was there already) |

### Owed on the TypeScript side

Until these are written the client's half of each twin is not held; a change on the web side alone
passes. Each test reads its file as the existing vectors tests do
(`vi.importActual("node:fs").readFileSync(new URL("../../../../internal/…/testdata/x.json", import.meta.url))`):

1. `web/apps/web/src/router.ts`: its routes' patterns (`pattern.source`, `\/` read as `/`) are
   exactly `client-routes.json`'s `patterns`, and each of its `paths` is routed.
2. `ready-ahead.ts`'s `readyAheadOfNextChunkPercent`, `polling.ts`'s `backgroundChangeWaits` and
   `abr-choice.ts`'s `linkShareForQuality` equal `client-starts.json`'s fields of those names.
3. `rtc-request.ts`'s `maxMessageBytes` and `grantEvery`, `rtc-transport-link.ts`'s
   `clientConnections` and `requestsPerConnection`, and `rtc-connect.ts`'s `gatherAfterReflexiveMs`
   equal `client-limits.json`'s.
4. `together-connection.ts`'s `pingEveryMs` and `together.ts`'s `togetherProtocolVersion` equal
   `together-client.json`'s.

Each is the exported constant compared with the file, the test importing its own module: no source
read.

### (a): vectors and data

`internal/core/playback/link_notes_vectors_test.go` (`busy-note.json`),
`internal/core/chunks/skip_unmade_test.go` (`skip-unmade.json`),
`internal/core/api/link_note_vectors_internal_test.go` (`link-note-cut.json`),
`internal/core/api/together_message_size_internal_test.go` and
`internal/core/together/text_bounds_internal_test.go` (`text-bounds.json`),
`internal/core/together/offset_bounds_internal_test.go` (`offset-bounds.json`),
`internal/core/library/credits_vectors_test.go` (`credits-rule.json`),
`internal/platform/chars/chars_test.go` (`characters.json`),
`internal/core/ownrelay/service_test.go` and `discovery/proof/key_test.go` (`key-encoding.json`),
`discovery/proof/rekey_vectors_test.go` (`rekey-chain.json`), `discovery/compat/compat_test.go`
(its golden), `internal/core/rtcapi/rtcapi_test.go` (`end.json`), `internal/node/probe/probe_test.go`
(its `testdata`), `internal/store/backup_test.go` (`testdata/every_table.sql`, a fixture).

### (b): shape, architecture, shipped artefact

These read source to say something of the code as a whole (every handler, every error code, every
query), or read a shipped artefact that is itself the thing tested (a compose file, a migration's
checksum). They stay.

- `internal/core/api/errors_test.go`: parses `errors.go` for the declared codes, each documented.
- `internal/core/api/access_test.go`: `TestArch_` every handler declares its access.
- `internal/core/api/reach_test.go`: globs the package's `*.go` for what a handler reaches.
- `internal/core/together/unlock_test.go`: `TestArch_` the hub's mutex is never held across a send.
- `internal/nodeproto/answers_test.go`, `version_test.go`, `limits_test.go`: the wire's shape, every
  command answered, the version bumped with the shape.
- `internal/core/problemreport/shape_keys_test.go`: walks the module for the keys a report may carry.
- `internal/core/discovery/suggested_test.go`: the only shipped source naming the owner's domains.
- `discovery/proof/arch_test.go`: the proof package's imports.
- `internal/store/discard_test.go`, `jobholder_test.go`, `plans_test.go`, `upserts_test.go`,
  `sqlcgen_test.go`: claims over every query in `queries/*.sql`.
- `internal/store/steps_test.go` (`CHECKPOINT`, the migration window), `migrate_test.go` (goldens,
  `SHA256SUMS`): the migrations as shipped.
- `internal/store/storesources/analyze_test.go`, `callers_test.go`: the store's callers.
- `internal/deployment/omv_test.go`, `windows_test.go`, `catalogue_test.go`, `household_test.go`,
  `compose_test.go`, `deployment_test.go`: the deployment files as shipped.
- `cmd/orpheum/config_test.go`, `dev_seed_test.go`, `released_compose_test.go`,
  `released_discovery_compose_test.go`, `deployment_test.go`: the shipped config, seed and compose
  files.

### (d): unclear

- `internal/core/settings/catalogue_test.go` (two tests) and `internal/core/secrets/catalogue_test.go`
  read `web/apps/web/src/locales/en-settings.ts` and `en-setting-labels.ts` for each key's words.
  A completeness claim, which is (b)'s kind, but made by a Go test reading TypeScript. The D642 way
  is a vectors file of the keys the Go side writes and the client's test reads; the API document
  (`api/openapi.json`) would carry them if it declared the keys, and today declares only the
  client-settings schema. Left; the owner's call. Decided (the owner, 2026-12-22: "agreed"): a keys file both sides' tests read, built with D783's S9 rename of the setting keys. `web/apps/web/src/locales/setting-words.test.ts`
  is the same claim from the other side (below).
- `internal/store/admin_away_test.go` reads `migrations/0105_admin_away_allowed.sql` and runs it:
  it executes the unit under test by its file, so the read is the call, not a look. It could drive
  the migrator to that step instead. Left.

## Web

### (c)

- `web/apps/web/src/locales/setting-words.test.ts`: `import.meta.glob` of
  `internal/core/settings/*.go` as raw text, for the Go `Key = "x"` names. A value read out of Go
  source. With the catalogue tests above it wants one vectors file of the setting keys, written by
  neither side's source.
- `web/apps/web/src/logo.test.tsx`: the SVG's `viewBox` through `?raw`, compared with the size
  rendered. The asset is the product, so arguably (b); listed here as it reads a number out of a
  file to compare.

### (a)

The vectors readers: `web/packages/player/src/abr-busy.test.ts`, `link-estimate.test.ts`,
`skip-unmade-cap.test.ts`, `sound-offset-bound.test.ts`; `web/packages/sdk/src/characters.test.ts`,
`compat.test.ts`, `key-encoding.test.ts`, `playback-bounds.test.ts`, `rekey-chain.test.ts`,
`rtc-transport.test.ts`, `up-next-lead.test.ts`; `web/apps/web/src/discovery-gate-rekey.test.tsx`,
`loader-kept-follow.test.ts`, `together-diagnosis.test.tsx`, `subtitle-offset-bound.test.ts`. The
generated API document's readers: `web/apps/cast-receiver/src/guest.test.ts`,
`web/apps/web/src/google-cast.test.tsx`, `guest-receiving.test.tsx`,
`together-guest-airplay.test.tsx`, `together-guest-tracks.test.tsx`, and the `openapi.json` part of
`locales/catalogue.test.ts`.

### (b)

`web/apps/cast-receiver/src/main.test.ts` (the order of `main.ts`'s imports), and in
`web/apps/web/src/`: `home-imports.test.ts`, `dangerous-actions.test.ts`, `idempotent.test.ts`,
`glob-cache.test.ts`, `client-keys.test.ts`, `icon.test.tsx`, `ui-gallery.test.tsx`, the catalogue
part of `locales/catalogue.test.ts`, `npm-config.test.ts` (`.npmrc`), and the tests reading through
`test-sources.ts`: `input-mode`'s one-source part, `colour-tokens`, `form-rules`, `layer-tokens`,
`player-widgets`, `status-note-sources`, `focus-ring-contrast`. Also `web/e2e/shell.spec.ts` (the
client's sheets) and `web/vitest.config.ts`.

### (d)

- `stylesheet-choices` and `control-contrast` read CSS declarations and the colours in
  `tokens.css`. CSS has no API but a browser's, so the declaration is the only thing to read;
  a contrast is a claim on the tokens as shipped, (b)'s kind.
- `page-viewport.test.ts`, `agent-help-page.test.tsx` and `too-old.test.ts` read `index.html`, the
  page shipped; `too-old` also runs `public/too-old.js?raw`, executing the unit by its file.
- `agent-help.test.ts` reads `docs/users/agent-setup.md`, the build's input.

## Production code kept for tests: candidates

Not changed; each a candidate for the owner under D642's "nothing exported, kept or given a
parameter for a test's sake".

- `internal/core/api/server.go`: `togetherSilence` is an atomic only so a test can shorten the
  silence limit (`export_test.go`'s `TogetherSilence`). Accepted (the owner, 2026-12-22: "agreed"): it bounds a live socket's reads, which the fake clock cannot drive; code-debt.md says so.
- `export_test.go` files exporting internals to external tests: `internal/core/api` (14),
  `internal/core/rtcapi` (11), `internal/core/identify` (7), `internal/node/byteserver` (5),
  `internal/store`, `discovery/trust`, `internal/node/execx` (1 each). Test-only files, but each
  export is a look at unexported state.
- `internal/node/fdproxy/channel.go`: `beforeDataWrite`, "set only by a test".
- `internal/store/open.go`: `onKeep`, which only the store's tests set.
- `internal/core/identify/match.go`: `searchRulesVersion` "which a test raises".
- `internal/platform/outbound/dial.go`: `lookupFunc`, `dialFunc` "which a test replaces".
- `cmd/orpheum/node.go`: `mechanismStates`, `readStallWindow`, `gpus`; `cmd/orpheum/main.go` and
  `setup_link.go`: the seams "a test replaces". These stand in for the machine, which a test may
  not touch (AGENTS.md rule 16), so most are likely the right shape.
- `internal/node/confine/landlock_linux.go` `gpuDevicesUnder`, `internal/node/hardware/gpu.go`
  `gpusUnder`: a directory parameter "so a test can build it"; the same reason.
- The scan assignees' take, which only the tests' direct answers reached: removed (A117, below).

## The scan assignees (A117)

The scan's and the examining's assignees took the node's records by the job's scan and batch after
the recorders (`Scans.RecordListing`, `RecordExamined`) had kept them by the scan the work names.
Checked before removing: `nodes.Exchanges.Deliver` runs the kind's recorder before the job's
assignee for every result with no refusal and no crash, and the recorders are registered for both
kinds (`internal/core/assembly/nodes.go`). A recorder's error returns before the assignee runs. A
recorder that declines (a scan gone, another node's, started at another time) left the assignee to
take the records anyway by its job's own scan, against the recorder: that is the one path the take
changed anything, wrongly. A result naming scan 0 comes only from a node below protocol 90, which
hello refuses. The assignee now judges only how the work ended; the tests deliver as `Deliver`
does, and `TestScans_AListingItsRecorderDeclinesIsNotTakenByItsJob` fails with the take put back.

## A gate (proposed here; built as `scripts/check_tests_read_code.py`)

A check over test files, refusing:

- **Go** (`*_test.go` outside `internal/archtest/`): `os.ReadFile`, `os.Open`, `os.ReadDir`,
  `filepath.Glob`, `filepath.WalkDir`, `fs.WalkDir`, `go/parser` and `go/ast` calls whose path is a
  string literal (or a `filepath.Join` of literals) naming a source file (`.go`, `.ts`, `.tsx`,
  `.css`, `.html`, `.sql`, `.yml`, `.yaml`) or reaching `web/`, unless it names `testdata/`.
- **Web** (`*.test.ts(x)`, `*.spec.ts`): `?raw` imports, `import.meta.glob(…, { query: "?raw" })`,
  and `readFileSync`/`readdirSync` of a path naming `.ts`, `.tsx`, `.go`, `.css`, `.html`, `.svg`
  or `.sql`; `.json` under a `testdata/` and `api/openapi.json` pass.
- **Exempt**, by file, each with its reason in the list: the (b) files above (the claim is over the
  code or a shipped artefact as a whole), and the (d) files the owner rules (b). A new entry needs
  the owner's `Gate-Changed:` like any gate change.

In five lines: refuse a test's read of a source file, by call and path, in Go and TypeScript tests;
let `testdata/` and the API document through; exempt by file the shape and shipped-artefact
claims listed here, each with its reason; the TypeScript half of the four new vectors files lands
first, or the twins are held from one side only; the catalogue twins and `setting-words.test.ts`
are the owner's to rule (b) or convert.
