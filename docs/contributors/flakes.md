> **ABOUTME:** The register of flaky tests (D765): each test seen to fail and then pass with nothing
> changed, what is known of why, and the next step to take when it fails again.

# Flaky tests

A flaky test is fixed or deleted ([testing.md](standards/testing.md)). But a flake seldom repeats
on demand, so one occurrence is rarely enough to fix it. This register gathers the evidence until it
is (D765): each time a listed flake fails, the occurrence is added to its entry and its next step is
taken, until the cause is known and a lasting fix lands. The fix's commit removes the entry.

While it is listed, the gate runs a failed test whose own failure holds its **Seen as** once more,
alone, at most two a gate run, and lets the run through if it passes (D907). The retry adds the
occurrence to the entry itself: here, in the main tree's register; in CI, by the morning look
(`python3 scripts/ci_evidence.py look`, owed at a session's start), which reads the artifact each
job keeps of its retries. A retried occurrence is still evidence: take the entry's next step.

**Enforced by:** `quiet_gate.py` reads each entry's **Seen as** and, when a failed gate's output
holds one, names the entry under the failure (`known_flakes.py`;
`test_a_failure_holding_a_known_flakes_signature_names_its_entry`); `flake_retry.py` retries by the
same strings (D907's **Proven by**).

## When a test fails and then passes alone

A retry the gate made has added its occurrence already (it says `flake-retry: F<n>`); start at the
entry's **Next step**.

1. **Listed here:** add the occurrence to its entry: the date, the gate or command, what ran beside
   it (`python3 scripts/gate_lock.py --held`, the load), and the failed log's lines (`<target>.failed.log`
   under the git directory keeps them until the next failure). Then take its **Next step**, write
   what it showed, and set the step after it.
2. **Not listed:** add an entry, F and the next number, with what it failed with, a **Seen as**
   string that is in the failure and in no passing run, and a first next step.
3. **Never** re-run the gate blind in the hope it passes: the run that failed is the evidence.

## Entries

### F52 — `play-castee-choices.test.tsx`: "offers Find subtitles over a Chromecast's film before it says what it shows", nothing to click

**Seen as:** `Error: nothing to click` at `play-castee-choices.test.tsx:326`, the Audio & subtitles
button not yet drawn right after the roster was said.

**Occurrences:**
- 2027-01-01 15:22 UTC, `make check` at the end of a turn (the Stop hook), the test new in the commit
  before; it passed alone at that commit and in three runs of its file after.

**Fixed:** the test waits for the button with `settleUntil`, which fails after about 12 s if it never
comes, so the old code, which never draws it, still fails it (2027-01-01).

### F49 — `TestCore_ServesThisMachinesPortBesideItsOwn` (`cmd/orpheum`): the core not ready in 60 s under `-race`

**Seen as:** `waited 1m0s for the core to be ready`, at `this_machine_test.go:81`, in the nightly
`everything` job's `go test -race ./...` step; the goroutine dump has the core still in
`store.applyStep`.

**Occurrences:**
- every nightly `everything` run from 2026-12-26 to 2026-12-31 (the owner's CI logs, 2027-01-01).

**Cause:** the test started a core on an empty instance, so the core migrated persistent.db from
nothing: 1.1 s without the race detector, 32 s with it alone on this machine (SQLite is C translated
to Go and instrumented; 20 s of it re-parsing the schema for each step's `ALTER TABLE … RENAME`),
and past 60 s on the runner beside the rest of `./...`. Migrations 0131–0136 (from 2026-12-25)
tipped it over.

**Fixed:** the test writes `storetest.WriteMigrated`'s template into the instance before the core
starts, as the other tests do; the template is built before the wait begins, and the core's start
then takes 0.97 s under `-race` (2027-01-01).

### F48 — `play-castee-ends.test.tsx`: a `settleUntil` timed out under load

**Seen as:** `settleUntil: this never held within about 12 s: () => onPlayHere.mock.calls.length > 0`,
in "swaps back to the film here as the cast ends with its receiver gone, paused…".

**Occurrences:**
- 2026-12-31 20:19 UTC, `make check` at the end of a turn, at the VQ643 tick's commit, beside
  `make test-cross-release`'s run; the same file had passed in `make check-pr` at that commit
  minutes before, and its fixture marks the castee (`isCastee`).

**Next step:** the cause of the same wait's timeout in `play-castee-overlay.test.tsx`, the phone's
pad drawn twice as the hand-over's code came (ended by `play-castee-pad.test.tsx`), is not this
one's: this test is not upright, and `play.tsx`'s hand-over draws nothing in its place. It did not
come again in about 90 runs of this file, ten at a time, shuffled, on 12 cores (2027-01-01). If it
recurs, see what holds the swap back: `onPlayHere` waits on `useSwapsBackAtTheEnd`'s
`takeEndAnswerOf` answer (`castee-cast-end.ts`), then the test's fake timers (`performance`,
`setInterval`). Shuffled, the same file's "swaps back once, at the core's end, as its receiver
refused for its version…" fails most runs on its notice, an order dependency of its own, not this.

### F45 — the browser tier, in `web/apps/web/src/locales/en.ts`'s revert-red probe, spec unknown

**Seen as:** the probe's browser tier red after 97 s (`--max-failures=1`), its output not kept; the record (`.git/revert-red/lookups.jsonl`) holds only the run's kind, time and verdict, RED_TEST.

**Occurrences:**
- 2026-12-31, the D898–D901 batch's check-pr, on 6 jobs beside two whole-suite `vitest related` runs (research/check-pr-time-2026-12-31.md §2.1).

**Suspected cause:** a flake, not the revert: the revert put back two keys no source asks for, and the whole browser tier with the same revert, run alone in the main tree on 2026-12-31, passed (36 and 5). Its 97 s matches F44's failure at 1.1 min into the tier; not diagnosed.

**Next step:** a browser-tier red's failed specs are now named from Playwright's output and run again with nothing reverted (research/check-pr-time-2026-12-31.md, proposal 2), so the next occurrence names its spec in the probe's report: then fold this into that spec's entry.

### F44 — `web/e2e/through-discovery-realm.spec.ts:28`, "a person with no link signs in at a paid discovery's page by realm, name and password", in Chromium

**Seen as:** `waiting for getByRole('button', { name: 'Open menu' })` at `through-discovery-realm.spec.ts:59`, the page still on Sign in with "The household, username or password is wrong, or the server can't be reached right now."

**Occurrences:**
- 2026-12-31, the turn-end `make check`'s browser tier after the lead's D900 change (Report a problem's queue, which this spec does not reach), on main, no agent running: 35 passed, this one failed after 1.1 min.

**Suspected cause:** the realm sign-in's request through the discovery failed or was refused once (the page cannot tell which: one sentence covers both), perhaps the realm key not yet held by the discovery when the sign-in came; not diagnosed.

**Next step:** (re-run alone in Chromium three times on 2026-12-31: passed each, 7–12 s.) At the next occurrence, read the core's and the discovery's log lines for the sign-in in the failed run's output to tell a refusal from an unreachable path.

### F43 — `web/apps/web/src/app-rights.test.tsx`, a console log pending as its worker closes

**Seen as:** `Closing rpc while "onUserConsoleLog" was pending` in a vitest run's output.

**Occurrences:**
- 2026-12-31, the pre-commit `make spot` of the lead's rename in `report.ts`, on main, no agent
  running: every test passed, and vitest failed the run on one unhandled `EnvironmentTeardownError`
  it laid to app-rights.test.tsx.

**Suspected cause:** something the file starts (a timer, a promise, a live connection) writes to the
console after its last test, and the worker is closed with that write still on its way to the main
process. Vitest names the error `EnvironmentTeardownError` since its worker RPC rejects pending
calls with it at close; the search found no report of the cause.

**Next step:** run the file alone three times in `gate_lock.py`; at the next occurrence, find which
of its tests leaves a console write behind (the stderr lines just before the error name it) and end
it in that test's cleanup.

### F42 — `web/apps/web/src/page-walk.browser.test.tsx`, in a revert-red probe's browser run

**Seen as:** `Not taken as <file>'s red: apps/web/src/page-walk.browser.test.tsx failed with it
reverted and did not fail when run again, still reverted, on their own.` in
`make check-revert-red-browser`'s output.

**Occurrences:**
- 2026-12-30 23:17–23:21 UTC, `make check-pr`'s `check-revert-red-browser` step at the tokens
  stylesheet commit, probing `watch-together.css` reverted (a change page-walk does not draw);
  nothing else ran beside it, ffmpeg idle on staging. The probe keeps no output of the failed run,
  so which test and assertion failed is not known.

**Next step:** at the next occurrence, take the failed test and its assertion from the probe tree's
vitest run (run the file there, still reverted, three times in `gate_lock.py`) and write them here,
with a **Seen as** naming the assertion.

### F41 — `web/apps/web/src/sw.test.ts`, "takes a booting page's own file from the discovery at once, never waiting on a path it cannot say yet"

**Seen as:** `expected undefined to be 200` at `sw.test.ts:147`, the answer `settledOver` returned.

**Occurrences:**
- 2026-12-30 about 18:55 UTC, a whole `npm --prefix web test` run beside three runs of F29's file
  (F29's next step), load average about 15; 1 of 6347 tests failed. Nothing in the web had changed
  since the last passing run.
- 2026-12-30 about 19:00 UTC, the same kind of run beside `go test ./...`, in its sibling "fetches a
  client's file the discovery has not through the page that asked for it…", also through
  `settledOver`: `expected undefined to be 200`. Twice, in two tests sharing the helper.
- 2027-01-01 11:10 UTC, CI's web job on main at "fix(web): Chrome on Android TV is not taken for
  full screen by its window's size, so full screen hides its address bar", the v0.15.1 candidate;
  the same assertion at `sw.test.ts:147`, the job's only failure. D907's retry ran it alone and it
  passed, but the retry read the whole run's record too, written a moment before it began, and
  failed the job: fixed in "fix(gate): a flake's retry reads only the runs that began after it, so
  a retry that passed is not failed by the run before it". Third occurrence, the first in CI: the
  next step below is owed now.
- 2027-01-01 about 13:06 UTC, a whole `npm --prefix web test` run in the sandbox at the D913 batch,
  the sibling "fetches a client's file the discovery has not through the page that asked for it…"
  at `sw.test.ts:163`: `expected undefined to be 200`, the run's only failure of 6479. Fourth
  occurrence.

**Likely cause, not yet shown:** the worker checks the kept file's hash with `sha256Of`
(`crypto.subtle.digest`), which Node answers from its thread pool in real time. `settledOver`
(`test-service-worker.ts`) advances the fake clock in 100 ms steps with one `setImmediate` between
them, so the work gets about 16 turns of the event loop, not a span of real time: a loaded machine
can leave the digest unfinished when the steps run out.

**Next step:** confirm by making the digest slow in a run of this test alone (wrap `sha256Of` with
a real delay of a few ms); if it fails so, let `settledOver` wait between steps until the real work
it started has had its turn (a bounded real wait per step, not a count of turns), and check every
other `settledOver` caller still passes.

### F40 — `web/apps/web/src/repoint-root.test.tsx`, "saying a folder moved > opens the file picker at once at the folder's own place, with no dialog before it"

**Seen as:** `.toHaveProperty() expects to receive a valid object, but got undefined`, the picker's
path field absent when the wait's second ran out.

- 2026-12-30, `make check` in the main checkout, at the D891 batch. The file's first test, it waits
  on the picker, a chunk loaded as it opens (file-picker-code.tsx): under the full run its first load
  took longer than `vi.waitFor`'s second. It passed twice when run alone.

**Fixed** (2026-12-30): the file loads the picker's module once before its tests, so a wait holds the
picker's drawing alone; the wait and its assertion are unchanged.

### F39 — `cmd/orpheum/restore_web_test.go`, `TestServe_ARestoreAskedOverTheWebHaltsAServerNothingStartsAgain`

**Seen as:** `.snapshot.sqlite-journal is neither a backup nor a database snapshot`

- 2026-12-30, `make spot` at a commit for slice 8 of the file picker plan, in an agent's worktree,
  other worktrees' runs beside it. `awaitBackupMade` took the newest file `GET /backups` listed, and
  that was the journal of the hourly backup's snapshot, still being written: the check then refused
  it as not a backup. It passed five times when re-run alone.

**Fixed** (2026-12-30): `instancedir`'s lists leave out a backup being made, its snapshot
(`SnapshotSuffix`) and SQLite's side files beside it, so neither the picker nor `GET /backups` shows
one; `TestListBackups_LeavesOutABackupBeingMade` holds it. The test's wait needed no change.

- 2026-12-30, again, `make spot` at a commit in the main checkout: **seen as** `POST
  /backups/restore/check = 422 … want a plain file name`, for `.orpheum-backup-…-hourly.tar.gz.<random>`,
  the hourly backup's archive while the whole-file writer still wrote it under a hidden name. The fix
  above had left out the snapshot but not the archive. **Fixed again**: the lists leave out every
  hidden name (D882), and the same test holds it.

### F38 — `cmd/orpheum/stall_test.go`, `TestPlayback_AGPUNodesFilmIsCutAtTheHardwareLadderAndItsStartNamesItsPictures`

**Seen as:** the test could not remove its temporary folder (as the agent reported it; its exact
words were not kept).

- 2026-12-29, an agent's run in its worktree for slice 6 of the file picker plan, three agents'
  worktrees busy beside it. It passed when re-run; the failing run's output was not kept.

**Next step:** at the next failure, keep the output and read which file under the temporary folder
was still open or still being written, and by what (a child process or goroutine still running at
the test's end).

### F37 — `internal/core/api/me_playing_network_test.go`, `TestMyPlaying_AFilmOnAnotherNetworkIsNeitherListedNorTakenOver`

**Seen as:** the test timed out (as the agent reported it; its exact words were not kept).

- 2026-12-29, the same agent's run as F38, the machine busy. It passed when re-run; the failing
  run's output was not kept.

**Next step:** at the next failure, keep the output and read what the test was waiting on when its
deadline passed (the goroutine dump `go test` prints at a timeout).

### F36 — `web/apps/web/src/together-dialogs.browser.test.tsx`, "Watch Together's Invite someone, by every way of pressing it > stays inside the screen at each width, its choices a fingertip tall", in Firefox

**Seen as:** `AbortError: The operation was aborted.`

- 2026-12-29, `make check-browser` at a turn's end (22:46 UTC), the turn's changes backup and
  restore Go code cherry-picked from an agent, nothing of the web; beside it three agents' worktrees,
  the load average falling from about 19 to 10. Failed together with F35, in the same Firefox run;
  Chromium's run of all 81 files passed.

- 2026-12-29 22:55 UTC, the two files alone in Firefox, load near 10: this one failed again the same
  way, F35's passed.

**Cause (read, 2026-12-29):** the test awaited each of the dialog's animations' `finished`, which
rejects with an AbortError when the animation is cancelled. The loop changes the window's width and
opens the dialog at once; logged, the dialog runs `modal-dialog-rise` at 360 px and
`modal-dialog-slide-in` at 1280 px, so a width's media query that reaches the dialog after it
opened swaps one for the other and cancels the first. **Fixed** by `animationsSettled`
(`test-at-rest.ts`), which waits on every running animation settled, cancelled or not, and reads
them again until none runs; the six browser tests that awaited `finished` take it. The test then
passed 5 runs of 5 alone in Firefox.

### F35 — `web/apps/web/src/now-playing.browser.test.tsx`, "the bar of what plays elsewhere, laid out (D722 §6) > holds its buttons, its line of how far and the film's poster whole, none past its edges (D740's slice 7)", in Firefox

**Seen as:** `Error: no Watch Together socket was opened` at `test-together.ts:97`, from `castingBar`
(`now-playing.browser.test.tsx:69`)

- 2026-12-29, the same run as F36 (22:46 UTC, load near 19 falling to 10). `castingBar` accepted the
  socket before the page had opened it. F9's 2026-12-26 occurrence met the same message under a load
  near 57, in jsdom.

**Next step:** `accept` already waits for a socket (`aSocketOf`: 200 waits of 10 ms, 2 s in all), so
the page took more than 2 s to open one. Find what the page waits on before it opens it, and whether
the fake's 2 s should be the test timeout's instead.

### F34 — `web/apps/web/src/file-picker.browser.test.tsx`, `the file picker at 360 px > starts on the first row, never the path field, and Enter opens a folder, focus on its first`

**Seen as:** `expected 'Locked' to be 'Films'`

In Firefox, the arrow walk `{ArrowDown}{ArrowUp}` from the first row left focus on the second
(Locked, ringed in the failure's screenshot): the Down moved and the Up did not. The input layer
skips only a held key's repeat (`isRepeatSkipped`), and this Up was ArrowUp's first press, so no rule
of the layer explains it.

- 2026-12-29, `make check-browser` at a turn's end (20:52 UTC), the turn's changes
  `libraries-reached.ts` and `locales/en.ts`, nothing of the picker; beside it three agents' worktrees
  (Go tests, vitest), the load average 12. The one failure of 913 tests; Chromium's run of it passed.
  The file alone then passed, 76 of 76, in both browsers.
- 2026-12-29, `make check` at a turn's end (21:48 UTC), the turn's change a new library's folder rows
  (slice 3 of the picker plan); three agents' worktrees beside it, the load average about 10. Again the
  one failure, in Firefox, focus on Locked.

**Looked at (2026-12-29):** the test alone in Firefox, logging each key, command and focus move, passed
12 runs of 12 at load averages from 14 down to 8. Each logged the same walk: the picker focuses its
path field, then Cancel, then Films; Down is offered as `down start` and moves to Locked; Up is offered
as `up start` and moves to Films, all within 15 ms. With the phone sheet's rise slowed to 8 s, so the
walk ran with both rows below the window, it passed too: the rise does not lose the Up. The input
layer's repeat skip needs a `continue` hold, and each test starts its own layer, so its key holds are
fresh.

- 2026-12-31, `make check` at a turn's end (05:07 UTC), the turn's changes Go (`internal/core/nodes`)
  and type-only ports in the web, nothing of the picker; two agents' worktrees beside it, the load
  average about 9. The one failure of 1069, in Firefox, now **`expected 'Folder path' to be 'Films'`**.
  The trace: focus on Films at 67 ms; `down start at Films`, focus on Locked; `up start at Locked` at
  138 ms, and focus went to **Folder path** at 140 ms, past Films.

**What the trace shows (2026-12-31):** the Up reached the layer, a fresh press, at Locked. Up leaves the
list for the path field only from the first row: `partFor` in `file-picker-focus.ts` asks
`root.querySelector(".file-picker__row") === row`. So at that instant Locked was the first row the
picker drew: Films was not a `.file-picker__row`, or not first. The earlier failures (focus stayed on
Locked) fit the same cause, with Films missing from the list the layer moved within. The suspect is a
redraw of the list while the walk ran (a second listing, or the rows keyed afresh), not the input.

- 2027-01-01, `make check-browser` at a turn's end (run 20:27–20:30 UTC, in the background), on
  main at `docs(flakes): F16 again, a near-second voice round trip under the home profile`, nothing of
  the picker changed in the batch; beside it `make check-pr`'s tree and revert-red's probe worktrees.
  The one failure of 917, in Firefox, in a second test of the file, `leaves the list by Right to the
  main button and by Up from the first row to the path field`, seen as `expected 'Folder path' to be
  'Films'` at line 277: the Up from Locked went past Films, as on 12-31. The file alone then passed
  three runs of three in Firefox, 46 of 46 each. The owner was playing a game on nv3090, the
  sandbox's host, through this evening's runs (the owner, 2027-01-01): a load no gate job shows.

**Next step:** add the rows' names to the trace at each command, and find what redraws the list after
the first row is focused. It now shows in two of the file's tests, both walking Up to Films in Firefox.

### F33 — `scripts/tests/test_gate_lock.py`, `test_a_wrapper_asked_to_end_ends_its_whole_run_and_lets_the_lock_go`

**Seen as:** `not less than 5.0 : its command ended when asked`

The wrapper, sent SIGTERM once its command had started, ended only after 10.1 s, the whole
`GRACE_SECONDS`, so the asking did not end its command and the kill after the grace did.

- 2026-12-28, `make check-turn` at the end of a turn (16:14 UTC), the turn's change a browser test and
  flakes.md, nothing under `scripts/`; beside it the revert-red background probe's worktree (`tsc -b`,
  vitest), the load average 23. The one failure of 86 modules. The module alone then passed three
  runs of three.

**Next step:** at its next failure, find whether the SIGTERM reached the wrapper before it had made
its command's group (the `started` file is touched by the command, so the handler should be in place)
or whether the group's end waited on a grandchild the load had not yet scheduled; trace `end_group`
under `stress` before any longer bound.

### F32 — `internal/core/api/me_playing_network_test.go`, `TestMyPlaying_AFilmOnAnotherNetworkIsNeitherListedNorTakenOver`

**Seen as:** `me_playing_network_test.go:48: no playing message as wanted`

The phone's live connection waited past its deadline for the `playing` message the Mac's film sends
it, at 5.7 s.

- 2026-12-28, `make spot` (8 Go packages, the api package's parallel tests beside the library's and
  lint), the tree holding the D876 poster change, which does not touch the `playing` message; the
  same test passed in a lone `go test ./internal/core/...` minutes before.

**Next step:** at its next failure, note the load and whether another parallel test in the package
failed beside it; if it recurs under a lone run, find what the `playing` message waits on in the
harness before any longer deadline.

### F29 — `web/apps/web/src/guest-receiving.test.tsx`, "asks for no route the core refuses a guest, through its cast's film played and its remote's sound and subtitle choices"

**Seen as:** `settleAnswers: still waiting after about 12 s: a screen's code was still coming`

A lazily loaded screen's code had not arrived when `settleAnswers` gave up after 12 s. The test
took 12.4 s against its sibling's 2.3 s, which points to the load starving the import of a screen,
not to a request the page never stops making.

**Occurrences:**
- 2026-12-27 08:04 UTC, `make check-turn` after "fix(together): a film put on moves a guest's cast
  along with the session". The change is in the core's hub and in comments in the web, and none of
  it is on this test's path. Load average 21; 1 of 460 tests in the run failed. Passed alone at
  once after: the test took 0.9 s.
- 2026-12-30 18:47 UTC, `make check` after "test(node): the status tests move beside the others, and
  the map lists node_pairing_code" (Go tests and a doc row; nothing in the web). Same message; the
  file took 16.4 s, load average about 18 over the quarter hour before. Twice now.

**Under load (2026-12-30 about 18:55 UTC):** three runs of the file beside a whole `npm --prefix web
test` passed, 2 tests each; so a whole web run alone does not bring it out. Both failures came
under `make check` with Go's tests beside it. Likely the lazily loaded Play screen (`play.tsx`,
`later-screens.tsx`), whose first transform under vitest is large; the play tests that pass
import `play.tsx` up front, and this file does not.

- 2026-12-30 about 19:05 UTC, the next `make check` after recording it: the same message. Three
  times now, each under `make check`.

**Taken (2026-12-30):** the file imports `./play.tsx` up front, as the play tests do; four runs beside
`go test ./...` and a whole web run passed (12 to 21 s, transform about 60% of it).

**Next step:** if it comes again, make `isScreenCodeLoading`'s set name each screen it waits on, so
`stillWaitingOn` says which one.

### F3 — `poster-rows.browser.test.tsx`, "goes Down from a row's 7th poster", in Firefox

**Seen as:** `goes Down from a row's 7th poster`

**Occurrences:**
- 2026-12-16, a whole-tier browser run during the forms audit's batch; passed alone.

**Next step:** find what the test waits on that a loaded machine delays (a poster's measure, a
scroll's end), and whether the code under test or the test guesses at it.

**Named falsely:** 2026-12-21 04:56 UTC, `make check` named F3 for a failure of F5's: its **Seen as**
is also in the stderr headers vitest prints for this file's passing tests ("goes Down from a long
row's 7th poster…"). A test's name is printed for passing tests too, so no name alone is "in no
passing run"; `known_flakes.py` matching only the output's failure lines would end it (put to the
owner, 2026-12-21). Again 2026-12-21 06:49 UTC, for F6's failure (a pop-up drawn a frame before it
was laid, ended by `fix(web): a pop-up is laid at its button in the commit that opens it`), from the
same passing headers. Ended the same day: `known_flakes.py` reads only failure lines, leaving out vitest's printed blocks
and each runner's line for a pass; on the 06:49 log it names F6 alone.

### F4 — `together.spec.ts`, "the group plays on from one episode into the next together" (D339), in Chromium

**Seen as:** `plays on from one episode into the next together`

The guest plays the second episode but never comes within 200 ms of the host in the poll's 30 s
(290.5 ms at the end): the in-step assertion at the test's end.

**Occurrences:**
- 2026-12-20 ~22:00 UTC, `make inventory`'s whole browser tier, with ten other Watch Together, cast
  and discovery tests failing beside it (a `toBeVisible`, not the in-step check).
- 2026-12-20 ~23:15 UTC, `make check-pr`'s whole browser tier after the D766 batch; passed alone four
  times of four on the same commit.
- 2026-12-25 00:02 UTC, `make check-pr` on `docs(deploy): the compose files send the network
  settings to the Network page and updates to Updates and backups`, the timed pass alone; slice 6a's
  agent was building in a worktree beside it. 296.2 ms at the poll's end.
- 2026-12-25 01:24 UTC, `make check-browser` at the end of a turn, the timed pass, at a load of 25.5
  falling to 4.9 with slice 6a's agent building beside it. 284.0 ms at the poll's end.
- 2026-12-25 ~15:10 UTC, `make check-pr` closing the v0.10.0 batch, on `docs(release): the
  Chromecast batch's items are built, and the remote's Data saver agreed as built`, the timed pass,
  no agent running beside it. 286.7 ms at the poll's end: the fourth stop between 284 and 297.
- 2026-12-26 08:21 UTC, CI's end-to-end job (a GitHub runner, nothing beside it) on the v0.11.0
  batch's push, at `test(web): D865's Esc test releases the key between its presses…`; `make
  check-pr` had passed locally at the same commit. Every reading kept, ms: 242, 310, 310, 306, 310,
  311, 308, 310, 311, 311, 312, 311, 303, 317, 303, 311, 312, 303, 314, 305, 304, 311.

**Named falsely:** 2026-12-21 05:12 UTC, `make check-pr` named F4 for a failure of
`TestReferenceScale` (stale statistics after step 0122): the test had passed, and its **Seen as** was
in the passing line Playwright prints for it. The same cause as F3's false naming.

**Read (2026-12-25):** the poll keeps only its last value, so whether the offset was shrinking could
not be read. Three failures ended at 290.5, 296.2 and 284.0 ms, all just under 300 after 30 s: an offset
held near a threshold, more like a correction never sent than a slow catch-up.

**Suspect (2026-12-25):** a follower whose rate changes cost it more than `leaveDriftUpToMs` (150 ms)
corrects by seeks alone, and is then left alone within `seekOnlyLeaveDriftUpToMs`, 400 ms by default
(`startingTuning`, `web/packages/sdk/src/together.ts`; D268 §2). Under load a rate change can be
timed as costly, so the guest becomes seek-only and stays put anywhere under 400 ms. The test asks
for 200 (`inStepWithinMs`), and all three failures stopped between 284 and 297 ms. If so, the player
keeps its promise and the test asks for more than the promise covers. Whether a seek-only player
counts as in step at 400 ms is the owner's decision.

**Taken (2026-12-25):** the poll keeps every reading and a failure names them all ("the guest never
in step; its offsets, ms: …"), so the next shows whether the offset closed or held.

**Read (2026-12-26):** the first run with every reading kept: the offset was 310 ms by the second
reading and held at 303–317 for the rest of the poll, never closing. That is a correction never
sent, as the suspect says, not a slow catch-up; and on an unloaded CI runner, so load is not needed
for it. Put to the owner the same day with the step below.

**Read (2026-12-26, CI's re-run):** the same job run again failed the same way: 247 ms at the first
reading, then 311–320 held to the end. Locally the test passed 3 of 3 alone, 3 of 3 pinned to two
CPUs (`taskset -c 0,1`), and 3 of 3 at v0.10.0 pinned the same, so it is CI's runner alone that
shows it, and not this batch's change: its one sync change, `takeUpOwnSessionsFilm`
(together-leading.ts), acts only for a device alone in its own session. The owner ran the job three
times more: it failed twice and then passed, so on CI's runner it failed 4 of 5 runs at the commit
v0.11.0 was tagged at, and v0.11.0 was released on the green one. That rate makes it the end-to-end
job's main red, not an occasional one.

**Taken (2026-12-26, the owner agreeing):** a guest gone seek-only is in step within the drift it
leaves alone, 400 ms (`seekOnlyInStepWithinMs`, together-pages.ts), and within 200 otherwise. The
follower's state needed no change to the SDK: the test reads the `correctsBySeeks` note the guest's
follower already sends on its socket (`watchSeekOnly`), from the second episode's follower on. A
failure names the tolerance it was held to. Passed locally 3 of 3; CI's runs confirm or refute it.

**Next step:** if CI fails it at 200 ms, the guest never said it went seek-only and the suspect is
wrong; if at 400, the offset is not the drift left alone.

**Occurrence (2026-12-26 17:50 UTC):** the lead's `make check-pr-failed` on main, at `feat(together):
a signed-in guest's other devices show only the seat` (nothing in it touches sync), the timed pass,
the seat's host-side work uncommitted beside it in the main tree. Failed at **200 ms**, readings, ms:
227, 294, 290, 288, 291, 287, 292, 291, 292, 291, 288, 291, 290, 290, 294, 291, 293, 294, 283, 288,
289, 290. By the step above, the guest never said it went seek-only, yet held near 290 ms for 30 s:
the seek-only suspect does not explain this run. Owed: read what the second episode's follower does
with a steady 290 ms offset when it has not gone seek-only (its rate correction's dead band and
whether a correction is sent at all after the episode change).

**Suspect (2026-12-26, the second):** the group, not the guest. D587's `placeByLeader`
(`internal/core/together/leader_reports.go`) keeps the leader's reports for `leaderReportsKeptFor`,
15 s, and places the group at the one projecting furthest ahead, taking a report to be only ever
late. After the episode change the group starts at the leader's first report of playing
(`startLeaderReports`). If the host's video says it plays before its time moves (a start of some
300 ms), that early report keeps the group, and so the guest following it, about 300 ms ahead of
the host for up to 15 s, with the leader reporting every 5 s (`leaderStateEveryMs`). A fix amends
D587, so it goes to the owner, not into the code.

**Taken (2026-12-26):** the poll keeps the offset signed, the host's position less the guest's, so
a failure shows the direction. **Next step:** below 0 (the guest ahead) supports the second suspect;
above 0 refutes it.

**Occurrence (2026-12-28 13:35 UTC):** the lead's `make check-pr-failed` on main, at `refactor(devices):
the cast to list's style goes with the list` (nothing in the batch touches sync), its own tree, the
main tree idle. Failed at **200 ms**, signed offsets, ms: 288, 293, 296, 291, 295, 297, 288, 289, 289,
288, 291, 293, 295, 289, 291, 294, 295, 296, 293, 291, 294, 294. All above 0: the guest held some
290 ms *behind* the host, which refutes the second suspect (the group ahead by the leader's early
report). With the first run's same 290 ms, the guest behind and never corrected is the pattern.
**Next step:** read the follower's correction after the episode change: the rate correction's dead
band against a steady 290 ms, and whether the second episode's follower sends or applies any
correction at all; record which, and propose the fix to the owner if it amends D587 or the sync
decisions.

**Read (2026-12-28):** the follower (`together-follow-correction.ts`, `#correct`) nudges a drift
past `leaveDriftUpToMs`, 150 ms, unless its refill says it is short (`Refill.isShort`), and seeks only
past `seekDriftBeyondMs`, 3000 ms; so a steady 290 ms it never corrects has two candidates. (a) The
guest's nudge is held back: its refill counts it short through the second episode, and as no nudge is
sent, no note is either. (b) The guest is in step with the group, within 150 ms, and the group itself
trails the host by about 290 ms: the host, the leader, plays its own player uncorrected, so a group
placed from late reports of it trails it. **Taken:** the test's watcher (`watchCorrections`,
together-pages.ts) keeps every correction note the guest sends (nudged, sought, correctsBySeeks,
buffering, with the drift and rate each names), and a failure prints them. **Next step:** nudges
named with a drift near 290 that never closes point to a nudge that does not take; no note at all
leaves (a) and (b), told apart by whether the guest's drift from the group was under 150 ms (a
`groupFollowed` reading, to be added).

