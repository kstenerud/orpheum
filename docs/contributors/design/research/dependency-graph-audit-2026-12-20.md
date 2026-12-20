# The dependency graph, and what it costs the tests (2026-12-20)

The owner asked for this audit: "We've spent more time in tests than we have in development, and the
amount of code we've changed is minuscule. Do an audit to find the dependency graphs in this repo.
Graphs that widen quickly or unnecessarily cause re-testing of files that wouldn't need re-testing
if the dependencies were better managed into functional areas … Ideally, the most depended-upon
files should change the least often. Come up with a plan for better architecting the dependency
graph."

This note holds the measurements and a plan. It decides nothing: each step is the owner's, and the
revert-red steps change a gate.

**Audited the same day.** An independent read-only audit checked every claim against the journal and
the scripts. The graph numbers reproduced; three of the first draft's revert-red diagnoses did not.
They are corrected below, and the plan's revert-red steps are recast.

## Where the time goes

The last full revert-red run (check-pr of 2026-12-20, 13:22 UTC, `.git/revert-red/lookups.jsonl`)
probed 348 files. It took 3,724 s of wall time and 21,237 file-seconds across its workers.

| Run kind | File-seconds | Runs |
| --- | --- | --- |
| vitest over a list of test files (journalled as "an added file's importers", a label every such run takes) | 12,002 | 286, about 42 s each |
| the same run again with nothing reverted, to confirm a red | 2,252 | |
| the web type check | 986 | 35 |
| `vitest related` | 611 | |

By area: `web/apps` `.ts` 10,966 s, `.tsx` 7,334 s, `web/packages` 1,320 s, Go 970 s, CSS 518 s.
Web is 95% of it; Go is not where the time goes.

Three findings explain most of it. Neither is about the code's architecture; both are about how
revert-red uses the graph.

1. **A changed file's first run is the whole branch's tests that reach it.** 82 files ended
   `RED_BUILD`: 41 Go, 5 Python, 7 web build files and 25 web source files. 24 of those 25 were
   changed (status M), not added. A changed web file's runs (`direct_then_types`) begin with "the
   tests its batch wrote" that reach it (`batch_tests_first`, from "perf(gate): revert-red tries a
   web file's own batch tests before the rest"), and only then its direct importers and the type
   check. On a branch of 214 commits the batch is 215 changed web tests. So `loader-interface.ts` ran
   141 unit tests (154 s), then 40 browser-mode tests (314 s), then its 8 direct importers (6 s),
   before the type check settled it; `layout.tsx` ran 96 unit and 33 browser-mode tests first. Such
   runs spent 6,241 s, 29% of the run's file-seconds, passing before 745 s of type checks (26 runs)
   settled them.
2. **Stale verdicts were mostly one bug, fixed since.** The runs found 198, 221 and 231 of about 340
   verdicts stale. Of the last 231, 198 were `RED_TEST`, 31 `RED_BUILD` and 2 green. All were kept by
   run 3 (11:20), when a red that vitest printed in colour named no test and so was keyed by the
   whole web tree. "fix(scripts): revert-red keeps a web red by its test's modules when vitest prints
   in colour, …" (11:47) fixed that. What remains: `web/vitest.browser.config.ts` is in every web
   red's key, jsdom runs included, and is among the changed paths of 208 of the stale entries.
3. **Confirming a red costs as much as the type checks twice.** Each red is re-run with nothing
   reverted: 2,252 s, and 189 of 191 passed. A clean result could be reused per test at the same
   head.

## The web graph

A regex import graph of `web/` covers 2,121 files, 857 of them tests (124 browser-mode), and 8,522
import edges. Type-only imports are left out. Workspace imports (`@orpheum/sdk`, `@orpheum/player`,
`sdk-web`), `vi.mock`, `import()` and CSS `@import` are followed. There are no cycles.

**The graph is wide at the bottom.** 694 of 1,143 non-test modules reach 100 or more tests; 201 reach
300 or more; 120 reach 500 or more. Two of every three modules reach at least one test in eight.

