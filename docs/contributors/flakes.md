> **ABOUTME:** The register of flaky tests (D765): each test seen to fail and then pass with nothing
> changed, what is known of why, and the next step to take when it fails again.

# Flaky tests

A flaky test is fixed or deleted, never retried in CI ([testing.md](standards/testing.md)). But a
flake seldom repeats on demand, so one occurrence is rarely enough to fix it. This register gathers
the evidence until it is (D765): each time a listed flake fails, the occurrence is added to its
entry and its next step is taken, until the cause is known and a lasting fix lands. The fix's
commit removes the entry.

**Enforced by:** `quiet_gate.py` reads each entry's **Seen as** and, when a failed gate's output
holds one, names the entry under the failure (`known_flakes.py`;
`test_a_failure_holding_a_known_flakes_signature_names_its_entry`).

## When a test fails and then passes alone

1. **Listed here:** add the occurrence to its entry: the date, the gate or command, what ran beside
   it (`python3 scripts/gate_lock.py --held`, the load), and the failed log's lines (`<target>.failed.log`
   under the git directory keeps them until the next failure). Then take its **Next step**, write
   what it showed, and set the step after it.
2. **Not listed:** add an entry, F and the next number, with what it failed with, a **Seen as**
   string that is in the failure and in no passing run, and a first next step.
3. **Never** re-run the gate blind in the hope it passes: the run that failed is the evidence.

## Entries

### F1 — `play-group-session.test.tsx`: an EnvironmentTeardownError under load

**Seen as:** `Closing rpc while "onUserConsoleLog" was pending`

All its tests pass; vitest fails the run on an unhandled error as the file's worker closes, while
a console write is still being sent to the main process. The file prints nothing of its own, so the
write is the code under test's or React's.

**Occurrences:**
- 2026-12-19, an agent's `make check` on the UI revamp's slice 5; passed alone and on re-run.
- 2026-12-20 15:08 UTC, `make check-turn` while another test run held the CPUs; all 14 tests passed
  alone.

**Next step:** run the file with `--reporter=verbose --silent=false` under load (two web test runs
at once) and find what logs as it ends; then whether a timer or a socket of the session outlives
the test's teardown.

### F2 — `play-castee-overlay.test.tsx`: a `settleUntil` timed out under load

**Seen as:** `settleUntil: this never held within about 12 s: () => sockets.session.heard.at(-1)?.["command"] === "seek"`,
in "on a computer or a device on its side, draws the remote's pad under the castee's key frame…".

**Occurrences:**
- 2026-12-20, a web test run under load during the dependency graph's batch; passed alone.
- 2026-12-22 04:09 UTC, `make spot` on the storage-key constants' rename (identifiers only, none in
  this test's path), load average 19; the seek command was never heard within 12 s.
- 2026-12-23 06:21 UTC, `make spot` at the commit of the talking face over the upright picture, in
  "held upright, draws the remote's pad…", three agents' worktrees running tests beside it; the file
  passed alone at once after, 2 tests.