**Occurrence (2026-12-30 22:02 UTC):** the Stop hook's `make check` on main, at `test(web): what the
device keeps is reached through the services, over every source` (nothing since touches sync), the
timed pass, two agents building in worktrees beside it. Failed at **200 ms**, signed offsets, ms: 222,
291, 284, 287, 291, 293, 285, 288, 292, 284, 289, 291, 293, 286, 289, 291, 285, 289, 292, 294, 288,
291; the guest behind again. Its one correction note: `kind:buffering rate:1`, and no nudge. A
buffering note and no nudge fits (a), a follower that counts itself short and holds its nudge back,
but the note's cause was not kept. **Taken:** the watcher keeps a buffering note's `why`,
`loadedAheadMs` and `sinceRateChangeMs` too. **Next step:** a `why` of the refill being short, with
plenty loaded ahead, says the refill's judgement holds the nudge back through the second episode:
read `Refill.isShort` after an episode change and propose the fix; any other `why` leaves (b).

**Occurrence (2026-12-31 18:41 UTC):** the Stop hook's `make check` on main, at `feat(gate): a file
nearing the lint's line cap is said at its edit…` (nothing since 12-30 touches sync), the timed pass,
the main tree alone. Failed at **200 ms**, signed offsets, ms: 288, 287, 286, 281, 284, 285, 287, 287,
288, 283, 284, 287, 283, 282, 286, 288, 279, 284, 283, 286, 281, 279; the guest behind, from the
first reading. Its one correction note: `kind:buffering why:notCaughtUp rate:1 loadedAheadMs:0`, no
nudge. **Read:** `notCaughtUp` is `bufferingCauseOf`'s first answer (together-buffering.ts), said
before the guest has once been where the group is: the second episode's start, nothing loaded yet,
and never repeated. It is not a refill counted short, so (a) is out: no nudge was held back by
`Refill.isShort`, and none was sent because none was due. That leaves (b): the guest follows the
group within `leaveDriftUpToMs` (150 ms) and the group trails the host, its leader, by some 290 ms,
from the episode change on. **Next step:** confirm (b) with a reading of the group's own place
against the host's (the guest page's snapshot projected to the reading's moment, beside the offset),
then read how the group is placed after the episode change (`startLeaderReports`, `placeByLeader`,
leader_reports.go) for where 290 ms is lost; a fix that changes how the group is placed amends D587
and goes to the owner.