**The most-depended-upon files are among the most often changed.** Cost is commits in the last
60 days × tests that reach the file:

| File | Commits (60 days) | Tests reached |
| --- | --- | --- |
| `packages/sdk/src/index.ts` (the SDK barrel) | 130 | 621 |
| `apps/web/src/locales/en.ts` | 149 | 443 |
| `packages/sdk/src/together.ts` | 50 | 658 |

After those come, in order:

- the together and RTC stack: `together-connection`, `live-connection`, `en-together`,
  `together-notes`, `rtc-transport` and `together-voice`;
- focus and input: `focus-navigation`, `focus-engine` and `input-layer`;
- the router and navigation;
- the player: `player/chunked` and `player/index`;
- `test-dom.tsx`;
- the play screen: `play.tsx`, `player-overlay` and `film-fullscreen`;
- `app-shell`, `app-update` and `modal-dialog`.

This is the inversion the owner described: the files at the bottom of the graph change most.

### Four funnels make it wide

1. **The SDK barrel.** `packages/sdk/src/index.ts` re-exports every SDK module (514 lines, 76
   modules) and 319 files import it. A file that imports one name from `@orpheum/sdk` depends on all
   105 modules behind it, so an SDK module reaches 650 to 690 of the 857 tests file by file. Every new
   SDK export edits the barrel, which is why it changed in 130 commits.

   `make check` follows names through the barrel (`scripts/web_test_reach.cjs`, since 2026-11-21) and
   is not fooled by it. Two things still are:
   - `vitest related`, which revert-red runs (611 s over 3 runs on the last full run);
   - vitest itself, which loads all 105 modules in every test file that imports the barrel, so each
     such file pays to transform and load all of them.

   Revert-red's own `importing_tests` follows relative imports only, so it never crosses the barrel:
   `sdk/src/together.ts` reaches 44 tests by it, all inside the SDK.

2. **The test helpers pull in the app.** 414 tests import `test-dom.tsx` and 323 import
   `test-services.tsx`. `test-dom.tsx` imports `test-services.tsx`. `test-services.tsx` builds a real
   `InputLayer`, navigation and session, so it pulls in 148 modules; `test-dom.tsx` pulls in 162.
   This is why the input and focus stack reaches nearly every test:

   | Module | Tests reached |
   | --- | --- |
   | `input-mode.ts` | 493 |
   | `focus-navigation.ts` | 481 |
   | `input-commands.ts` | 474 |
   | `input-told.ts` | 468 |
   | `input-layer.tsx` | 458 |

   A test of a dialog's text depends on the focus engine because the helper that mounts it builds
   one. `test-walk.tsx` pulls in 1,116 modules, nearly the whole app, for 31 tests.

3. **The locale catalogue.** The catalogues are split by area (`en-cast.ts`, `en-together.ts` and 21
   more), but `en.ts` still holds 720 lines of strings itself and joins the others. `i18n.ts` imports
   `en.ts`, and 441 tests import `i18n.ts`, so every catalogue reaches every one of those tests.

   `en.ts` changed in 149 commits. Revert-red already narrows a catalogue's probe to the tests that
   render its changed keys (`revert_red_locales`), so the cost here is `en.ts`'s own churn, not the
   split.

4. **The screens.** `play.tsx` imports 39 modules directly and reaches 838. `play-group`,
   `together-guest-play`, `up-next`, `play-castee`, `app-shell` and `page-controls` each reach 600
   to 800. A test of any of them loads most of the app; a change to almost anything reaches them.
   Fewer tests reach these than reach the funnels above (84 to 128 each), so they cost less.

## The Go graph

There are 152 packages. Go's test cache and name-level `users_of_change` keep the cost small (970 s
of revert-red), but the same inversion is visible:

