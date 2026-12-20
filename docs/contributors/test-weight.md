> **ABOUTME:** How the gates and test tiers get slower without anyone deciding they should: each
> mechanism we have found, how it crept in, how it was found and fixed, and the warning signs to
> look for, so the next slowdown is recognised early rather than measured after it hurts.

# How the tests get heavier

A test run rarely slows by one large step. It slows by many small ones, each reasonable when it
was added: a realistic timer, a bigger fixture, a check that runs "just in case". No single commit
looks guilty, and the budget is only noticed when it is broken. On 2026-10-08 check-pr took 349 s
against its 300 s budget. The test audit
([design/research/test-audit-2026-10-08.md](design/research/test-audit-2026-10-08.md)) found that
most of the time went to **waiting and regenerating, not testing**. The mechanisms below are what
it found. Add a new entry when a new one turns up, in the commit that fixes it.

Each entry says: the **mechanism**, the **instance** we found, **why it was invisible**, the
**fix**, and the **warning sign**.

## Every run keeps its timings

Expect the tests to grow heavier and slower over time. So every run records where its time went,
cheaply and always, and a run found slow is explained from what it already wrote, never by running
it again to profile it (the owner, 2026-10-20). A new suite or tier keeps its timings from the
start.

- **Every suite** keeps its last 20 passes in `.dev/test-timings/<suite>/`, one shape for all
  (`web/e2e/test-timings.ts`): `browser` and `acceptance` each test's time and each step's (a
  navigation, a click, an `expect`'s wait, a `test.step`; `web/e2e/timings.ts`); `vitest` and
  `vitest-browser` each test's and each file's, its loading apart (`web/e2e/vitest-timings.ts`);
  `go`, `go-dev` and `go-integration` each test's and package's, from `go test -json`, which
  `scripts/go_test_timings.py` turns back into go test's own text. check-pr's own tree links the
  directory, so its runs are kept too.
- `python3 scripts/test_timings.py [--suite go]` lists a suite's latest pass's slowest tests and
  files against their median over the passes before, with each test's longest steps; `--list`
  names the suites kept.
- **check-pr** prints each step's time, and revert-red each file's.

The first reading (2026-10-20) found each claim waiting about 10 s on the core's constant
`pendingEvery`, mechanism 1 below in the browser tier: it became the setting
`discoveryPendingCheckEverySeconds`, which the tier sets to 1 s.

## The mechanisms

### 1. A production timer in a test's config, behind a start-up race

- **Mechanism:** a test uses a realistic interval (a status tick, a retry, a poll). Normally
  nothing waits for it. But a race at start-up makes the first attempt fail, so every test waits
  one full interval.
- **Instance:** `cmd/orpheum`'s `testConfig` set the node's status tick to 10 s. The node's first
  hello beat the core's socket, so it waited for the next tick. Seven tests took about 10 s each,
  and the package took 17 s instead of 5 s. The browser tier's server had already fixed the same
  race by starting the node once the core answered (`web/e2e/server.ts`). The Go helpers never
  got the same fix.
- **Why it was invisible:** the tests ran in parallel, so the package cost about 10 s, not 70.
  It also varied with scheduling: one integration test measured 5.5 s, 7.1 s and 17.7 s.
- **Fix:** a 1 s tick in the tests' config (`cmd/orpheum/serve_test.go`).
- **Warning sign:** a test whose time is close to a round number in the config (10 s, 30 s, 60 s),
  or whose time varies widely between runs. Its CPU time is far below its wall time:
  0.87 s of CPU over 10.15 s.
- **When fixing a race, fix every copy:** grep for the other places that start the same pieces.

### 2. Deterministic fixtures regenerated on every run

- **Mechanism:** a fixture is made from fixed inputs, so it comes out the same every run, but it
  is remade each time. Each new test that needs more realism (1080p, a longer film, a new
  codec) adds seconds to every run.
- **Instance:** the browser tier encoded two 90 s 1080p timing films, about 20 s of FFmpeg each,
  one after the other, before any test ran.
- **Why it was invisible:** the time sat in global setup, which reports no test durations. Only
  the gaps between log timestamps showed it.
- **Fix:** films are kept in `.dev/browser-films/`, keyed by FFmpeg's version and the arguments
  (`web/e2e/film-cache.ts`). Films the cache lacks are made at the same time. The Go tests' media
  (the integration tier's films, images and the M2 fixture tree) are kept the same way, in the user's
  cache directory under `orpheum/test-media`, through `testutil.GenerateMedia` and
  `testutil.GenerateImage` (`internal/testutil/media.go`). In two pairs of runs on a shared machine
  (2026-10-28), the integration tier's FFmpeg packages took 27.6 s and 38.9 s of package time with
  the cache warm against 47.1 s and 79.8 s cold, and 16.0 s and 27.5 s of wall time against 20.1 s
  and 44.7 s. Most packages fell to about a third of their cold time or less; execx and cmd/orpheum,
  whose time is mostly the node's own runs, fell less.
- **Warning sign:** a gap between "starting" and the first test in a tier's log. A setup whose
  outputs never change.

### 3. Shared setup reused by a run that needs only part of it

- **Mechanism:** a new suite calls an existing setup to get a server, and inherits everything
  that setup makes for other suites.
- **Instance:** the home acceptance called the browser tier's `startServer`, so it made the four
  spec films again, about 35 s of check-pr's serial path. Then it played only its own film.
- **Why it was invisible:** it looked like reuse, and reuse looks right.
- **Fix:** `startServer`'s `shouldMakeSpecFilms`, false for the acceptance.
- **Warning sign:** a setup function whose caller uses a small part of what it builds.

### 4. A tier defined as "everything, with a tag"

- **Mechanism:** a build tag adds a few tests, but the tier runs the whole suite with the tag
  set. The tier's cost then grows with the unit suite, not with its own tests. It runs uncached
  too, because a fresh run is its point.
- **Instance:** `make test-integration` ran `go test -tags integration -count=1 ./...`: 14 tagged
  tests, plus 1,167 tests that `make check` had already passed on the same code. That took 38 s,
  against 20 s for the 14 alone, and it took CPU from the timing-sensitive browser tier beside it.
- **Why it was invisible:** the command reads naturally, and the dev tier had already been fixed
  the same way (`DEV_ONLY_TESTS`, 2026-10-06), without anyone noticing the integration tier had
  the same shape.
- **Fix:** the tier runs only the tests in tagged files, by name, and fails if it finds none.
- **Warning sign:** `-tags X ./...` anywhere. Ask which tests only the tag builds.

### 5. A per-file cost that multiplies by the batch's size

- **Mechanism:** a branch gate does something per changed file, and each "something" is the
  whole suite. The cost is files × suite, so it grows with both, and most with a large batch.
- **Instance:** revert-red tried each changed TypeScript file against the whole web suite. That
  took about 54 s for 5 files, and was the step that pushed a 17-file batch to 349 s. Go files
  already started with their own package.
- **Why it was invisible:** small batches stayed within budget. The overrun showed only on a
  large batch, and looked like a one-off.
- **Fix:** a TypeScript file is tried first on the tests that import it (`vitest related`). Only
  one that survives widens to the whole suite.
- **Warning sign:** check-pr's time tracking the number of changed files rather than what
  changed.
- **A limit to know:** a barrel module widens "related". Everything that imports the SDK's
  `index.ts` is related to every SDK file: 65 of 95 test files for one of them.

### 6. Unconditional steps in the fast gate

- **Mechanism:** each step added to `make check` runs on every turn, whatever changed. Go's test
  cache hides this for Go. Steps without a cache pay in full every time.
- **Instance:** the web tests (35 s under load), the web dependency rules (13 s) and the gate
  scripts' tests (11 s) ran on Go-only turns, competing for CPU with the Go steps that had
  actually changed.
- **Why it was invisible:** the steps run in parallel, so each looked cheap on its own. The cost
  showed up as contention: everything else was slower.
- **Fix:** `scripts/area_stamp.py` skips a step when nothing it reads has changed since it last
  passed. An unchanged `make check` went from 36 s to 17 s.
- **Warning sign:** a new step in `check-parallel` without a cache. When adding one, say what it
  reads.

### 7. Waiting on a machine-wide lock

- **Mechanism:** a tool takes one lock for the whole machine. Two runs that look parallel queue
  behind each other, and the wait shows up as the step's own time.
- **Instance:** golangci-lint's lock. The speculative-API lint ran its two platforms one after the
  other, each behind `make check`'s `go-lint`, and took 36 s after a Go change. On its own it
  takes about 1.5 s.
- **Why it was invisible:** run alone, the step was fast. It was slow only inside the gate.
- **Fix:** the platforms run at the same time with `--allow-parallel-runners`, each on a
  `GOLANGCI_LINT_CACHE` of its own.
- **Warning sign:** a step much slower in the gate than alone. "Waiting for lock", or
  `--allow-serial-runners`, in a recipe.

### 8. Real time spent reaching a timeout

- **Mechanism:** a test reaches a time-based state (a stall, a retry, an expiry) by sleeping for
  real. Each new test of a timeout adds its full length.
- **Instance:** two web tests slept 1.05 s to reach a stall. `request-wait`'s fake timers moved
  forward in real 20 ms steps (`shouldAdvanceTime` defaults to that).
- **Why it was invisible:** a second per test does not show in a 35 s suite.
- **Fix:** fake timers advanced by the test; `advanceTimeDelta: 1`. Rule 16 already forbade the
  real clock; these slipped past review.
- **Warning sign:** `setTimeout` inside `await new Promise` in a test, `time.Sleep` outside a
  bounded poll, `shouldAdvanceTime` without `advanceTimeDelta`.

### 9. A change that cannot affect the code paying for the code's tests

- **Mechanism:** a gate classifies changes too coarsely, so a change that cannot alter what a
  test sees still runs the tests.
- **Instance:** a commit of documentation alone ran the whole `make check` in the pre-commit
  hook. check-pr ran its integration tier and uncached lint for it. The Stop hook already ran only
  the docs check, but only for `docs/`, so a package README ran everything.
- **Why it was invisible:** each tool decided for itself, and only one of them had been taught.
- **Fix:** `scripts/documentation_only.py` is the one definition (`docs/` and any Markdown file).
  Both hooks and check-pr use it, and `make check-documentation` (about 2 s) runs only what reads
  the docs (the owner, 2026-10-08).
- **Warning sign:** a classification written in more than one place, such as a hook's
  `startswith("docs/")`.

### 10. A page's first render, under the gate's contention, nearing vitest's 5 s limit

- **Mechanism:** `make check` runs the Go tests, golangci-lint and the web checks at once, the web
  typecheck, ESLint, the format check and vitest's own workers together (`check-web`'s `-j5`), on
  the same CPUs. A test that renders a whole page with React in happy-dom is slowed far more than
  the CPUs' share suggests, and vitest's default `testTimeout` of 5 s is the same alone or under
  load.
- **Instance:** `roles-section.test.tsx`'s first test, which renders the whole People page, timed
  out at 5.1 and 5.6 s in two gate runs on 2026-10-12, and passed when the commit was retried. Alone
  it takes 0.2 s; in a web-only run no test passed 1.3 s. In the same gate runs, the first test of
  `together-viewer.test.tsx` took 3.6 s, of `watch-together.test.tsx` 3.0 s, and of
  `screen-refusals.test.tsx` 2.8 s: about 25 times slower than alone.
- **Why it was invisible:** it fails only when the gate's steps overlap and the machine is busy,
  such as when staging is encoding a film beside the gate, and a retry passes.
- **Fix:** `testTimeout: 15_000` in `web/vitest.config.ts`, about three times the worst seen
  under the gate; a test that hangs still fails (the owner, 2026-10-12: *"Make the gate edits."*).
  Fewer vitest workers while the other checks run was the other way, and would slow every run.
- **Warning sign:** a web test that fails with "Test timed out in 5000ms" and passes alone; first
  tests of a file at 2 s or more in the gate's verbose log.

### 11. A fallback that widens to everything rather than to what a change can reach

- **Mechanism:** when a narrow run cannot settle a question, a gate falls back to the whole suite,
  though a change can reach only the code that imports it and the tests that read sources by path.
- **Instances** (check-pr's timings, 2026-10-13, 2,498 s against 300):
  - revert-red widened a Go file that survived its own package to `go test ./...`, and again with
    the dev tag, 55 s each; two of them were `doc.go` files no test could notice, 211 s;
  - it widened a TypeScript file that survived its importers' tests to the whole web suite, 69 s,
    which can add only the tests that read sources by path;
  - it probed the generated `api.ts`, types alone, by its importers' tests, nearly the whole suite;
  - `make check` ran the whole web suite, 60 to 125 s, for any change under `web/`;
  - the one browser run with every changed stylesheet reverted failed in 5 s for a reason nothing
    kept, and each of 13 sheets then took a 160 s run of its own.
- **Why it was invisible:** each fallback was correct, and each was cheap when it was written; the
  per-probe timings (`.git/revert-red/last-timings`) first showed where the time went.
- **Fix** (the owner, 2026-10-13: *"Our tests should be intelligent enough and compartmentalized
  enough that we can test only the parts actually affected by a change"*):
  `scripts/revert_red_dependents.py` gives a Go file's dependents (from `go list -test` under both
  tag sets) and the tests that read sources; `scripts/web_tests.py` runs `vitest related` over the
  files changed since the web tests' last pass (since 2026-11-21, the tests the changes reach by name:
  entry 38); a package clause with comments is cosmetic; `api.ts`
  goes to the type check; `scripts/revert_red_stylesheets.py` settles stylesheets by halves and
  prints a failing run's last lines.
- **Warning sign:** a run kind named "whole suite" in revert-red's timings summary; a one-file change
  whose `make check` runs more than its importers' tests.

### 12. Every browser test run for a stylesheet only some of them show

- **Mechanism:** a stylesheet's revert was checked by the whole browser tier, both browsers, every
  spec, though a rule can only style a page that holds what its selector names, and most sheets
  style screens only some tests open. Imports cannot narrow it: every spec loads the whole client.
- **Instances** (check-pr's timings, 2026-10-13): the browser run with a batch's two changed
  stylesheets reverted took 429 s of revert-red's 431, beside the other probes; alone it takes about
  160 s.
- **Why it was invisible:** the whole tier was the only unit a browser run had.
- **Fix** (the owner, 2026-10-13, choosing a recorded map over excusing device-checked sheets):
  check-pr's full browser run records what every test's pages held, in both browsers
  (`web/e2e/browser-map.ts`), stamped with the commit only when every test passed on a clean tree.
  `scripts/browser_map.py` takes a changed sheet's rules apart, as sequences so a reorder counts, and
  a test is reached only if its pages held every token of a changed selector; revert-red then runs a
  sheet's revert in only those tests (`ORPHEUM_E2E_ONLY`), and in none when none is reached, which
  settles it as a run that turned nothing red would. Anything it cannot narrow (`:root`, `*`,
  `@keyframes`, `@font-face`, nesting, escapes) reaches every test, as does a missing or stale map.
  On the map of 2026-10-13, ten of the 33 sheets reach no test at all and most reach under half.
- **Warning sign:** revert-red's timings show a stylesheet's browser run with no `ORPHEUM_E2E_ONLY`
  while `.dev/browser-map/complete` names the commit checked; or `make test-browser` leaves no
  `complete` after a passing run.

### 13. A randomized test's seeds, raised to hunt and left raised

- **Mechanism:** a randomized test finds more the more seeds it runs, so a hunt raises its count;
  each seed costs a whole walk, and a count left raised is paid by every run after.
- **Instance:** identify's `TestPass_OverRandomLibrariesAgainWritesNothingAndMakesNoTitleEachPass`
  (2026-10-16) walks a random library through five scans per seed: 60 seeds per library kind took
  61 s, and found five faults that 6 did not; the suite runs 4 per kind, about 5 s.
- **Why it was invisible:** a seed count is a constant, which reads as cheap.
- **Fix:** the suite keeps the small count; a hunt raises it by hand
  (`for seed := range uint64(60)`), turns what it finds into a named test, and lowers it again in
  the same change.
- **Warning sign:** the identify package's test time grows by seconds in a commit that only
  changes a seed count.

### 14. A probe's browser run in the cheap tier, hanging for its whole timeout

- **Mechanism:** revert-red tried the browser tier last for each TypeScript file its unit tests did
  not notice, in check-pr's code tier, one browser run at a time. A file whose revert made the
  browser tests hang (the loader, the service worker) ran every test to its two-minute timeout,
  past the probe's own fifteen, while the cheap probes queued behind the browser lock. The timeout
  then raised out of the probe pool, ended every probe and named no file, and left the run's core,
  node and browsers running.
- **Instance** (check-pr over the D308 batch, 2026-10-17): 1632 s of revert-red ended in a
  traceback; the next run's `sw.ts` probe sat at 655 s of its browser run.
- **Why it was invisible:** a probe's runs are one row in the timings, and a run that never ends
  writes none.
- **Fix** (the owner, 2026-10-17: cheap tests first, no expensive test blocks a cheap one, fail
  fast on piecework, run to completion on the final run): the code tier takes only the cheap runs,
  and a file they leave green owes its browser run (`BROWSER_OWED`) to the last tier, after
  check-pr's own browser run. There it runs first in only the tests that loaded a chunk holding it
  (the browser map's scripts, `scripts/browser_map.py`), then, if none turned red, in every test,
  so the map never decides a green. Each browser run stops at its first failure
  (`--max-failures=1`), so a hang costs one test's timeout; a run past the probe's timeout is
  `TIMED_OUT`, a failure that settles nothing; and a probe's run is a process group of its own,
  ended whole (`scripts/revert_red_run.py`). The service worker's loader logic has unit tests
  (`sw.test.ts`), so its revert is red without a browser. A file a `Refactor-Only:` or ticked
  `Verified-By:` claim covers owes no browser run, since red or green the claim passes it; and a
  file the map narrows to more than half the tests skips the narrowed run, which a green revert
  pays on top of the whole one (`client-main.tsx` at nas.10: 441 s narrowed, then 448 s whole, then
  settled by its `Refactor-Only:`).
- **Warning sign:** a "browser tier" row in revert-red-code's timings; a `BROWSER_OWED` list that
  grows from batch to batch (a file only a browser can check is the expensive kind); a browser
  probe whose time is near its timeout.

### 15. The race detector on every core at once

- **Mechanism:** `go test -race ./...` runs as many package binaries as there are cores, and each
  runs its own tests in parallel under the race detector's five-to-tenfold cost. The packages
  starve each other, so a slow package passes go test's ten-minute default and a test with its own
  deadline misses it, though neither is slow alone.
- **Instance** (the first `make check-everything`, 2026-10-17): identify's tests ran past ten
  minutes and a `TestBackupInto` test passed its deadline; both pass alone under `-race`.
- **Why it was invisible:** the race run had been `make test-all`'s alone, run by hand on an idle
  machine; the nightly is its first regular caller.
- **Fix:** check-everything runs half the cores' packages at a time (`-p`) with a thirty-minute
  timeout, which bounds a hang and leaves room for one under contention (principles §24:
  parallelize only where it gains and starves nothing).
- **Warning sign:** a nightly race failure that is a timeout or a missed deadline rather than a
  race report; the race step's time growing faster than the suite.

### 16. check-pr's whole steps, whatever changed

- **Mechanism:** the integration tier, the uncached lint and the browser tier ran whole on every
  branch, so a change to one handler paid for every package's FFmpeg tests, every file's
  type-aware lint and every browser test.
- **Instance** (check-pr at nas.10, 2026-10-17): 41 s, 132 s and 396 s, for a batch whose Go
  changed in one package.
- **Why it was invisible:** each step was skipped for documentation alone, which read as narrowed.
- **Fix** (the owner: "check-pr only checks what is actually possible to break based on the changes
  made"): `scripts/impact.py` scopes each to what the change reaches: the integration packages
  whose tests build a changed package; the changed web files and what uses an export whose
  declared type changed, followed by name (`scripts/web_lint_reach.cjs`; until `isolatedDeclarations`,
  2026-11-21, every file importing a changed one, by dependency-cruiser); the browser tests that loaded a chunk holding a changed client source, by the
  last complete browser map, read from the map's own commit, with the tests whose pages drew what
  a changed stylesheet's rules select, and each changed spec whole. What it cannot place runs
  whole, and `make check-everything` runs all three whole each night.
- **Warning sign:** check-pr's steps log "may reach any" or "cannot place" for a change that
  touched one package; a browser map whose `complete` commit falls far behind HEAD (only whole runs
  renew it).

### 17. Every browser test for a change of types alone

- **Mechanism:** a TypeScript file whose change was types alone is in no chunk the browser map
  records, since compiling erases it, so both revert-red's browser run and check-pr's browser step
  could not narrow it and ran every test, though the browser runs the same JavaScript either way.
- **Instance** (2026-10-18): the SDK's generated `gen/api.ts`, given one optional field, took 507 s
  of revert-red's 620 s in the browser tier, and check-pr's browser step ran whole for it.
- **Why it was invisible:** "in no chunk the map can narrow to" read as the map's doubt, and the
  safe answer to a doubt is every test.
- **Fix:** `scripts/emitted_js.py` compiles both versions alone with TypeScript's `transpileModule`
  (the web code is `isolatedModules`, so a file's JavaScript depends on its text alone); a file
  that compiles to the same JavaScript takes no browser run in revert-red and reaches no test in
  `impact.py`. Any doubt (a parse error, no node) answers "different".
- **Warning sign:** a browser-tier row in revert-red's timings for a `gen/` or `types.ts` file; a
  check-pr browser step that "cannot place" a file of types.

### 18. Fixed waits in the browser tier, and one server for every test

- **Mechanism:** each of through-discovery's tests started a discovery and claimed the core again,
  ten claims a run, each waiting on the core's 10 s looks; two tests slept fixed seconds for voice;
  and the whole tier ran on one worker over one shared server, because two timed tests needed the
  machine alone and one of them needed to be the first to play its film.
- **Instance** (the browser test audit, 2026-10-18): through-discovery took 272 s of the tier's
  444 s; the tier had 43 tests, two of them timing-sensitive by nature.
- **Why it was invisible:** a claim's wait is inside a poll, and a test's time reads as its work.
- **Fix:** a newly claimed core dials its signalling connection at once; the plain
  discovery's tests share one claim (their spec's `beforeAll`); voice heard is waited for
  (`expectHeard`). The tests tagged `@timing` (`only-these-tests.ts`) run in a second pass of
  `make browser-tier`, one worker and a fresh server; the rest run first on two workers, each over a
  server of its own (the `server` fixture, `browser-map.ts`). The whole tier went from 444 s to 305 s,
  with the build. More workers did not pay: each server makes the same films' chunks beside the
  others, and four failed three tests by their waits.
- **Warning sign:** a browser test whose time is mostly a poll's; a test that passes alone and fails
  in the first pass (it depends on what ran before it on its server); a new `waitForTimeout`.

### 19. A stylesheet's check in the browser tier, behind a server and a sign-in

- **Mechanism:** a layout only a real engine computes (a logo's box, a tray's corner, a row's
  alignment) was checked by a browser test that started a server, signed in and navigated to draw
  one component; and revert-red could only settle a stylesheet with a browser-tier run, in its
  last, slowest part.
- **Instance** (2026-10-18): the shell's three layout tests took 1.5–5.5 s each per browser; the
  same checks in vitest's browser mode take about 0.1 s, past a fixed 9 s to start both browsers.
- **Why it was invisible:** happy-dom draws no layout, so the browser tier looked like the only
  place such a check could live.
- **Fix:** `*.browser.test.tsx` runs a component alone in Chromium and Firefox with no server
  (`web/vitest.browser.config.ts`, `make web-test-browser`), beside the other web checks in `make
  check` and only when `web/` changed since it passed. Revert-red tries a file's browser-mode tests
  (`vitest related`, which follows stylesheet imports) among its cheap runs, so a stylesheet's red
  is found in seconds and only a sheet they leave green owes a browser-tier run. The browser tier
  keeps what needs the server, the loader or two clients, and Firefox's WebRTC, whose ICE never
  starts inside vitest's page.
- **Warning sign:** a browser-tier test whose assertions are a layout's boxes or computed styles; a
  browser-mode test that imports a page needing the API (it belongs in the tier).

### 20. A probe's red run to its end

- **Mechanism:** a revert-red probe asks whether any test goes red, and one red answers it; but
  its runs (vitest, `go test`) ran every test after the first failure, the whole of a widely
  imported file's importers' tests.
- **Instance** (check-pr, 2026-10-20): reverting `locales/en.ts` turned five of 73 test files
  red in 34 s; stopped at its first, 6 s. Most of the batch's web probes were red, many at 40 to
  60 s, so its code part took 284 s.
- **Why it was invisible:** a red is the probe's success, so a slow red read as a check doing its
  job. The browser tier already stopped at its first failure (`--max-failures=1`); the cheap runs
  never did.
- **Fix:** every test run a probe makes stops at its first red: vitest `--bail=1`, `go test
  -failfast` (`revert_red_attempts.py`'s `FIRST_RED_VITEST`, `FIRST_RED_GO`). A green run still
  runs everything, so nothing is passed on less. Which red is met first may differ, so a file that
  both fails a test and breaks a build may be reported by either; both are covered. The spot check
  still runs to the end, to list every failure.
- **Warning sign:** a red probe whose time is close to its green suite's.

### 21. A probe tree's type check, cold every time

- **Mechanism:** revert-red's kept worktrees keep their ignored files between runs, yet the app's
  `.tsbuild` in them held no build info, so `tsc -b` there built the app from nothing. Why is not
  known: a red type check keeps its build info in the working tree, and the next run takes 5 s.
- **Instance** (check-pr, 2026-10-20): `client-main.tsx`'s type-check probe took 122 s beside
  three other trees' probes, the first tree's `web/apps/web/.tsbuild` empty; cold alone 22 s,
  warm 4 s.
- **Why it was invisible:** the probe trees are out of sight under the repository's own
  directory, and a type check is "only" its type check.
- **Fix:** each probe tree is given the working tree's `.tsbuild` outputs as it is set to the
  head (`revert_red_trees.py`'s `seed_type_builds`). `tsc -b` checks each source against the hash
  its build info records, so a stale copy costs only a rebuild of what differs, and an importer
  of a changed export still fails (measured, an SDK export renamed).
- **Warning sign:** a type-check probe slower than `npm --prefix web run typecheck` in the working
  tree after a small change.

### 22. A server that could not start, waited on for "ready"

- **Mechanism:** `startServing` waited for the server to log "ready", or for `serve` to return;
  a server whose start failed does neither, as it stays up degraded to report why, so the wait ran
  to its limit.
- **Instance** (2026-10-21): with the interest raiser wired without a part, a probe of
  `TestServe_WritesASessionsUseByTheTimeItStops` failed after 300 s, the server's own log saying
  why in its first quarter-second.
- **Why it was invisible:** it shows only when a change breaks the start, and then as one slow red
  among many.
- **Fix:** every captured log also watches for "the server could not start", and a wait for
  anything else fails at it (`cmd/orpheum/serve_test.go`'s `couldNotStart`): 0.25 s.
- **Warning sign:** a serve test red at exactly its wait's limit.

### 23. A batch's reds probed twice, and a query's callers reached last

- **Mechanism:** check-pr's revert-red probed every file of the batch again, though
  check-commit-red had already turned most of them red as each commit was made; and a generated
  query file's probe ran the store's integration tier and then every dependent package's tests,
  where the test that goes red is nearly always the one calling the query that changed.
- **Instance** (check-pr, 2026-10-21): 24 commits, 78 files, 754 s on 4 worktrees, 2921 s of
  probing; six sqlc files 110 to 291 s each, series.sql.go 148 s green in the store's tier before
  142 s of dependents found it red.
- **Why it was invisible:** a red is the probe's success, and a batch's probes are each a few
  minutes; only the summary's slowest files showed where the time went.
- **Fix:** a red revert is recorded with the file's two blobs and the git trees of what its red run
  tested, and a later probe of the same revert over the same trees takes it without running
  (`revert_red_known.py`); the nightly `make check-everything` trusts no record. A generated query
  file's probe runs first the packages that call the queries its change touched, and any other Go
  file's runs, after its own package's, the dependents that use an exported name its change touched,
  before every dependent (`revert_red_queries.py`; check-pr, later on 2026-10-21: a store file 37 s
  green in its package, then 177 s of dependents, its user's test seconds). Only a green run of all
  of them settles a green verdict.
- **Warning sign:** check-pr's revert-red over a batch whose commits each passed check-commit-red
  taking as long as it did before; a sqlc file's probe red only in "its dependents".

### 24. A helper that reconnects on every call

- **Mechanism:** `storetest.QueryRaw` opened a new SQLite pool for each query and closed it after,
  and a new modernc connection parses the whole schema (about 160 rows: tables, triggers, views)
  before its first statement: 3.4 ms of CPU against 40 µs for a query on a warm connection.
- **Instance** (audit 2026-10-25, G1): identify's tests dump every table a pass writes, table by
  table, step by step; `QueryRaw` was 40% of the package's CPU, which had grown from 6.4 s
  (2026-10-08) to 94–99 s under the full suite.
- **Why it was invisible:** the cost is per call and spread over 186 call sites, each one fast
  alone; only a profile shows the schema parse.
- **Fix:** a test's reads of one file share one connection, closed at the test's cleanup
  (`TestQueryRaw_ReadsAFileOnOneConnectionForTheWholeTest`): identify's test binary 43.6 s of CPU
  to 21.1 s.
- **Warning sign:** `_sqlite3InitCallback` or `sqlite3Prepare` high in a test package's profile.

### 25. A fixed deadline on CPU-bound work, under a loaded machine

- **Mechanism:** `TestBackupInto_CopiesWhileAWriteHoldsTheWriter` gives its backup a 5 s context:
  `VACUUM INTO` of the whole migrated schema and the copy's `integrity_check`, both CPU-bound, on
  the maintenance connection. Nothing in it waits on a lock: the write it holds is the one the
  backup must not wait for, and idle readers hold neither a lock nor a snapshot in WAL mode, so
  keeping them open (S1) cannot hold the copy or a checkpoint back.
- **Instance** (2026-10-25): it timed out once ("context deadline exceeded" after 9.5 s) in a
  whole-tree make check at a load average of about 90; it passed alone and in three package runs.
- **Why it was invisible:** the deadline is generous on an idle machine, and the failure looks like
  a lock wait, the thing the test exists to rule out.
- **Fix** (test architecture review, 2026-10-26, finding 3): raised to `testutil.ReceiveLimit`'s
  scale (a minute); a longer bound still catches a regression to a waiting backup, the thing the
  test exists to rule out.
- **Warning sign:** a backup or copy test red only in a loaded whole-tree run.

### 26. A browser walk's fixed waits, under other gates' load

- **Mechanism:** the browser-mode walks (`input-*.browser.test.tsx`) waited by deadlines set for
  an idle machine: every `expect.poll` by its own default of 1 s, a game controller's press by a
  fixed 50 ms hold that the page reads only once a frame, and the player's walk began before the
  media's failure had moved the page under it. A walk that timed out at the 15 s `testTimeout` went
  on pressing keys into the next test's page, which then saw seeks it never made.
- **Instance** (2026-10-25, the owner's queue: browser tests red when several gates run at once):
  four Firefox runs at once of the player, pages and walk files, at a load average of 40 to 75
  from the other agents' gates, failed 22 tests in 8 runs, 7 of the 8 red: polls past 1 s (a video's
  error, a list's order, a page drawn), the controller's presses never read (`focusedTile()` empty,
  BODY for SELECT), and the player's Fire TV walk timed out, its next test then seeing 30 or 50 for
  40. Each file passed alone, the player's 12 of 12 twice at a load of 60. With the fix, four
  such runs of four files passed 160 of 160.
- **Why it was invisible:** a deadline is generous on the idle machine it was set on, and the
  failure reads as the page's: a focus that never moved, a seek that went twice.
- **Fix:** a walk's polls wait up to 10 s (`expect.poll.timeout` in the browser-mode config); a controller's press
  is held until the page has read it held, and let go until it has read it go; the player's walks
  start once the video's load has failed (`theFailedVideo`); and a walk whose page is gone presses
  nothing more (`test-walk.test.tsx`).
- **Left as load:** the first long walks still pass the 15 s `testTimeout` under such load: the
  player's on a Fire TV's page took 15.2 s and 15.5 s (Chromium, Firefox) and a film page's 15.2 s
  in a whole browser-mode run at a load of 25 to 39, against a median of 10.7 s in Firefox's last
  twenty passes (5.5 s in Chromium); every press of a walk is a round trip to the browser. Later
  the same night it failed four of five whole-tree gate runs (23:49 to 23:56, both browsers), its
  Firefox median over twenty passes risen to 13.5 s, while alone it took 3 to 4 s for its 72
  presses. The owner agreed (2026-10-26) to two of the remedies: the browser-mode config's
  `testTimeout` is 30 s, and `make web-test-browser` takes a machine-wide `flock`
  (`BROWSER_MODE_LOCK`), so two gates' browser-mode runs never overlap; the wait for it shows as the
  step's own time (mechanism 7). The hold has a 20 min lease (the owner, 2026-11-24): a run left behind
  held it about 12 hours, and every make check meanwhile hung at the browser tests; past the lease a
  waiting run names the holder and fails (`scripts/web_tests.py`). Splitting the walks per page is
  left until one fails again.
- **Warning sign:** a browser-mode test red only when another gate runs; `expect.poll` or a fixed
  `setTimeout` in a walk; a walk's next test red after its own timed out.

### 27. A fixed real-time bound on a log wait, under a loaded machine

- **Mechanism:** `testutil.Log.AwaitLine` bounded its wait for a line by `LogLimit`, 5 s, while a
  passing test never waits for it at all (it returns the moment a matching line is written); only
  a run slow enough to miss that window pays the bound, and under contention a server's own slower
  start can miss it though nothing is wrong.
- **Instance** (test architecture review, 2026-10-26, finding 3): 28 `AwaitLine` call sites, the
  probable cause of probes failing with nothing reverted, each costing a rerun.
- **Why it was invisible:** 5 s reads as generous, and the bound never shows in a passing run's
  time: only a failing one pays it, and a failure under load looks like the code's fault.
- **Fix:** `LogLimit` is now `testutil.ReceiveLimit` (a minute), the same scale as every other
  channel wait a test makes; a hang still fails, just not from ordinary contention.
- **Warning sign:** a captured-log test red only in a loaded whole-tree run, with "no log line
  holds" rather than an assertion about the log's content.

### 28. A served test instance that starts as a new installation

- **Mechanism:** every cmd/orpheum test that serves (`startServing`) started from an instance
  default-config had just made: the core migrated persistent.db through every step from empty, and
  hashed each password at argon2id's production costs (64 MiB, three passes, four lanes), which
  the unit tests' `settingstest.Seeded` lowers but nothing lowered for a served instance.
- **Instance** (test architecture review, 2026-10-26, finding 7): 47 serves, 26 sign-ins
  among them; cmd/orpheum 71 s in a probe under load.
- **Why it was invisible:** both costs are production's own, so the tests looked like a faithful
  start; on an idle machine each serve's migration and hashes are a fraction of a second.
- **Fix:** `startServing` gives an instance with no persistent.db a copy of storetest's migrated
  template (`storetest.WriteMigrated`) seeded by `settingstest.Seeded`, whose lowered costs are
  rows a person set, so the server's sweep leaves them. One test still starts cold
  (`TestServe_ComesUpReadyAndStopsCleanly`, which now checks it migrated and wrote the starting
  values) and one checks the hash a new installation writes carries the production costs
  (`TestServe_ANewInstallationHashesPasswordsAtTheProductionCosts`). The package's test binary on
  an idle machine: 36–37 s of CPU to 25–26 s, 9.2–9.7 s to 7.2–7.8 s of wall time.
- **Warning sign:** a serving test's log full of `migrating` lines, or `argon2` high in a package's
  profile.

### 29. A web test helper's wait gave up within 2 s, or after a fixed count of empty ticks

- **Mechanism:** `test-dom.tsx`'s `settleUntil` bounded its wait to about 2 s, and `settleAnswers`
  (used by every `mount`, `click`, `submit`, `fire`, `choose` and `enter`) waited a fixed 5 empty
  timer-turns regardless of whether a request was still in flight or the DOM was still changing.
  A passing test never reaches either bound, so the only thing either number actually did was set
  how much slack a busy machine got before a real hang or a slow promise chain turned into a false
  red (`settleAnswers`) or a wait that gave up silently (`settleUntil`, before the audit of
  2026-10-25, W11, made it fail instead).
- **Instance** (test architecture review, 2026-10-26, finding 3): 102 `settleUntil` call sites and
  every DOM test via `settleAnswers`; proving the fix meant raising `settleUntil`'s own bound,
  which made its revert-red test (`test-dom.test.tsx`) pay the full 2 s, then the full 60 s, in
  real wall time until it was driven with vitest's fake timers instead.
- **Why it was invisible:** 5 empty ticks is enough on an idle machine for the microtask chains an
  ordinary click or mount produces, so `settleAnswers` "worked" without anyone measuring whether it
  was sufficient; 2 s is short enough that nobody minded paying it in a single test.
- **Fix:** `settleAnswers` now waits for `servedBy`'s in-flight request count to reach zero and the
  DOM to stop mutating, for a few consecutive ticks, rather than a fixed guess at how many ticks
  that takes; both it and `settleUntil` fail only at the scale of Go's `testutil.ReceiveLimit` (a
  minute), naming what was still in flight. Testing a minute-scale bound without waiting a minute
  needed vitest's fake timers advanced in small chunks in a loop, not one large
  `advanceTimersByTimeAsync` call, which otherwise left a loop awaiting React's `act()` never
  resolving on the path where the awaited condition resolves partway through (idiosyncrasies.md).
- **Warning sign:** a wait helper whose bound is a guess at "long enough" rather than derived from
  another limit already named elsewhere in the codebase; a test of a timeout that pays the real
  timeout in wall time rather than a faked one.

### 30. A Go file's probe running its whole package to find the one test that calls what changed

- **Mechanism:** revert-red's Go probe ran the file's whole package first, then its dependents', with
  no `-run`, though the test that goes red is nearly always one that calls what the change touched;
  and a red then pays a clean run of the same command (`revert_red_clean.py`), the whole package again.
- **Instance** (test architecture review, 2026-10-26, finding 1): `internal/core/api` 310 tests,
  32 to 81 s a probe; Go's probes 1319 s of one check-pr's 3044 s of probing. Measured the same
  day: api's `together.go`, a 19 s red and 118 s of clean run; identify's `sortkeys.go` 45 s for its
  package where the red test is one of three calling the changed method.
- **Why it was invisible:** a red is the probe's success, and a package's run was the smallest unit
  a Go probe had.
- **Fix:** `scripts/revert_red_naming.py` reads the file's changed declarations from its two
  versions (comments and layout aside), widens them by the package's own code that calls them, level
  by level, and takes the nearest level whose names some test's code names: the test function or the
  test files' helpers it uses, bare in an internal test, `pkg.Name` through an import elsewhere, a
  method by `.Name`. The probe runs its own package's such tests first, `-run` them alone, and its
  dependents' after its own package's whole run, before every dependent's; a package where they are
  more than half its tests is left to its whole run. Only a red is taken from them: a green goes on
  to every run the probe made before, so no verdict rests on the naming (the browser map's
  `tests_loading` orders the browser tier the same way). Warm cache, the same files probed by the
  old and new scripts back to back (2026-10-26): five files of an earlier commit's range 132 s of probing
  to 75 s (`together.go` 42 to 4 s, `sortkeys.go` 20 to 4 s); five of an earlier commit's 113 to 85 s.
- **Not taken:** a map of what each test reaches, transitively (a type reaching its methods): it
  reached 295 of api's 311 tests for any change in it, since every test builds the server through
  one harness and the server registers every handler. Recorded coverage: Go 1.26 keeps it per
  process (`-coverprofile` per package, GOCOVERDIR per process), so a per-test map takes a process
  per test, about 2000 runs each paying its package's set-up, apart from any run the gate makes and
  stale by the time a batch is probed; at a function's grain it narrows no better where the change
  is wiring (`server.go`'s `NewServer`, run by every api test, either way).
- **Warning sign:** revert-red's summary showing "go test, package" reds of a large package with no
  "the tests that name it" run before them, where the file's changed functions are called by name in
  a test; or a "the tests that name it" run that is mostly green before a red in the whole package
  (the naming misses how the tests reach the code: a route by its path, a value through an interface).

### 31. A locale file's probe widening to nearly the whole suite through `i18n.ts`

- **Mechanism:** revert-red scoped a changed locale file to `vitest related` over the file itself;
  103 of 167 app test files import `i18n.ts`, so "related" to a locale file was nearly all of them.
- **Instance** (test-architecture-2026-10-26, finding 4): `en-settings.ts` probes 85 s and 52 s,
  `status-tray.tsx` (the shell, a different fan-out) 81 s; the largest probe kind at 1120 s of one
  check-pr's run.
- **Why it was invisible:** "related" reads as narrow because it is an import graph, not the whole
  suite by name; only a barrel module's fan-in (test-weight.md §11's own warning sign) shows it is not.
- **Fix:** `scripts/revert_red_locales.py` diffs a locale file's two versions by their leaves' dotted
  paths (spreads followed to the files they import, read at the same revision) and matches each
  changed path against a literal `t("a.b")` in the app's source — the same pattern
  `locales/catalogue.test.ts` already uses to find what a file asks for. The source files found are
  run through `vitest related`, narrower than the locale file's own importers; the catalogue's own
  test runs alone first regardless, cheap and already catching a key gone missing. A key only ever
  built from a template literal, or not found at all, is not matched, and the file falls through
  unchanged to the existing whole-file scope — never a GREEN verdict resting on the scan, as the Go
  precedent (§30) never rests one on its naming. Measured against real commits (2026-10-26):
  `en-together.ts`'s D346 change (added keys, caught by the catalogue test alone) 3 s;
  `en-settings.ts`'s (keys asked for only through a built string, so unmatched and left to the old
  scope) 34 s, against the 85 s and 52 s above — the old scope itself measured faster here than in
  the review, which is the noise test-weight.md's own "What makes these hard to see" warns of, not a
  second fix; the gain the scan itself gives shows in `en-together.ts`'s and the unit tests
  (`scripts/tests/test_revert_red_locales.py`) built to prove the matching rather than only measure it.
- **Narrowed further** (the owner, 2026-11-21, "yes" to the B1 batch's Q21): when the scan places
  every key the change added or reworded, its runs, and the same rendering tests in browser mode,
  are the probe's whole web run, so the whole-file scope no longer runs after they come back green.
  The cost is a green, which fails the gate, where only a built key or the browser tier would have
  turned red; never a pass.
- **Warning sign:** a probe's "vitest related" row for a `locales/` file's revert taking seconds more
  than its catalogue test alone; a locale commit whose changed keys are all reached only through a
  built string (`` t(`a.${camelKey(b)}`) ``), where the scan can place nothing and every such probe
  pays the old scope in full.

### 32. A worker spawned and torn down for every file, isolated or not

- **Mechanism:** vitest's own isolation starts a fresh worker, module registry and environment per
  file; a file whose module graph holds no mutable state worth isolating pays that startup anyway.
- **Instance** (2026-10-26): 218 files, about 334 ms a worker's own startup each (vitest's own
  hint); a `.test.ts` file with no `@vitest-environment happy-dom` pragma — plain, DOM-free, 97 of
  218 — never mounts a component, so nothing of its module state outlives the test.
- **Why it was invisible:** isolation's cost is each worker's own, which parallelism spreads thin; it
  shows only when many files share few workers, as a large `vitest related` batch does.
- **Fix:** `vitest.config.ts` splits the suite into two projects, extending the root config: "fast",
  the 97 plain `.test.ts` files (found by the absence of the pragma, read from the file itself, not
  kept as a list, so a file that starts using happy-dom moves itself back automatically), with
  `isolate: false`; "default", everything else, isolated as before. Measured: the 97-file subset 3.68 s
  isolated, 1.36 s not, stable across repeated runs, three shuffled orders and a single worker running
  every one of them in sequence; the whole suite's wall time dropped a modest, repeatable amount once
  caches warmed (back-to-back, 2026-10-26: about 29.2 s against 27.5 s). Running `--no-isolate` over
  the *whole* suite, as a check of the risk being traded away, failed a file nothing about it touches:
  a happy-dom file's mounted components kept firing effects into the next file sharing its worker,
  inflating a `console.error` spy's call count from 1 to 6 — exactly what the pragma-based split is
  built to keep out of the fast project. `make check-everything` (the nightly) also runs
  `npm run test:isolated` (`vitest run --isolate`, overriding both projects), the whole suite with
  every file isolated, trusting none of the above.
- **Not taken:** `pool: 'threads'` in place of the default `forks` — measured slower (27.9 s against
  22.9 s for the whole suite) and a higher per-worker startup (427 ms against 334 ms) on this machine.
- **Warning sign:** a `.test.ts` file added to `vitest.config.ts`'s "fast" project's reach that
  mounts a component or opens a module-level cache without resetting it per test — vitest's hint
  line ("Isolate N workers spawned … faster with isolate: false") naming a large N with few of the
  files near vitest's `testTimeout`, which the default project's own isolation still protects.

### 33. A walk's Play page waiting out the cast check it is never answered

- **Mechanism:** a Play page waits up to `sendingKnownWithinMs` (3 s, `cast-to.tsx`) to hear from
  the live connection whether this device casts before it asks for its playback; the walk
  (`test-walk.tsx`) opens no live connection, so every Play page it mounts waits the whole 3 s.
- **Instance** (2026-10-28): each browser-mode test that opens a Play page, in
  `input-player.browser.test.tsx` and `up-trail.browser.test.tsx`, pays 3 s before `POST
  /playback` (measured by the walk's heard requests, timed); about 3.0 to 3.4 s of each such test.
- **Why it was invisible:** the wait is a product timeout, not a test helper's, and a passing test
  takes it as the time a page needs to load.
- **Fix (owed):** the walk's services tell the Play page at once that this device casts nothing, as
  the live connection does a round trip after a page loads.
- **Warning sign:** a walk test of a Play page whose first request after the page's own comes 3 s
  late.

### 34. A seed of thousands of rows through the store's writers, one statement a row

- **Mechanism:** the generated queries prepare their statement on every call, and SQLite compiles
  a statement afresh each time it is prepared, the programs of every trigger it fires included. A
  write to `file_filing` or `place` fires many triggers, so preparing one costs about 0.7 ms, far
  more than running it. A test that seeds thousands of rows through the writers, even in one
  transaction, pays that compile once a row.
- **Instance** (2026-11-18): `TestNeedsAttention_CountsASeriesUnplacedEpisodesPastFiveThousand`
  seeded 5005 files through five writers each; 16 of its 18 s alone (`prepareV2`, under
  `_codeRowTrigger`) were compiling, and under the full suite's load it took 41.5 s, the Go
  suite's slowest test. `TestNeedsAttention_ListsAHundredAndCountsThemAll` paid the same for 520
  films, 2.2 s.
- **Why it was invisible:** the seed was already one transaction, the fix the previous slowdown
  (a transaction a title) needed, and a profile is needed to see that the compile, not the
  writing, is the cost.
- **Fix:** the api tests' `seedListedFiles` writes the rows the writers leave, at the ids they would
  take, in one statement per table (`storetest.ExecRaw`); a comparison of every table, both ways,
  found them the same. 18.6 s to 1.1 s and 2.2 s to 0.3 s alone. A size the claim needs stays: it
  is the building that got cheap.
- **Warning sign:** `prepareV2` or `_codeRowTrigger` high in a test's profile; a loop over
  thousands calling `queries.` inside one `database.Write` in a test.

### 35. A test helper's connection syncing the disk at every commit

- **Mechanism:** a connection opened without a `synchronous` pragma runs at SQLite's default, FULL,
  which syncs the disk at each commit, and a statement outside a transaction is a commit. The
  store's own connections run at NORMAL, which in WAL syncs only at a checkpoint; a helper that
  opens its own connection does not inherit that.
- **Instance** (2026-11-18): `storetest.ExecRaw`'s connection. 0.83 s of the 1.0 s of
  `TestEstimator_AFileWithNoReadThroughReadsNoOtherFilesRead`, which seeds 51 files and 50 jobs a
  call at a time, was `fsync`, with 0.15 s of CPU in all; it took 19 s under the full suite's
  load.
- **Why it was invisible:** the time is off the CPU, so a CPU profile shows a test using a sixth
  of its time and nothing else; only the execution trace's syscall profile
  (`go test -trace`, `go tool trace -pprof=syscall`) names the sync.
- **Fix:** ExecRaw's connection runs `synchronous(OFF)`: a test's file outlives no power cut, so
  nothing a test sees depends on it (`TestExecRaw_CommitsWithoutSyncingTheDisk`). 1.0 s to 0.17 s
  alone, and none of ExecRaw's 200-odd calls in the tests pays a sync.
- **Second instance** (2026-11-19): the store's own connections in a test, at NORMAL. A test
  database that writes pays two syncs: the first commit into a new write-ahead log syncs the
  log's header, and the checkpoint the last connection's close runs syncs the log and the file.
  Timed alone over 40 migrated copies, one insert each: the write 4.1 ms and the close 12.3 ms at
  NORMAL, 0.17 ms and 0.34 ms at OFF; a database that wrote nothing syncs nothing at its close.
  **Fix:** `store.OpenOptions.SkipsDiskSyncs` opens every connection at OFF, and `Open`'s
  read-back then checks for OFF; `storetest.OpenOptions` sets it, and so `OpenMigrated`,
  `OpenCache` and the template, and so do the store's own tests' options. Left unset, as
  production's options leave it, it is NORMAL and still checked
  (`TestOpen_SyncsTheDiskUnlessToldToSkipIt`). Alternating runs back to back, three each, nothing
  else running:

  | Run | Wall at NORMAL | Wall at OFF | CPU (user) at NORMAL | CPU (user) at OFF |
  | --- | --- | --- | --- | --- |
  | `go test -count=1 ./internal/core/api/ ./internal/store/...` | 22.6–23.0 s | 20.2–20.9 s | 50–53 s | 82–85 s |
  | `go test -count=1 ./...` | 47.1–48.1 s | 43.3–43.8 s | 234–240 s | 249–253 s |

  The CPU rises with no more work done: what was a wait on the disk is now work running beside
  other work. The api package's profile ran at 223% of a CPU at NORMAL and 421% at OFF, and every
  function cost more for the same calls (SQLite's parser 20.7 s to 36.1 s, the lock around the
  driver's allocator 5.0 s to 9.9 s): this machine's eight threads are two performance cores'
  four and four efficiency cores, and the allocator's lock spins longer the more threads ask. The
  whole suite, already busy on every thread, gained 15 s of CPU and lost 4 s of wall.
- **Warning sign:** a test whose wall time is several times its CPU profile's total; `Xfsync` in
  a trace's syscall profile.
- **Not taken: the Go tests' temporary files on a RAM disk** (the owner's go, 2026-11-19, tried
  first). Go 1.26 puts `t.TempDir()` under `GOTMPDIR`, beside the test binaries it builds, so the
  RAM disk must allow running programs and hold every package's binary; the sandbox's `/dev/shm`
  is 64 MB and `noexec`; and a directory longer than `/tmp` makes the compose tests' Unix sockets
  too long (108 bytes against 103). On an 8 GB tmpfs at `/mnt/ramtmp`, the whole uncached suite
  (`go test -count=1 ./...`) took 57 s against 64 s on the disk, with
  `TestReleasedCompose_EveryReleasedFileStillStartsThisServer` and
  `TestFilledComposeFile_AServerStartedByEachFileHandsThatFileBack` failing on the socket path, and
  `make check` reruns only changed packages. What would work is a tmpfs mounted at `/tmp` itself:
  the machine's setup, not the Makefile's.

### 36. A write transaction compiling the same statement on every call

- **Mechanism:** §34's compile, paid by the store itself: sqlc's generated code hands the query
  text to `ExecContext` on every call, so a write that runs one insert a hundred times compiles it,
  and the programs of every trigger it fires, a hundred times.
- **Instance** (2026-11-19): `internal/core/identify`'s tests spent 30 s of their 62 s of CPU in
  `tallying.ExecContext`, nearly all of it `prepareV2` under `_codeRowTrigger`.
- **Why it was invisible:** §34 found the cost in a seed and fixed the seed; the same compile in
  the writes the code under test makes looks like the code's own work.
- **Fix:** a write keeps each statement that returns no rows prepared for its length
  (`keptStatements` in `internal/store/tally.go`); statements that return rows are left as they
  were, since reusing one could reset it under a reader of its earlier rows.
  `go test -count=1 ./internal/store/... ./internal/core/api/ ./internal/core/identify/`, alone,
  three runs each: 29.7–32.3 s to 26.3–28.7 s; identify alone 28.7–31.3 s to 19.5–22.5 s, its
  CPU 62.5 s to 36.3 s, `tallying.ExecContext` 29.9 s to 10.9 s. The api package, the run's
  longest, gained less (28.4–29.3 s to 25.3–27.7 s): its writes are short, and the 20 s of its 47 s
  of CPU still in `prepareV2` are each statement's first compile in a transaction (3.4 s), the
  readers' queries, the seeds' `ExecRaw` (3.9 s), and the pragma reads of every `Open` (5 s, the
  schema parsed on each new connection, a cost moved there rather than added: "Looked for and
  left", below).
- **Warning sign:** `prepareV2` under `tallying.ExecContext`, or under `keptStatements.statement`
  for a statement that a run of short writes each prepare once.

### 37. Every test's server building the same OpenAPI schemas again

- **Mechanism:** huma builds an operation's schemas from its Go types by reflection when it is
  registered, into a registry the API owns. Production builds one server; the api tests build one
  per harness, about 440 a run, and each built the same schemas again.
- **Instance** (2026-11-19): `api.NewServer`, 11.2 ms and 54,000 allocations a server in a scratch
  benchmark; 63% of it `mapRegistry.Schema` under `SchemaFromField`, and much of the rest the
  garbage collector after it.
- **Why it was invisible:** it is the harness's first line, so it reads as the API's own start-up,
  and it runs in every test alike, so no test stands out.
- **Fix:** the process's first server builds the schemas and opens them (`openResponses`); every
  later one registers its operations on the same registry (`builtSchemas` in
  `internal/core/api/server.go`), so huma finds each type already built. Nothing writes to the
  schemas once the first server is built: a later server holds them through `sharedSchemas`, which
  huma does not recognise as its own and so writes no configuration into, and opens only its own
  operations' responses. The handlers, routes, sessions and stores are each server's own. A test
  that writes to schemas (`validateAgainst`'s `PrecomputeMessages`) builds its own with
  `newServer(logger, nil)`. A later server's document is the one a server built anew serves, byte
  for byte (`TestNewServer_ALaterServerServesTheDocumentOfOneBuiltAnew`); production's one server
  is the first and is built as before. 11.2 ms to 3.8 ms a server, 5.4 MB to 2.0 MB allocated;
  `go test -count=1 ./internal/core/api/`, before and after alternating, five pairs: CPU (user and
  system) 49.2–55.6 s to 43.7–51.8 s, 4–7 s less in each pair run back to back; wall 21.0–23.1 s to
  20.3–25.3 s, no change beyond the noise, the package's wall being its longest tests'. What is
  left is huma's per-operation reflection over each input's fields (`findParams`), which builds
  what each server's handlers read, and the mux's routes.
  The whole Go suite (`go test -count=1 ./...`, alternating, after a warm-up pair): 45.1–45.7 s
  to 44.4–44.9 s of wall, 311 s to 301 s of CPU, about 10 s less in each pair.
- **Warning sign:** `mapRegistry.Schema` or `SchemaFromField` in a CPU profile of a test run.

### 38. A change to one SDK module running every test that imports the SDK

- **Mechanism:** `vitest related` follows files. `@orpheum/sdk` resolves to
  `packages/sdk/src/index.ts`, which re-exports every module by name, so every test importing
  anything of the SDK imports every module, and a change to any one of them ran those tests.
- **Instance** (2026-11-21): a change to `realm.ts` or `throughput.ts` ran 382 of 543 test files,
  `client.ts` 417, `problem.ts` 233.
- **Why it was invisible:** each run was what vitest calls related, and a barrel is how a package
  is meant to be imported, so neither looked wrong.
- **Fix** (the owner, 2026-11-21: "go ahead"): `scripts/web_test_reach.cjs` follows the change by
  top-level name: the declarations it changed, what names them, the mutable state they write, the
  names each importer binds them to, through barrels by the names they pass on; and, apart, what
  loads a module whose top level runs differently. `web_tests.py` runs the tests it reaches, by name,
  in each suite, from the passed tree nearest the working tree. A one-function change to `realm.ts`
  runs 7 files, `throughput.ts` 33 (12 unit, 21 browser: 19.5 s for the unit ones), `client.ts`'s
  `createApi` 299, `problem.ts`'s `unavailableText` 201 (later-screens.tsx registers a reset as it
  loads, so what loads the screens is reached), `app.tsx`'s `App` 28; following takes about 2 s.
  `make spot` runs, of the same reach, only the tests one use or load from a change, a barrel not
  counted: before, it ran the tests importing a changed file by a relative path, so a test importing
  `@orpheum/sdk` never ran for an SDK change. A change to `createApi` runs the 7 test files that call
  it (9 s; by relative paths, 2), `realmName` 3 (1).
- **Since** (2026-12-20): the barrel is gone. Each module of the SDK is imported by its own path,
  `@orpheum/sdk/<module>`, and a bare `@orpheum/sdk` does not resolve
  (dependency-graph-audit-2026-12-20.md, step 4; the SDK's README).
- **Warning sign:** "only the tests the changes since the nearest pass reach" followed by a run of
  hundreds of files for a change inside one function; or a module that runs code at its top level
  which hands a function to another module, which makes each of its importers' tests reached.

### 39. A red of most of the web suite, run again whole to prove it

- **Mechanism:** a red stands only once the tests that failed pass with nothing reverted
  (`revert_red_clean.py`). A file nearly everything imports fails most of the suite when
  reverted, so its proof was most of the suite again.
- **Instance** (the B1 batch's check-pr, 2026-11-21): revert-red took 510 s of 798;
  `input-commands.ts` alone 487 s, its red and its rerun each most of the web suite.
- **Why it was invisible:** the rerun is timed as its own row, "nothing reverted", and each row
  looked like one probe's run.
- **Fix** (the owner, 2026-11-21, "yes" to Q21): when the suite's own record (`web_tests.py`) holds
  a pass on the probed commit's tree, no test in it fails at HEAD, so only the worktree's running
  them is left to show: the first three of each suite's failed files run again (`sampled`). A red
  of three files or fewer, where one test failing under load could be all of it, still runs them
  all.
- **Warning sign:** a "nothing reverted" row as long as the red before it.

### 40. A browser test failing under load, taken as a revert's red

- **Mechanism:** a stylesheet's own browser-mode tests run side by side in four probe trees, each
  with Chromium and Firefox, and any failing run was the revert's red. A red passes a file, and a
  kept red holds until the code changes.
- **Instance** (check-pr, 2026-11-24): the second run took `title.css`'s revert as red, and the third,
  over the same `title.css` and the same tests, found nothing testing it: a whole hour's run spent
  learning what the second had wrongly passed. The same day, ten Firefox browser tests timed out at
  30 s in a `make check` beside a revert-red run, and all passed alone.
- **Why it was invisible:** the record kept the verdict, not the test that failed; the red looked
  like coverage.
- **Fix** (the owner, 2026-11-24, agreeing to the test-time stock-take's item 10): a red whose failed
  tests include browser-mode files has those files run again, the file still reverted, one repeat at
  a time (`revert_red_repeat.py`); they must fail again for the red to stand, and one that does not
  is printed as "Not taken as …'s red". It costs a run of the failed files per browser red.
- **Warning sign:** a file one run finds covered and the next, over the same code, finds untested;
  or "Not taken as" lines in a revert-red log, each a browser test failing for its own reasons.

### Looked for and left: a seed built once and copied (2026-11-19)

The owner asked whether the tests that spend their time seeding could copy a seeded database into
place, as `storetest.OpenMigrated` copies the migrated schema. The Go tests were searched for
helpers several tests call with the same contents, each timed 20 to 80 times in one process after
the template was built. None repeats enough to pay for a copy:

| Seed | Calls alike | CPU each | A copy would save |
| --- | --- | --- | --- |
| api `harness.shelveFilms` (three files, two probes) | 173 | 5.9 ms | about 1.0 s, but 164 tests would move to a harness opened with the films already shelved, before `assembly.Build` and `/setup` run |
| `settingstest.Seeded` | about 1,000, in 17 packages | 1.0–1.4 ms | 0.6–0.9 s: a copy still runs `Seed` to fill the service's settings |
| api `harness.shelve` | about 50 | 13–16 ms wall | about 0.5 s |
| chunks `chunksFixture`'s database | 70 | about 6 ms | about 0.4 s |
| cmd/orpheum `seedPersistentDatabase` | about 40 | 8 ms | about 0.3 s |
| identify, library, nodes, auth and jobs fixtures | 30–132 each | 0.3 ms past `OpenMigrated` | under 0.1 s each |

The repeated cost the profiles found is setup that writes no rows, each a change to production code
or the store's checks, so for the owner to order:

- **`api.NewServer` in every api harness:** 12.75 ms of CPU each, mostly huma registering the
  routes; about 5.6 s over 440 harnesses, 12% of the package's CPU. Done (the owner, 2026-11-19):
  later servers share the first's schemas, §37.
- **Each test database's `Close`:** done (the owner's go, 2026-11-19): §35's second instance. The
  checkpoint the close runs, and a new log's first commit, synced the disk, about 16 ms of wall a
  database; the tests' options now open at synchronous OFF, the whole suite 4 s quicker.
- **`verifyPragmas` on every `store.Open`:** looked at and left (2026-11-19): it is moved, not
  added. The parse is the connection's opening, not the check: the DSN's own `cache_size` pragma
  reads the schema as the driver opens the connection, about 1.2 ms of CPU, after which the seven
  pragma reads cost 30 µs together and a connection's first real query 14 to 24 µs, read back or
  not (60 migrated copies, timed alone). Of the three connections the check opens, the writer
  and a reader are opened by nearly every test's first write and read anyway. Only the
  maintenance connection, which nothing but a backup and a statistics reload uses, is opened for
  the check alone: about 1.2 ms an `Open`, near 0.5 s of the api package's 47 s of CPU, under
  its run-to-run spread. Saving it means checking that connection at its first use rather than
  at `Open`, so a server whose maintenance connection lacked its pragmas would start and fail at
  its first backup; not as strong, so not done.

## What makes these hard to see

- **Parallelism hides cost as contention.** A step that adds 30 s of CPU adds no visible time of
  its own; everything around it gets slower. Look at CPU time, not just wall time.
- **Totals are noisy.** The same run measured ±30% depending on what else ran. Compare runs back
  to back, and measure the step alone and inside the gate.
- **The cost lands where no one looks:** global setup, a gap between log lines, the wait for a
  lock. Test reporters time tests, not the time around them.
- **Each addition is reasonable.** The fix is rarely to undo one. It is to stop paying for the
  same work twice: cache what is fixed, select what is needed, and run only what changed.

## How to look

- **check-pr over budget** (300 s, A24): find the step that grew. The phases are the timestamps
  in `.git/gate-logs/check-pr-verbose.log`.
- **Go:** `go test -count=1 -json ./...`. Sort tests by elapsed time; compare elapsed with CPU.
- **Vitest:** `vitest run --reporter=json` gives per-file durations. The summary's split
  (environment, transform, import, tests) shows how much is test bodies.
- **A suspected wait:** take a goroutine dump during the slow test, or read where it is parked.
  That is how the 10 s tick was found.
- **Every so often, at a milestone audit:** rerun the audit's measurements and compare.

## Caches bring their own risk

The fixes above skip work. A skip whose key misses an input passes a run that should have
failed.

- **`area_stamp.py`** trusts its pathspecs. If a step comes to read something outside them, add
  it there. CI and every fresh clone have no stamps and run everything, which is the backstop.
- **The film cache** keys on FFmpeg's version and every argument, with any file argument keyed by
  its contents. A film made some other way, such as from a file it reads that is not named in its
  arguments, needs its own key.
- **The Go tests' media cache** (`internal/testutil/media.go`) keys on FFmpeg's `-version` line,
  its executable's size and modification time, the output's form (its file's extension, or stdout)
  and every argument, with a file argument (an absolute path, or one behind `file:`) keyed by its
  contents. FFmpeg runs in an empty environment from `/`, so the environment and the working
  directory cannot reach it. A file named inside an argument (a filter's option, say) is keyed by
  its text alone, and needs its contents added to the key before a generator uses one. Matroska's
  UIDs are random per FFmpeg run, so a kept film has one run's: no test may depend on two runs
  differing. A run whose input differs every run (a remux of mkvmerge's output) is not kept, since
  the key would never repeat; a run that is itself the subject (the confined encode) runs FFmpeg
  directly. A cache older than a change to FFmpeg's build at the same path, version, size and
  modification time would pass stale media: delete `orpheum/test-media` then. It stays under 2 GiB,
  trimming the files used least recently.
- **`vitest related`** follows imports. A test that depends on a file without importing it (by
  reading it from disk, say) is not related to it: such tests are found by what they call
  (`readFileSync`, `readdirSync`, `import.meta.glob`, `web_source_readers`) and always run with the
  related ones. A new way of reading files needs adding there.
- **A Go file's dependents** are those whose code or tests import its package. A test that reads
  every package's sources is named in `GO_SOURCE_READERS` (today `internal/archtest`); one that
  builds the binary is found by its `go build`. A new reader of the sources needs adding there.
- **`web_tests.py`** trusts its tree record as `area_stamp.py` does, and runs the whole suite when a
  manifest, the lockfile or a configuration changed, or a file was deleted; the browser-mode suite
  (`--browser`) the same, under its own record.
- **`web_test_reach.cjs`** follows a change by top-level name, and so trusts that a test sees a
  module only through the names it imports and what the module runs as it loads. It does not follow
  a changed function writing into another module's state, nor what a getter or an iterator runs at
  load; a stylesheet, JSON or a reach that fails falls back to `vitest related`, and a change to what
  a setup file loads runs the whole suite. Unit tests run nowhere else before the nightly
  `check-everything`, so a test it should have reached and did not is found there at the latest.
- **The area stamps are shared by every worktree** (since 2026-10-28): a record names a tree by its
  content, so a pass holds wherever that tree is; what differs between worktrees outside the tree
  (an installed `node_modules`) must come from the same lockfile.
- **Revert-red keeps greens as well as reds** (`revert_red_known.py`), each keyed on what its runs
  read: for Go, every module package they compiled and go.mod and go.sum; for the web, the whole
  web tree. A green is a failure or, once its claim is checked, a claim, so a stale one fails a
  file at worst; a stale red passes one, which is why the web key stays the whole tree until it can
  be narrowed by vitest's own module graph. A kept pass of a clean run (`revert_red_clean.py`) holds
  for its worktree, commit and Go and Node versions. A red of many web test files trusts the web
  suite's tree record to run only three of them again (§39).
- **The tagged probe run** tests only the packages the dev tag builds otherwise
  (`revert_red_tags.py`, by `go list`'s file lists), and a file's own package whenever it names a
  build constraint, which its revert may change.