**Read (2026-12-31 night):** a third candidate, (c), a stalemate of two judges, holds by the code
alone. A leader that stalls while its group plays on catches up (D374), and each end judges on its
own when that is over: the page by its own projection of the group (`isCaughtUp`,
together-leader.ts, within `leaveDriftUpToMs`), which then clears its catch-up (`LeaderCatchUp.caughtUp`)
and leads uncorrected; the core by the leader's reported position against its group
(`inStep`, leader.go, within `driftLeftAlone`), and only then places the group by it again
(`leaderCatchesUp`, group.go). Where the two projections differ by enough that the page says in step
and the core does not, nothing ends the core's catch-up: the leader no longer moves toward the
group, the group is no longer placed by the leader, and the followers follow a group a steady
offset from the host, for good. A stall at the second episode's start, as it loads, would begin it.
The same path is taken by a leader's sound switch (D906's stall ends with `catchingUpSince` set).
**Next step:** at the next occurrence, read the core's log in the failing run for the host's
`stallNotWaitedFor` with `catchesUp:true` and no `leaderCaughtUp` after it, which confirms (c); the
fix (one judge: the core ends the catch-up on the leader's word that it caught up, or the page keeps
following until the core says so) amends D374 and goes to the owner.

**Closed (c) (2027-01-01):** D908 took the second: the core alone ends a leader's catch-up, says so
on its roster device (`isCatchingUp`, D909), and the page follows the group until it does; the
page's own projection is gone. (a) and (b) stand until the flake is next read.