- 2026-12-24 about 09:30 UTC, `make spot` in the agent worktree of the two confirms moved onto
  ConfirmDialog (none in this test's path), other worktrees' runs beside it; passed alone and in
  every later spot. Four times now: the next step is owed.

**Next step:** find why the pad's seek reaches the session socket more than 12 s late on a loaded
machine: a timer the test does not drive, or a wait the code under test guesses at.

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

### F7 — `app.test.tsx`: 25 tests time out at once under load

**Seen as:** `settleUntil: this never held within about 12 s: () => container.querySelector(".app-shell") !== null`

The first test times out at 15 s; each test after it waits out its `settleUntil` for a page that never
draws its shell, so the whole file fails together, not 25 tests each on its own.

**Occurrences:**
- 2026-12-21 ~08:00 UTC, the PiP-off agent's `make check` in its worktree, three agents' runs queued
  on the test lock and a load near 24; passed on the next run with nothing changed (re-run blind,
  against this register's rule 3). The run after it failed two Firefox browser tests instead, in
  `navigation-rail` and `player-menus`, each passing alone; their names and lines were not kept
  either.
- 2026-12-25 ~20:11 UTC, the lead's end-of-turn `make check-turn` on main, beside the post-commit
  revert-red probe (`check_revert_red.py` running vitest in `.git/revert-red/wt-1`), a load near 34
  on 12 cores; 25 of the file's 28 tests failed, "shows the screen each address names" timing out
  first. The file passed alone at once after, 28 of 28 in 19 s. The hook named F25 for it: F25's
  signature, `AssertionError: expected false to be true`, was in three of these failures too, and
  F25's entry, fixed that morning, is removed with this occurrence.

**Next step:** whether the 25 share one wait (a fake timer, a provider's first fetch) that a loaded machine
outruns. If the Firefox pair recurs, give them entries of their own.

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

**Next step:** if it recurs, read its failure screenshot (`.dev/browser-mode-results/failure-screenshots/`)
for what the waiting rail lacks; suspect a width measured before the rail's font or icons loaded
in the first mount, which the test reads at once after the five places appear.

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

**Suspected cause:** the inputmode is given back on the field's blur event, which Firefox does not
fire in a frame that lost the window's focus to another page opening mid-run (idiosyncrasies.md, "A
page opening in Firefox takes the focus from the test frame opened before it"; F10 was the same).
It passed alone at once after, 10 tests in both browsers. The assertion's message now says whether
the frame had the window's focus, which the next failure settles.

### F24 — `web/apps/web/src/input-pages.browser.test.tsx`, a test the log does not name, in revert-red's probe

**Seen as:** `Not taken as web/apps/web/src/system-address-at-home.tsx's red: apps/web/src/input-pages.browser.test.tsx failed with it reverted and did not fail when run again`

**Occurrences:**
- 2026-12-25 01:4x UTC, `make check-pr`'s check-revert-red-code, six probe trees busy at once:
  the file failed with `system-address-at-home.tsx` reverted (which no test in it reaches) and
  passed when run again, still reverted. Revert-red rightly did not take it as the file's red.

**Next step:** the probe's log keeps no failing assertion, so the test is unknown. If it recurs,
read the probe tree's vitest output before it is cleared. If it does not recur by the next two
`make check-pr` runs, remove the entry.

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

**Next step:** if it recurs, read whether the case's wait gives up before the bar's lazily loaded
code has come in on a cold first import, and let it wait for that code rather than a fixed time.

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

**Next step:** if it recurs, read whether it recurs only when revert-red's probes run beside the
browser tier; if so, propose to the owner that the tier wait for them, never a wider bound without
their say.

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

### F11 — `play-group-reports.test.tsx`, "reports a viewer's stall by the membership, and moves to the lower quality offered", in CI

**Seen as:** `settleUntil: this never held within about 12 s: () => stallReport() !== undefined`

At `play-group-reports.test.tsx:317`: the interest was heard said, the stall fired on fake time past
`stallAfterMs`, and no stall report was heard in the 12 s after. The test's two earlier waits (for the
playback's answer, then for the interest) were each added after a busy machine outran the one before
(`test(web): a viewer's stall is fired once its playback's watch is there, and the start's report
moves nothing`), so a third timing guess would be blind: whether the stall's watch is attached by the
time the interest is said is the code's to answer.

**Occurrences:**
- 2026-12-21 03:44 UTC, GitHub CI's `web` job on the push of `docs(research): check-pr's verdicts on
  the D766 batch, needed or tossed`; the one failure of 5467 tests. The same commit's nightly
  `check-everything`, at 09:11 UTC, passed it.
- 2026-12-21, about 18:00 UTC, the D780 build agent's `make spot` in its worktree, under load (two
  more test runs waited on the lock): a timeout; it passed alone at once after.
- 2026-12-21, about 19:20 UTC, the lead's `make check-pr` on main, in revert-red's probe of
  `focus-run.ts` in `.git/revert-red/wt-4` with nothing reverted, five probe worktrees running at
  once. The same timeout at `play-group-reports.test.tsx:317`; the run's output beside it held a
  `rate_limited` problem from `problem-report-send.ts:42`, which may be another test's.
- 2026-12-21, about 21:25 UTC, the lead's pre-commit `make spot` on main (vitest related, 100
  files, 59 s), a documentation agent working in its worktree beside it. The same timeout at line
  317; the file passed alone at once after, 5 tests. The spot of the commit's retry, minutes later,
  failed it the same way.
- 2026-12-22, an agent's pre-commit `make spot` in its worktree on the D787 build, another agent's
  test run beside it: a failure in the file, which test not reported; it passed alone and on the
  commit's retry. Beside it again another web test run, as the next step's suspect has it.
- 2026-12-23, about 21:10 UTC, the lead's `make check` on main (the whole web unit suite), the
  test lock held by it alone, no agent and no other web test run beside it, the machine's load at
  19.6 (other sandboxes' work); line 373 now, the same wait for the stall's report. The first with
  no other vitest run beside it: what the runs share is less likely the cause than load as such.
- 2026-12-25, the lead's pre-commit `make spot` on main (the Controllers seen commit), no agent
  running; the same wait for the stall's report timed out.

**Read 2026-12-21 (the code):** the two are one step: `PlaybackSession.attachOn` makes the reports
(`reportsOf` → `startPlayReports` → `watchStalls`) and then says the interest (`sayInterest`), in one
synchronous call, so once the interest is heard the watch is there. The test's wait is sound; the
loss is after it. Three places can lose the stall, none yet shown: the stall's report waits while
another is in flight (`PlayReporter.flush`'s `isSending`, sent when that one settles) or is dropped
while held (`isHeld`, a Leave's `hold()`); a `pause` or `seeking` between the test's `waiting` and
the stall's timer settles it (`waitsWhilePlaying`); or the playback is attached again after the
interest, the stall fired at the watch being stopped. The file passed three runs of three alone.

**Tried 2026-12-21, about 19:35 UTC:** eight runs of the file alone with every core held busy by
spinning shells: eight passed. CPU load alone does not bring it back; each failure so far came with
other web test runs beside it (spot's, revert-red's probes), so what they share (the vitest pool,
the fake server's rate limit, which the `rate_limited` beside the last one hints at) is the next
suspect.

**Next step:** run the file under load (two web test runs at once) until it fails, with the count of
`attachOn` calls and of reports in flight when the stall fires logged; that names which of the three
it is.

### F10 — `navigation-rail.browser.test.tsx`, "opens on the place the person is at and closes at Escape", in Firefox

**Seen as:** `navigation-rail.browser.test.tsx:725:63`, `expect(document.activeElement?.matches(":focus-visible")).toBe(true)`
received false

The rail closed at Escape and focus was back on "first", but Firefox did not count it as
`:focus-visible`. The first of F7's Firefox pair, kept this time.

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