| Package | Commits (60 days) | Packages depending on it | Test packages reached |
| --- | --- | --- | --- |
| `internal/store/sqlcgen` | 171 | 51 | 53 |
| `internal/store` | 167 | 50 | 52 |
| `internal/nodeproto` | 101 | 69 | 71 |
| `internal/core/library` | 180 | 20 | 21 |
| `internal/core/nodes` | 97 | 23 | 24 |
| `internal/core/settings` | 46 | 46 | 48 |

`internal/core/api` changes most (572 commits) but only 3 test packages depend on it, which is
the right shape. `pkg/guard` and `internal/platform/slogx` are depended on by 80 or more packages
and change rarely, which is also right.

The store is one package with one generated query file. Any query edit reaches every package that
touches the database. `nodeproto` is one package of wire types for every area.

## The plan

The steps are ordered by time saved per unit of work. Steps 1 to 3 change revert-red, a gate.
Steps 4 to 9 change the code's shape.

### Revert-red: use the graph better (gate changes)

A safety rule governs these steps. Narrowing which tests a probe runs can only turn a red into a
false green, which fails the gate and blocks: it cannot pass a regression. Keeping a red that is no
longer true passes a file, and can. So test selection may be narrowed freely; a red's key may only be
widened.

1. **A changed file's batch tests are those of its own commits.** `batch_tests_first` takes the
   tests changed in the commits that changed the file, not the whole branch's, narrowed by the
   name-level reach (step 3); its browser-mode runs come after the type check. The type check does
   not move first: 191 of 216 web `RED_TEST` files went red on their first run, and a type check
   before it would end some of them `RED_BUILD`, "load-bearing, but only at compile time", losing
   the sign that a test covers them. This attacks most of the 6,241 s.
2. **Measure staleness again, then tighten the red key where it is too wide or too narrow.** The
   next full run shows what is stale now the colour fix is in. Then take
   `web/vitest.browser.config.ts` out of the keys of jsdom-only runs. And widen
   `revert_red_web.modules_read`, which misses two things a red's run reads: the `setupFiles`, and
   subpath workspace imports such as `@orpheum/player/without-hls` (19 sites; `WORKSPACE_IMPORT`
   matches only a bare package name). The first draft's idea of keying a red whose output names no
   test by the tests its command named is dropped: such reds are mostly build and collection
   failures, which read more than those tests.
3. **One reach, by name, for the runs that select tests.** There are two ways to find what a web
   change reaches:
   - `web_test_reach.cjs`, which follows names and is used by `make check` and `make spot`;
   - `revert_red_web.importing_tests`, which follows relative file imports and is used by
     revert-red.

   Rule 11 says to stop and say so: this is the second way. Revert-red's batch and `vitest related`
   runs should take the name-level reach: `loader-interface.ts` reaches 501 tests by files, 141 of
   them batch tests. Its known blind spots (`web_test_reach.cjs`: writes into another module's state,
   getters run at load) can only make a false green, by the rule above.

   The label "vitest, an added file's importers" (`revert_red_timings.kind_of`), which names every
   explicit-file vitest run, should say which run it was. It misled this note's first draft.

### The code: make the bottom stable and the top churny

4. **Retire the SDK barrel inside the repo.** Give `packages/sdk` subpath exports by area, such as
   `@orpheum/sdk/api`, `/together`, `/live` and `/types`. Make the apps import those, and lint the
   root import away (`no-restricted-imports`, as the config already does for other paths). The
   types and the API client become a small, stable base; the together and RTC code, which churns,
   sits beside it, not under it. Adding an export no longer edits a file every test depends on.

   This is a mechanical rewrite of 319 import lines, done in one commit by a codemod. If the barrel
   must stay for the cast receiver or outside users, it stays for them only.