### F47 — `problem-report.test.tsx` and `together-host-paused.test.tsx` under load in `make spot`

**Seen as:** `problem-report.test.tsx`, "sends the page's own recent failures…", `clientFailures`
undefined; `together-host-paused.test.tsx`, a `pause` command after `changeItem`

**Occurrences:**
- 2026-12-31 ~17:15 UTC, the D905 §4–5 agent's `make spot`, three times in its worktree, a load near
  20–25 with other agents' runs; each passed alone, and spot's whole 266-file set passed outside
  spot, 1978 of 1978, in the same environment. (Noted first under F7, whose cascade, fixed, may
  have carried these: a timed-out test before them in the run left React's act count stuck.)

**Next step:** at the next occurrence, keep the whole failure and whether any test before it in its
file timed out; none did with the act count fixed means a cause of their own.

### F8 — `TestDeviceCode_ItsOutcomeOpensWithTheDevicesKeyAndARefusalSendsNone` (internal/core/discovery)

**Seen as:** `connection broken: CloseIdleConnections called`

**Occurrences:**
- 2026-12-21 ~08:40 UTC, the Resume/Quality agent's `make check` in its worktree, other agents'
  runs queued beside it; passed alone five times of five and in the next `make check`, the code
  untouched by the change.

**Next step:** find what calls `CloseIdleConnections` while the test's request is still open: a
client torn down by a cleanup racing the request, or a shared transport another test closes.

### F9 — `loader-main-one-origin.test.tsx`: React's scheduler runs after the file's environment is gone

**Seen as:** `ReferenceError: window is not defined` at `react-dom-client.development.js:19555`, from
`performWorkUntilDeadline`

All 2761 tests in 373 files passed; vitest failed the run on one unhandled error, an uncaught
exception from React's scheduler, which ran work in a `setImmediate` after the file's jsdom was torn
down. The file passed alone (1 test, 909 ms).

**Occurrences:**
- 2026-12-21 09:28 UTC, the D775 agent's `make check` in its worktree (`web-test`), just after
  another worktree's test run had released the test lock.
- 2026-12-21 ~13:10 UTC, the host-controls agent's commit (`make spot`'s web tests) in its
  worktree, under load; the file and the two the commit changed passed together at 13:15 (27 tests,
  4.5 s).
- 2026-12-21 16:26 UTC, the lead's vitest run of the gate, loader and realm files (26 files, 188
  tests passed), in the sandbox with nothing else running.
- 2026-12-21 ~16:30 UTC, the same change's commit (`make spot`'s 77 related files): the trace
  showed the gate's reach, still going, setting the page's dead end (`discovery-gate.tsx`'s
  `onDeadEnd`) after the environment was gone.

**Read 2026-12-21 (the code):** the loader renders on import (`loader-main.tsx` calls
`startTheLoader` at the top level), and the test's one `it` asserts synchronously and ends, while
the start goes on: a dynamic `import()` of the client origin's role, then a render. Under load that
render lands after the file's environment is torn down.

**Tried (2026-12-21, the D776 web half):** the test waits with `vi.waitFor` for the binding, which
now follows the discovery's locate, and then for the page the start draws in `#root`, before it
ends. It recurred the same day, in the QR commit's `make spot` under load: the page goes on rendering
after its first draw (its own fetches answering), so waiting for a draw is not enough.

**Tried (2026-12-21, the "failed" notice's commit):** the reach was the work outliving the file, not
the draw: unmounting would not have stopped it. The test stands in a peer through which no path
works (`test-peer.ts`), so the reach ends as a lost path, which the loader waits out with its next
try 5 s off, and it ends only once the discovery was told of the dead end and the page says it
waits. Passed three runs alone.

**Next step:** if it recurs, read which work its trace shows still running, and let the test wait
for that to end too.

### F28 — `web/apps/web/src/navigation-television.browser.test.tsx`, "keeps the rail's room while the first read is waited on, drawing none of its places", in Chromium

**Seen as:** `AssertionError: expected 76 to be close to 84, received difference is 8, but expected 0.5`

The rail drawn while the first read is waited on was 8 px narrower than the rail drawn with its
places (76 against 84), at line 371.

**Occurrences:**
- 2026-12-26 06:16 UTC, the lead's end-of-turn `make check-browser` on main, after the D865 commit
  (Esc kept from the browser in a window filling the screen, `input-commands.ts`: no layout), with
  `./staging quick` running beside it; 1 of 72 files failed. The file passed alone three times of
  three at once after (22 tests).
- 2026-12-28 10:40 UTC, an agent's `make check` in a worktree, after the D875 §7 item 1 commit
  (one read for the Local devices list: `my-playing.ts`, `page-live.ts`, no layout or navigation),
  the same 76 against 84 at line 371; 1 of 980 browser tests failed. The failure screenshot shows
  the waiting rail hidden, as it should be, and the page's one button at 100 px from the left, so
  `main` kept its place: what was narrower cannot be seen in it, as the rail is not drawn.
- 2026-12-31 16:30 UTC, an agent's `make check` in a worktree, after the D905 web commit (a castee's
  tracks and its playback report: no layout or navigation), the same 76 against 84; 1 failed of
  the browser tests. The test now says the rail's and its children's widths, waiting and drawn,
  when they differ (`railWidths`).

**Next step:** at the next occurrence, read the widths the test now says; then suspect a width measured before the rail's
font or icons loaded in the first mount, which the test reads at once after the five places appear.

### F27 — `web/apps/web/src/together-guest-skip.test.tsx`, "offers Skip intro to a guest the host lets seek, which seeks the group; none to one who may not (D471 §1)"

**Seen as:** `expected 70 to be 90 // Object.is equality`

The guest's Skip intro was clicked and the video still stood at 70 s, not 90, when the test read it
at once after the click: the seek seems to land a step after the click settles, and the test reads
it under load before it does. The test took 6.6 s, against well under a second alone.

**Occurrences:**
- 2026-12-25 14:06 UTC, `make check-turn` after the D851 §4 commit (nothing in the change touches
  Watch Together or the skip); 1 of 5598 tests failed. Passed alone three times after.

**Next step:** run it under a parallel load (`npm test` of the whole web while it runs); if it fails
there, read what the click does between Skip intro and `video.currentTime`, and
have the test wait for the seek as it waits for the command (`settleUntil`), not read it at once.

### F26 — `web/apps/web/src/field-keyboard.browser.test.tsx`, "keeps the field's own inputmode, given back as focus leaves it", in Firefox

**Seen as:** `AssertionError: expected 'none' to be 'numeric'` at line 93, after `field.blur()`

**Occurrences:**
- 2026-12-25 12:11 UTC, the lead's end-of-turn `make check-browser` on main, Firefox, no agent
  running; 873 of 874 browser tests passed. The tree's change was the pad poll's, which the file
  does not reach.
- 2026-12-25 18:49 UTC, the lead's end-of-turn `make check` on main, Firefox, beside a full
  `make check-pr` in the background; 873 of 874 browser tests passed. Seen at line 97 as `the frame
  has the window's focus: false: expected 'none' to be 'numeric'`: the frame had lost the window's
  focus, as suspected below.
- 2026-12-27 09:44 UTC, the lead's end-of-turn `make check` on main, Firefox, after a staging walk
  (no agent running); 874 of 875 browser tests passed. Again `the frame has the window's focus:
  false`: the cause below is settled. The frame-focus keeper cannot help a frame that never had the
  window's focus (idiosyncrasies.md, the same entry), and there `blur()` fires nothing. The fix,
  sending the field's `focusout` itself rather than asking the browser's `blur()`, changes what the
  test exercises and is put to the owner (AGENTS.md rule 5).

**Fixed 2026-12-27** (`test(web): a field's inputmode given back is read by the focusout sent, not
Firefox's blur`), with the owner's leave ("fix the test"): the test sends the field's `focusout` to
another field, as the browser does, and asserts the same; it still fails, in both browsers, with the
page's `focusout` release taken out.

**Suspected cause:** the inputmode is given back on the field's blur event, which Firefox does not
fire in a frame that lost the window's focus to another page opening mid-run (idiosyncrasies.md, "A
page opening in Firefox takes the focus from the test frame opened before it"; F10 was the same).
It passed alone at once after, 10 tests in both browsers. The assertion's message now says whether
the frame had the window's focus, which the next failure settles.

### F24 — `web/apps/web/src/input-pages.browser.test.tsx`, "opens Devices from You's list by OK…", in revert-red's probe and in Firefox

**Seen as:** `Not taken as web/apps/web/src/system-address-at-home.tsx's red: apps/web/src/input-pages.browser.test.tsx failed with it reverted and did not fail when run again`

**Occurrences:**
- 2026-12-25 01:4x UTC, `make check-pr`'s check-revert-red-code, six probe trees busy at once:
  the file failed with `system-address-at-home.tsx` reverted (which no test in it reaches) and
  passed when run again, still reverted. Revert-red rightly did not take it as the file's red.