5. **Make the test helpers small.** Split `test-dom.tsx`'s `mount` (React root, act, teardown) from
   the services. `test-services.tsx` should give fakes for navigation and input by default, with the
   real `InputLayer` an opt-in that tests of input and focus ask for.

   The input and focus stack would then reach the tests about input and focus, about 100 by the
   graph, not 470. A lint can hold it: a `test-*.ts(x)` helper may import only helpers, the SDK's
   types and a short allowlist.

   **Done in part (2026-12-20).** `withServices` no longer wraps `InputLayer`. A test that needs the
   real layer renders under `withInputLayer` (`test-input-layer.tsx`); 49 test files and two helpers
   do. `no-restricted-imports` refuses `./input-layer.tsx` in every other `test-*` helper. The tests
   each module reaches, by file:

   | Module | Before | After |
   | --- | --- | --- |
   | `input-layer.tsx` | 458 | 119 |
   | `focus-navigation.ts` | 480 | 416 |
   | `input-commands.ts` | 473 | 367 |
   | `input-told.ts` | 467 | 341 |

   `input-mode`, `navigation` and `session` are unchanged. The "about 100" holds for the layer alone.
   Faking navigation and session by default would cut `navigation.ts` from 461 to 44 and
   `session.ts` from 471 to 23. **Decided against (the owner, 2026-12-20).** Both are fast and
   deterministic, and run over `fakePlace`, which already fakes the browser at its boundary. A fake
   Navigation would reimplement its 17 or more methods for the 41 test files that assert on
   `fakePlace`'s addresses, need tests of its own against the real one, and could drift from it
   while the screens' tests stayed green. Software Engineering at Google (ch. 13, "Prefer Realism
   Over Isolation") prefers the real implementation in exactly that case, and puts a fake only at
   the root of what a test cannot run. If navigation's reach grows costly, split the module
   (step 7's kind of work) rather than fake it. Splitting
   `test-dom.tsx`'s mount would gain little (`input-mode` from 492 to 418), so it is not done. The
   broad allowlist lint is not built either: the one import it would hold today is the layer's.

6. **Move `en.ts`'s own strings into the area catalogues.** `en.ts` would then only join them,
   leaving it a stable file. Optionally, a test loads only the catalogues of its area; that needs
   `i18n` to accept a partial set, a design choice for the owner.

   **Dropped (2026-12-20), measured before it was built.** A changed string in `en.ts`'s own part,
   in `en-find.ts` or in `en-status.ts` reaches 2 tests by name (`web_tests.reached_tests`), not
   441. The 441 counts file imports, which `make check` and `make spot` do not use, and revert-red
   already narrows a catalogue's probe by its changed keys. Moving the strings would move the churn
   from one file to another that tests reach the same way, and save nothing.

7. **Split the screens by feature.** `play.tsx` would compose the together, cast, overlay and
   up-next features it is handed, or loads lazily, rather than importing each one. This is the
   biggest code change and the least urgent; take it screen by screen when one is next reworked.

8. **The Go store and wire types by area.** Split `internal/store` and its generated queries into
   area packages (library, together, auth and settings, jobs), and `nodeproto` the same way. A query
   change in the together area would then stop reaching the library's tests. Go's cost is small
   today, so this comes after the web steps.

9. **Make "stable at the bottom" a measured rule.** Add a report target (not a gate at first) that
   prints this note's table: per module, the tests it reaches against its commits over 60 days, with
   the top 20 by cost. Run it at every milestone audit. Once steps 4 to 6 have reshaped the graph, a
   ceiling could become a gate, such as no new import that makes a module reached by more than 300
   tests depend on one changed in the last N commits. That ceiling is the owner's to set.

### What to expect

Steps 1 and 3 are small and attack the largest measured cost, the 6,241 s of batch runs before a
type check (29% of the run). Step 2 waits on a measurement. Steps 4 and 5 shrink what every web
change reaches, from most of the 857 tests to its area's. That cuts `make check` and `make spot` as
well as revert-red, because each is reached through the same graph and each vitest file loads less.

## Testing tools that could help (researched 2026-12-20)

The owner asked whether any testing library would help significantly. Most of what the tools offer
is already in place. One technique, which no mature library packages, is the significant one.

**Already in place:**

- Vitest's speed levers: `isolate: false` for the files that never touch a DOM, the persistent
  transform cache (`fsModuleCache`) and the Node compile cache, which Vitest sets by itself on Linux.
- Name-level reach (`web_test_reach.cjs`).
- `dependency-cruiser`, already a dependency (`npm run deps:check`). It can enforce steps 4 and 5's
  boundaries and give step 9's measure (`depcruise --metrics` reports each module's instability),
  with no new dependency.