- 2026-12-26 ~20:18 UTC, the Stop hook's `make check-browser`, in Firefox, with revert-red's
  probe trees running beside it: "opens Devices from You's list by OK with focus on the page, and
  Right from the rail goes back to it", `expected '' to be 'Devices'` at the last assertion. The
  probe trees wt-0, wt-1 and wt-5 kept the same test's failure screenshot, so this is F24's test.

**Read (2026-12-26):** the screenshot has focus on the Devices page's Code field. The test recorded
what had focus as soon as focus was in `main`, but the list's own Devices row is in `main` too and
keeps focus until the page's arrival takes it. Under load the record was taken on the row, the
arrival then moved focus to the field, and Right from the rail rightly went back to the field.

**Fixed 2026-12-26** (`test(web): the walk from You's list to Devices waits for the page's arrival
before taking what Right goes back to`): it waits for focus inside the page, beside the list, and
compares the element, not its name. Remove the entry if it does not recur by the next two
`make check-pr` runs.

### F23 — `web/e2e/cast.spec.ts:282`, "a receiver ends the cast by its own Stop casting here, over its film, going home as the sender swaps the film back to the video here, paused, saying nothing of the end", in Chromium

**Seen as:** `.poll(async () => await isPausedBeforeItsEnd(sender), { timeout: 10_000 })` timing
out with `Expected: true` / `Received: false` at `cast.spec.ts:306`.

**Occurrences:**
- 2026-12-24 ~23:35 UTC, the lead's `make check` after cherry-picking Server and You's slices 3, 4
  and 5 (none touches casting or the player), the browser tier's first pass with its workers side
  by side; slice 8's agent was building in a worktree beside it. Passed three runs alone
  (`--repeat-each 3`, chromium) at once after.
- 2026-12-25 ~00:00 UTC, `make check-pr` on `docs(deploy): the compose files send the network
  settings to the Network page and updates to Updates and backups`, the browser tier's first pass;
  slice 6a's agent was building in a worktree beside it.

**Read (2026-12-25):** no trace is kept, but the failure screenshot shows it: the swap back had
ended ("On This device · Alone"), with the sender's video at 0:08 of the warm-up's 0:10. Under
load the receiver played on to near the film's end before Stop casting here, so the video swapped
back at its end, where it is never paused before it.

**Fixed 2026-12-25, wrongly** (`test(e2e): the receiver's own Stop casting here casts the minute
film, so the swap back never lands at its end`): the test casts `minuteFilm`, as the remote's Stop
casting test beside it already did.

- 2026-12-25 ~04:45 UTC, `make check-pr` on `docs(web): comments and test names name the pages as
  they are now`, the browser tier's first pass, nothing else running: it recurred with the minute
  film. The sender's screenshot shows the swap back done ("On This device · Alone") at 0:09 of
  1:00, so the film was not at its end: the video here was not paused, or played after the pause.

**Read again (2026-12-25):** the swap back (`castee-cast-end.ts`) asks for the film paused, a
receiver's Stop being no Stop here, unless `useIsInASession` (`play-castee.tsx`) sees a Watch
Together membership. Suspects: since D841 the cast plays in the sender's own session, and D840
has a device alone in its own session play and pause as its person; a "playing" state of that
session reaching the sender after its pause would start it. **Next step:** trace the sender's
pause and any later play in the run (the player's commands and the own session's messages) under
load, before any change; it may be a bug of D840 and D841's build, not of the test.

**Read (2026-12-25, third):** a bug of the app, reproduced 5 of 12 (`--repeat-each 12 --workers
4`, chromium). The servers' logs show one sequence in every run, passing or failing: the
receiver's Stop takes the one player out of the sender's own session, which holds paused for want
of a player (`event=everyoneLeft`, `heldPlaying=true`, D375); the sender's swapped-back video joins
as its leader, the hold resumes it (`state=waiting event=resumedOnReturn`) and 100 to 250 ms later
it plays (`event=leaderPlays`). The leading player put nothing on, the session already holding its
film, so its start paused was never said; a pass had only caught the moment before the resume.
D555 §5 has a cast's end paused for a person alone.

**Fixed 2026-12-25** (`fix(web): a film swapped back paused from a cast is not played on by its
own session's hold`): a player that comes to its own session holding its film to play on, no
other player in it and not opened, says its pause, a paused start being its person's (D840 §1).
With it, 12 of 12 passed under the same load.

### F22 — `web/apps/web/src/poster-rows.browser.test.tsx`, "goes Up from a long row's 7th poster to the row of one over it, not the longer row past it", and `kept-page-rows.browser.test.tsx`, "finds Home as tall as it left it on Back, the window where it was"

**Seen as:** `expect.poll(() => isDrawn(`${NEXT_UP} .poster-card__link`)).toBe(true)` timing out,
in Chromium and Firefox, alone too; the screenshot shows Home with "No libraries have been made
yet" over Continue watching, and Next up's posters below the screen's edge.

**Occurrences:**
- 2026-12-24 ~20:57 UTC, revert-red's probe of `base.css` with nothing reverted, then every run in
  the main tree; `make check-pr`'s test-browser step had passed it at ~20:30 UTC. Both fail at
  the branch's base too, so no change of the branch's brought it.

**Cause, read:** Home's walk (`homeOf`) answered no library, so Home drew its no-libraries note
(60 px). At the test's 960×480 viewport that put Next up's posters at 492 px, under the screen, and
`isDrawn` reads `content-visibility: auto`'s skipping as not drawn. The note comes with the shell's
read, at once, so no race of the reads explains the earlier passes; why the rows stood higher until
~20:30 was not found (no browser, font or system file changed then), and need not be: the
fixture was wrong for a Home with rows. `kept-page-rows`' Back test waits the same way for Next up's
card under the same note.

**Fixed 2026-12-24** (`test(web): Home's walk between its rows gives the person a library, so no
note pushes Next up off a Fire TV's screen`, then `test(web): Home's walk past its far rows gives
the person a library too`): both walks answer `GET /libraries` with one library.

### F21 — `internal/core/together/credentials_test.go`, `TestHub_NoCredentialButTheLiveOneItIsAdmitsAnyone`

**Seen as:** `a link's, one character off: Join = <nil>, want ErrNoSession`, then `the waiting
link's own secret: the link admits no one now`: the secret "one character off" joined, and used the
link up.

**Occurrences:**
- 2026-12-24 13:24 UTC, CI's quick job on main, after the push of the cast-ready fix.

**Cause, read:** the test's `flipped` put an `A` in place of the last character. A link's secret is
read in either case (`safe32code.ReadSecret`, D776 §12), so a secret ending in `a`, one in 32, was
"flipped" into itself. The test was wrong, not the hub.

**Fixed 2026-12-24** (`test(together): a credential one character off differs from it in every
case, so a link's secret ending in a is changed too`): `flipped` puts a digit, which no folding
maps onto another character.

### F20 — `web/apps/web/src/app-bar.test.tsx`, "the bar of what plays draws on every page of the shell…" › "at /"

**Seen as:** `expected … to contain 'class="now-playing"'`: at `/` the shell and Home were drawn
without the bar of what plays. The file's first case, at 3127 ms; its other 13 cases passed.

**Occurrences:**
- 2026-12-23, the Stop hook's `make check-turn` on main, in a turn that changed only Go and docs
  (a look at a gone file ends its job).
- 2027-01-01 02:53 UTC, the Stop hook's `make check-turn` on main, in a turn that changed only docs;
  passed three times alone.

**Cause, read:** `signedInMarkupAt` (test-app.tsx) waits for no `[data-screen-loading]` and then a
600 ms quiet spell. The bar's place loads its code on its own (now-playing-place-code.tsx) behind a
`Suspense` whose fallback was `null`, unmarked, so on a slow cold import the quiet spell passed
before the bar came, and the markup without it was returned.

**Fixed:** the bar's place shows a marked, hidden fallback while its code comes, as a screen's
Loading… is marked (screen-load.tsx), so the helper waits for the code itself. Pinned by
now-playing-place-code.test.tsx.

### F19 — `make check-pr-failed`'s test-browser step, `npm ci` in `.git/check-pr/tree/web`

**Seen as:** `npm error EEXIST: file already exists, symlink '../../apps/web' ->
'…/.git/check-pr/tree/web/node_modules/@orpheum/web'` from `web-deps` (Makefile:321), the step
failing in 7 s before any test ran.

**Occurrences:**
- 2026-12-22 13:40 UTC, `make check-pr-failed` on main after the probe rounding fix, re-running
  test-browser with web-lint-full, test-integration and the rest beside it in the same tree.

**Cause, read:** `check-pr` installs once before its steps fork (`check-pr-locked: browsers`,
which runs `web-deps`); `check-pr-failed` has no such prerequisite, so its parallel steps that
need the web (test-browser, web-lint-full) each ran `npm ci` in a fresh tree at once.