**Selecting tests by what they ran (the significant one).** Imports say what a test *could* reach.
Runtime coverage says what it *did* run. Record, per test file, the functions it executed. A
change's tests are then those that executed a function the change touches. A test that never ran a
function cannot go red when that function's body changes or is reverted. The exceptions are a
module's top-level code, which runs on load, and a file with no record (new files, configuration).
Both fall back to the import reach, and so lose nothing.

For revert-red this is a direct fit: through the SDK barrel, 650 tests load a module, but only the
few that call it can catch its revert.

The audit's limits on it:

- **It must be per function.** At file granularity every barrel module counts as run by each test
  that imports the barrel, since all of them run on load, so it would not narrow the barrel at all.
- **Coverage cannot see everything a test reads:** CSS, `?raw` assets, data-only modules such as
  `en.ts`, workers and worklets, Firefox runs (coverage is Chromium's), and calls that depend on
  timers or races. Each needs the import reach as its fallback.
- **It is safe only where under-selection blocks.** In revert-red a missed test makes a false green,
  which fails. In `make check` a missed test passes a regression. So it is for revert-red first.
  Ekstazi's proof of safety rests on deterministic tests and every dependency tracked.

- **Node:** the coverage comes from V8's precise coverage, which Node and Vitest expose with no new
  package.
- **Browser mode:** it comes from Chromium's coverage through Playwright, which is already installed.
- **Keeping the map current:** a test whose file or reach changed is re-measured.

The published tools that do this are young:

- `testpick` (MIT, v0.1, one author) does it for Vitest at file granularity, without browser mode.
- CircleCI's "Smarter Testing" does it as a paid service.

Built in-house on the coverage Node and Chromium already give, it is a gate change and the owner's
to decide.

**Mutation testing (StrykerJS, Gremlins for Go)** asks a sibling question of revert-red's. It
mutates operators rather than reverting a change, which is more runs, not fewer. Its useful idea is
the one above: Stryker's Vitest runner always picks each mutant's tests by per-test coverage. Not
recommended as a replacement.

**Smaller levers:**

- **`vitest doctor`** measures the suite under each candidate configuration, `isolate: false`
  included, rather than guessing. The installed Vitest (5.0.5) already has it.
- **The `vmThreads` pool** for the happy-dom files that must stay isolated. It builds the DOM
  environment once per worker, with a fresh window per file, instead of once per file (Vitest's
  guide puts happy-dom's setup at 90 to 200 ms a file). `vitest doctor` would measure it.
- **Monorepo task runners (Nx, Turborepo) and Bazel** select at package granularity, which is
  coarser than what the repo already does. Not recommended.

## What practitioners of testing at scale recommend (researched 2026-12-20)

The owner asked what experts in testing large codebases recommend, to discuss before deciding. These
are the sources found, each with what it says and how it bears on this repo.

1. **Google runs a selected set before a change lands, and everything affected after.** TAP's
   presubmit is limited for cost. Postsubmit runs every test the build graph says is affected, over
   ranges of commits, not one change at a time (Memon et al., "Taming Google-Scale Continuous
   Testing", ICSE-SEIP 2017).

   Here, `make check` and `make spot` are the presubmit and the nightly `make check-everything` is
   the postsubmit. Revert-red's full run in check-pr sits between them and blocks.

2. **Google's mutation testing is diff-based and advisory.** Mutants are made only on a change's
   covered lines. A few survivors are shown in code review as findings; the system does not gate.
   Developers first judged 85% of reported mutants unproductive, which led to suppression rules
   (Petrović and Ivanković, "State of Mutation Testing at Google", ICSE-SEIP 2018; TSE 2021).

   Revert-red asks a mutation question with one mutant per file, the revert, and it gates on every
   changed file. Google's practice says the expensive part of such a check belongs on the change's
   own lines, and that its findings are cheaper as advice than as a wall. Whether revert-red stays a
   wall is the owner's call (D190); the research is evidence, not a recommendation to drop it.

3. **Meta selects tests by prediction.** A model trained on past failures picks the tests for a
   change. Meta reports catching over 99.9% of faulty changes while running about a third of the
   tests, with a full run later catching the rest (Machalica et al., "Predictive Test Selection",
   2018). It needs a failure history far larger than this repo's, so it is evidence for selecting,
   not a method to copy.

4. **Selection by the files a test ran is safe and proven.** Ekstazi records, per test, the files it
   executed and re-runs a test only when one of them changes. It cut end-to-end time by 32% on
   average and 54% on longer suites, and its authors prove it safe (Gligoric, Eloussi and Marinov,
   ISSTA 2015). A .NET port cut executed tests by 76% (Vasic et al., FSE 2017). Method-level
   selection picks fewer tests but costs more to track; studies differ on which wins overall (Orso
   et al. FSE 2004; HyRTS).

   This is the "selecting tests by what they ran" technique above. Ekstazi's file granularity suits
   Java, where a class runs when used; in JavaScript a module runs on load, so here it must be per
   function (see its limits above).

5. **Dependencies should point toward stability.** Martin's Stable Dependencies Principle says every
   dependency should land on a module more stable than the one depending on it. His instability
   metric is I = Ce / (Ce + Ca): outgoing couplings over all couplings. The audit's finding, that the
   most-reached files churn most, is this principle broken; `depcruise --metrics` computes I.

6. **Barrel files are the usual cause of wide JavaScript test graphs.**
   - Hagemeister's "barrel file debacle" (Speeding up the JavaScript ecosystem, part 7) says a few
     barrels are fine and one per folder is the trouble. A runner evaluates a whole barrel for one
     import.
   - Atlassian reports that removing barrel files cut the number of affected tests significantly.

   This supports step 4.

7. **Most tests should be small.** Google's guidance is a mix of about 80% small tests (one process,
   no I/O), 15% medium and 5% large (Software Engineering at Google, chapter 11). Beck's Test
   Desiderata ask for tests that are isolated, fast and deterministic, among twelve properties.

   A test that mounts through `test-services.tsx` builds the real input layer, navigation and
   session, so it is a medium test sized as a small one. Step 5 makes it small again.

8. **Flakiness is the main drag at scale.** At Google, 84% of pass-to-fail transitions involved a
   flaky test (Micco, Google Testing Blog, 2016). Listfield's post on the same blog gives about 1.5%
   of runs and 16% of tests flaky (2017; the audit's recollection, to re-check before it is cited).
   The .NET 76% and Google's 85% figures above were not re-checked either. The fixes are to track flaky tests, quarantine them, and fix their causes:
   timing, order and shared state.

   This repo's recent fixes have been of this kind: a measurement mid-animation, a teardown under
   load, localStorage shared between files. Revert-red pays for each flake twice, re-running a red
   with nothing reverted to confirm it.

## How it was measured

The scripts are kept out of the repo (scratch). They:

- parsed every `import`, `export … from`, `vi.mock`, `import()` and CSS `@import` under `web/` by
  regex, resolving the workspace packages through their `package.json` exports;
- computed each module's reverse-transitive reach to the test files;
- counted churn with `git log --since=60.days --name-only`;
- read the Go graph with `go list -test -json ./...`;
- broke down revert-red's time from `lookups.jsonl`'s per-run kinds and seconds.

Reach is file-level throughout; `make check`'s name-level reach is narrower for the barrel. It
measures what vitest *loads*, which is fair for load cost but overstates what can go red. It also
counts a `vi.mock` as an edge to the real module, which the mock replaces, so it slightly overstates
reach. The helpers' importers reproduce as 409 and 318 tests, against the 414 and 323 above.