**Fixed (the owner's go, 2026-12-22):** `check-pr-failed` and `check-pr-verbose` each run
`web-deps` in the tree once, before any step forks, so no step installs beside another; check-pr's
tiers had only kept the two web steps apart by their order. The browsers themselves are shared and
installed by check-pr's `browsers` under the lock. Pinned by
`test_the_branch_gate_installs_its_trees_web_packages_once_before_its_steps_fork`.

### F18 — `scripts/tests/test_quiet_gate.py`, "fail fast lets the static steps running finish…"

**Seen as:** `AssertionError: 'docs: a broken link' not found in 'lint: broken…'` at
`test_quiet_gate.py:248`: the static step running at the failure was stopped, not let finish.

**Occurrences:**
- 2026-12-22 ~11:20 UTC, the Stop hook's `make check-turn` on main, while `make generate` and
  `make record-protocol` ran beside it for a cherry-pick's conflict. The turn changed no script;
  the test already met a load of 24 on 2026-12-21, when check-docs was stopped as not yet started.

**Next step:** read whether, under load, check-docs's start mark (`docs-running`) is touched before
step_clock.sh has noted the step as started; if so, let `fast` wait on the clock's own note.

### F17 — `together-dialogs.browser.test.tsx`, "is slice 5's invite whole on 960×540…", in Firefox

**Seen as:** `AssertionError: the link: expected false to be true` at `together-dialogs.browser.test.tsx:209`

**Occurrences:**
- 2026-12-22 04:51 UTC, the Stop hook's `make check` on main, while the SQL rename's cherry-pick
  ran its spot beside it. Its turn changed only storage-key constants, tests of the key mover and
  flakes.md; the one change near Watch Together renamed a constant in `together-storage.ts`, which
  the invite does not read.
- 2026-12-22 ~23:40 UTC, the lead's `make check` on main, in **Chromium**, not Firefox, so it is
  no one browser's; nothing ran beside it. Its turn changed storage-key constants, the decisions'
  Proven-by lists, two types' files and a guest's hold, none read by the invite.
- 2026-12-23 ~09:45 UTC, `make check-pr`'s browser revert-red, in a probe worktree with
  `locales/en.ts`'s seven removed words put back, beside five other probe trees: the file failed
  once and passed run again, still reverted, so the gate did not take it as en.ts's red. Its log
  names the file, not the test; words that nothing reads cannot change the invite.

**Next step:** taken 2026-12-22: the poll before line 209 waited for the link's element alone, not
for the body's scroll to it, so the line now polls `isShownWhole` itself. If it recurs, the scroll
never comes: read the sheet's scroll-into-view of the link.

### F16 — `acceptance.spec.ts:190`, "two browsers stay in step and talk under the home profile", in Chromium

**Seen as:** `Error: the host's concealed share` at `together-pages.ts:372`

**Occurrences:**
- 2026-12-21 19:00 UTC, the lead's `make check-pr` on main (`test-acceptance-home`), with
  revert-red's five probe worktrees running beside it. The host's voice concealed 0.0217 of its
  samples against a bound under 0.02; it lost no packets (`packetsLost: 0`), and the picture was in
  step (median 16 ms). A concealment with no loss is the receiving browser not being scheduled in
  time, the machine's load rather than the network's. Nothing in the batch touches the voice.
- 2026-12-25 18:00 UTC, the lead's `make check-pr` on main (`test-acceptance-home`), with
  revert-red's probe worktrees beside it, seen instead as `expect(received).toBeLessThanOrEqual(200)`
  at `acceptance.spec.ts:281`: both played, but the guest fell behind about 500 ms every 5 s, was
  pulled back toward the host and fell behind again (220 to 2122 ms apart) until the 120 s timeout. A
  player that loses a tenth of its time again after each correction is one not scheduled to play in
  real time, the same load as before. The batch (withdrawn releases, a Chromecast's connect) touches
  neither Watch Together nor the player.
- 2026-12-26 21:52 UTC, the lead's `make check-pr` on main (`test-acceptance-home`), seen as on
  12-25: the guest fell behind to about 2.1 s and held there until the 120 s timeout. No revert-red
  probe ran beside it (check-pr stopped the background one at 21:48 and its own ran after), and
  check-pr's parallel group had ended as it started (21:49:58–21:52:15): no gate job of this machine
  ran beside it, which weakens the load reading of 12-25. The batch since the last green run (D869,
  D870, the notice told from a page holding entries) touches Watch Together's membership and the
  notice, not playback or sync. Run again alone (`make test-acceptance-home`), it passed in 1.1 min.
- 2026-12-27 16:41 UTC, the lead's `make check-pr` on main (`test-acceptance-home`), seen as on
  12-25 at `acceptance.spec.ts:281`, but held, not drifting: the guest stood a steady 237 to 270 ms
  apart until the 120 s timeout, just over the 200 ms bound. It ran alone again (16:39:16–16:41:32,
  after the parallel group and before revert-red; the background probe stopped at 16:37:33), a second
  time against the load reading. The batch (D872: what a person's devices play, told live, and take
  over) adds a live message and a read of GET /me/playing to every page, not playback or sync. Run
  again alone (`make test-acceptance-home`), it passed in 45 s, a median of 45 ms apart.
- 2026-12-28 13:46 UTC, the lead's `make check-pr` on main at `build(gates): a Go comment keeps
  revert-red's verdicts; the API spec is placed by its client`, seen as `Error: the host's one-way
  delay` at `together-pages.ts:397`: 304.6 ms against a bound under 300, a round trip of 42.6 ms and
  a jitter buffer of 283 ms (its target 183), with no packet lost or late and 0.014 concealed. The
  picture was in step (median 43 ms, at most 68). A jitter buffer grown past its target with nothing
  lost is the receiving browser late to its audio, as the first occurrence read. The batch touches
  neither the voice nor playback.
- 2027-01-01 08:35 UTC, the lead's `make check-pr` on main at `test(web): the hand-over's card comes
  after the player's code, the pad in its place meanwhile`, seen as `in step within 200 ms` at
  `acceptance.spec.ts:309`: an in-step share of 0.13 against 0.95, a median of 1182 ms apart and at
  most 2085, as on 12-26. No revert-red probe ran beside it (revert-red's code part took 5.5 s), and
  the gate's CPU was light (564 s over a 138 s run). The same test passed at 07:58 on a tree already
  holding D911 (the core judges a device in step by the drift its page leaves alone), and the batch
  since (F51's port retry, a revert-red test, a hand-over test) touches neither playback nor sync.
  A third time without the probes beside it: the load reading weakens again.
- 2027-01-01 20:07 UTC, the lead's `make check-pr` on main at `refactor(web): the subtitle offer's
  hook and the install offers' window are behaviours' own`, seen as `Error: the host's one-way delay`
  at `together-pages.ts:424`: 648 ms against a bound under 300, from a round trip of 949 ms and a
  jitter buffer of 174 ms, with no packet lost or late, 0.034 concealed and the path direct. The
  picture was in step (median 41 ms, at most 164). A round trip near a second between two browsers
  on one machine, with nothing lost, is a browser not scheduled in time; the background revert-red
  probe had been asked to stop at 20:05:06, before the test ran (20:06:30–20:07:23). The batch (D917's
  subtitle downloads, a hook moved, a window defaulted) touches neither the voice nor playback. Run
  again alone (`make test-acceptance-home`), it passed in 48 s: a round trip of 44 ms, nothing
  concealed, a median of 20 ms apart. The owner was playing a game on nv3090, the sandbox's host,
  through this evening's runs, and named it as the likely cause (the owner, 2027-01-01): a load no
  gate job shows, which fits the three occurrences with no probe beside them.

**Built (2027-01-01, the owner's go):** the test prints and keeps the machine's load over each
measured window (`machine-load.ts`: the share of it some task waited for a CPU, from
`/proc/pressure/cpu`, and the load average), and a miss of a timing bound alone (in step, one-way
delay, concealed share; `timingBound` in `together-pages.ts`) is said, kept as an annotation and
measured once more, the voice over the second window only; the test passes only if the second
passes. A failure to load, join or hear is not measured again. A forced miss (a 1 ms bound) failed
both, as a regression would; the second window read 0.40 of its time stalled at a load of 13.8,
beside the game.

**Next step:** at the next "measured again" line or failure, read the load it printed beside the
miss against the passing runs' (0.08 and 0.11 stalled, loads of 3.7 and 6.1, with the game); a
miss at a load no heavier than theirs points at the code, not the machine.

### F15 — `through-discovery.spec.ts:277`, "a guest signed in here joins Watch Together by its link on the discovery's page…", in Firefox

**Seen as:** `expect(locator).toBeVisible() failed` for `getByText(/You'll join as /)` at
`together-pages.ts:142` (timeout 5000 ms); the page's snapshot was the loader's `Loading…`.

**Occurrences:**
- 2026-12-21 16:13 UTC, the lead's `make check` (the Stop hook) on main, after the commit telling an
  answer whose key the link does not prove as not found. The page was still loading, not at a notice:
  the change refuses no answer this test gets.
- 2026-12-22 11:15 UTC, an agent's `make check` on its worktree, after the D783 naming sweep
  (renames only, among them the voice's `iceServersAskedMonoMs`); seen the same, `You'll join as `
  not visible within 5000 ms at `together-pages.ts:142`, and the only failure of the run. Alone
  on the same tree (`--project firefox --repeat-each 3`) it passed three of three in 27.5 s. The
  next step's timing is not yet taken: it is the second occurrence in two days.
- 2026-12-26 17:24 UTC, the lead's `make check-pr-failed` on main, after the D867 §14 docs commit
  (no code changed since the last check-pr, where it passed). The same assertion, now at
  `together-pages.ts:176`; the page's snapshot was the heading "Connecting to the server…", a step
  before the 12-21 snapshot's `Loading…`: the guest's connection through the discovery had not
  opened within 5 s. Third occurrence: the next step below is owed.
- 2026-12-29 07:08 UTC, the lead's `make check-pr` on main, the D879/D880 batch; the same assertion at
  `together-pages.ts:188` (`joinSignedIn`), called from `through-discovery.spec.ts:300`, 35 others
  passing. The guest's screenshot was the loader's `Loading…` alone, as on 12-21. Fourth occurrence.

**Read 2026-12-29 (the snapshots):** of four, three stood at `Loading…` and one at "Connecting to the
server…". `Loading…` is what `main.tsx` and `screen-load.tsx` draw while a lazily loaded part's
code arrives, before the page asks the discovery for anything: the wait is mostly the guest's page
fetching its code through the discovery under the full tier's load, not the WebRTC connection.
- 2026-12-29 07:27 UTC, the lead's `make check-pr` on main after "fix(auth): a sign-out or new
  password that went through is never answered as failed", at a load near 4; the same assertion at
  `together-pages.ts:188`, the only failure. The guest's screenshot was blank. Fifth occurrence.

**Timed 2026-12-29 (the next step):** alone in Firefox, `--repeat-each 8 --workers 4 --trace on`,
eight of eight passed. From each trace: `goto(link)` returns at the load event after 1.2 s, then
"You'll join as" shows after 2.9 to 3.6 s, median 3.0 s, of its 5 s. In one, the page's own console
says "requests now go over WebRTC" 2.2 s after the load, and the line shows 0.75 s after that: the
WebRTC connection through the discovery is most of it. The core gives no STUN server here
(`webrtc.stun_servers` is empty), so gathering waits on no network. So the 5 s holds about 1.7 times
what the step takes alone, and the full tier's load has run past it five times. **Proposed to the
owner (2026-12-29):** the first sight of the join page waits 30 s, as `openTogetherHere`'s first
sight of the bar does (a longer timeout, so the owner's say); and, apart from that, timing the 2.2 s
connection's parts (locating, gathering, DTLS, the channel) in the client to find why loopback takes
that long.

**Timed again 2026-12-29 (the connection's parts, the owner's go):** temporary steps in the client,
six runs alone in Firefox, all passing. The WebRTC connection is not the wait: from the offer sent to
the core holding the connection takes 10 to 80 ms, gathering about 2 ms, and locating the link's core
about 30 ms. The first offer goes out 3.2 to 3.4 s after the join page's navigation, because the
loader's code starts about 3.1 s in. The page's resource timings show its code arriving in waves at
about 0, 1.0, 2.2, 3.2 and 4.2 s, one wave per level of lazily imported code, each fetch itself
instant: each level waits 1 s before it is fetched. The cause, read in the worker: the page is
controlled by the service worker after its reload, and `fetchedForClient` (`sw.ts`) asks the page
for its path (`carryingPageFor`, the default `pathQueryWaitMs` of 1000 ms in `rtc-media.ts`) before
it fetches from the discovery. A loader still booting has no listener to answer, so every wave of
its own code waits the whole second unanswered, then is fetched from the discovery. The 30 s first
sight is committed (`test(e2e): the join page's first sight waits 30 s, as the bar's does`); the fix
in the worker is proposed to the owner.

**Fixed 2026-12-29 (the worker, the owner's go)** (`fix(web): the service worker takes a booting
page's code from the discovery at once, never waiting on a path it cannot say`): a client's file
goes through the page only when it has said it carries its path; one that has not is fetched from
the discovery at once, and only a file the discovery has not waits on the patient question. Alone in
Firefox, six of six joins showed "You'll join as" within a temporary 1.5 s limit (about 3 s before).
Removed once it has not recurred in a week.

**Read 2026-12-21:** alone it passed three runs of three (`--repeat-each 3`), each about 25 s, so the
join page is slow to draw through the discovery and has 5 s under the full tier's load.

**Next step:** if it recurs, time what the guest's page waits on before the join page (locating the
link's core, then the WebRTC connection) and propose a fix to the slowest; a longer timeout only
with the owner's say.

### F14 — `TestAnswer_TellsAConnectionPastItsNetworksShareWhy` (internal/core/rtcapi): a send that met the closed channel failed the test

**Seen as:** `client.go:256: send a request: stream closed`

**Occurrences:**
- 2026-12-21 15:40 UTC, the lead's `make check` (the Stop hook) on main, after the F13 fix; nothing
  in the change touches `rtcapi`.

**Read 2026-12-21 (the code):** the test client's `Begin` sends as the channel opens, and lets a
send that meets the channel closed pass, since the core closes a channel past its limit as it
opens and the test reads that by `IsClosedWithin`. It let only `io.ErrClosedPipe` pass; the same
close can come back as pion/sctp's `ErrStreamClosed` ("stream closed"), by which side of the close
the send lands on.

**Fixed 2026-12-21** (`test(rtcapi): a request sent onto a channel the core closes as it opens is
read by its close, whatever the send's error`): a failed send is held, and fails the test only
where the channel was never closed by the test's end. Removed once it has not recurred in a week.

### F13 — `TestListenForHTTPS_TakesTheAwayPortBesideTheHTTPSPort` (cmd/orpheum): the away port taken before it is listened on

**Seen as:** `away_port_test.go:34: listen for HTTPS from away on 127.0.0.1:<port>: ... bind:
address already in use`

**Occurrences:**
- 2026-12-21 15:28 UTC, the lead's `make check` (the Stop hook) on main, after the D776 locate and
  fingerprint fix; nothing in that change touches `cmd/orpheum`.

**Read 2026-12-21 (the code):** the test listens on `127.0.0.1:0` to find a free port, closes that
listener, then has `listenForHTTPS` listen on the freed port as the away port. It runs
`t.Parallel()`, beside the package's other listening tests and every other package's: between the
close and the listen, anything binding an ephemeral port can be handed the same one.

**Fixed 2026-12-21** (`test(cmd): the away port's test reads back the port the kernel chose, so no
other test can take it first`): the away listen is `127.0.0.1:0` too, its port read back from the
joined listener `listenForHTTPS` returns; the assertions are unchanged. Removed once it has not
recurred in a week.

### F12 — `TestLookAtFields_LooksAtFiftyPicturesAtTheProbesFivePlaces` (internal/node/probe): the five places out of order under load

**Seen as:** `TestLookAtFields_LooksAtFiftyPicturesAtTheProbesFivePlaces`, failing with the places
come back in another order (90 first)

**Occurrences:**
- 2026-12-21 ~12:00 UTC, the Together guest agent's `make check` in its worktree, other runs
  queued beside it; the test took 29 s there, and passed alone in 0.06 s. The failed log's lines
  were not kept, and the gate was re-run blind (against rule 3).

**Next step:** read whether the five looks run concurrently and their results are gathered in the
order they finish rather than the order asked; if so the code, not the test, is wrong, and the fix
gathers them by place.

### F10 — `navigation-rail.browser.test.tsx`, "opens on the place the person is at and closes at Escape", in Firefox

**Seen as:** `navigation-rail.browser.test.tsx:725:63`, `expect(document.activeElement?.matches(":focus-visible")).toBe(true)`
received false

The rail closed at Escape and focus was back on "first", but Firefox did not count it as
`:focus-visible`. The first of a Firefox pair first seen beside F7 (app.test.tsx's cascade, fixed
2026-12-31), kept this time.

**Occurrences:**
- 2026-12-21 09:36 UTC, the D775 agent's `make check` in its worktree (the browser steps), after the
  run before it had hit F9; the file passed three runs alone in Firefox, 19 tests each.
- 2026-12-21 13:52 UTC, the lead's end-of-turn browser steps on main (line 736 now, the same
  assertion), with the D776 web agent working in its worktree; 830 of 831 browser tests passed, and
  the file passed alone in Firefox at once after, 20 tests.
- 2026-12-21 14:21 UTC, the lead's end-of-turn browser steps on main again, line 736, two agents
  working in their worktrees.
- 2026-12-25 09:22 UTC, the lead's end-of-turn browser steps on main, no agent running; 920 of 921
  browser tests passed. The message said `the frame has the window's focus: false`, which settles
  the suspected cause below.

**Suspected cause:** the panel gives focus back at Escape with the browser's own rule
(`focusWithTheBrowsersRing`), so the ring is Firefox's to draw, and Firefox draws none in a frame
that lost the window's focus to another page opening mid-run (idiosyncrasies.md, "A page opening in
Firefox takes the focus from the test frame opened before it"). The assertion's message now says
whether the frame had the window's focus (`document.hasFocus()`), which the next failure settles.
If it did not, the fix the idiosyncrasy's entry names is `television-arrival-ring`'s: read the
focus call's options rather than the ring, which changes what the test asserts and is the owner's
to allow (AGENTS.md rule 5).

**Fixed 2026-12-25** (`test(web): the rail's Escape is read by the ring it asks for, not the one
Firefox draws`), with the owner's leave (rule 5): the test reads Escape's focus call, `focusVisible:
true` asked, as `television-arrival-ring` does.
