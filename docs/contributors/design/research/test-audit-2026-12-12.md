> **ABOUTME:** The test audit the owner asked for after v0.8.41's release took three hours of CI
> cycles: where the gates' time goes here and on CI, why failures arrive late and one at a time,
> which tests are wrong, slow or misplaced, and the changes proposed, each for the owner's word.

# Test audit, 2026-12-12

**Status:** findings and proposals. T1 and T2 are built (the owner, 2026-12-12), measured on the
development machine: the end-to-end tier 144 s where it took about 370 s, the two reference-scale
tests 18 s together where the store's integration tests took about 150 s. With the fill at 11 s the
two tests keep a fill each. A1, A2, B4 and B6 are built as D679 and D680. CI's jobs first ran on
the push of "build(deps): Go 1.26.12, for five standard-library advisories our code reaches": every
job passed, 19 minutes from push to end, the slowest job the lints and Go tests (749 s of its 884 s,
on a new toolchain's empty caches), and each job's setup 90 to 240 s. The push of v0.8.42's batch
passed in 14 min 23 s, and its tag's push, which tests nothing again, took 5 min 13 s (the owner,
2026-12-12): the first release under D680, with no red run. A3 is built (the owner,
2026-12-12): a failed run's record names the steps that failed and the first five tests that did,
and `make gate-times` lists those that failed most. The runs before it name neither. §5 D's turn row is
decided as D681 (the owner, 2026-12-12). Every other change to a gate or a test's assertion waits for the
owner's word.
**Read from:** `main` at "test(web): the skipped row's test presses until a card has focus, not the
row's See all".
**Halves:** [the Go tests](test-audit-go-2026-12-12.md), [the web tests](test-audit-web-2026-12-12.md)
and [what others do](test-audit-practice-2026-12-12.md). Each was read from the code and the kept
timings; none ran a test. What a half inferred and did not measure is marked there.
**Earlier:** [test-regime-audit-2026-10-31.md](test-regime-audit-2026-10-31.md),
[flaky-tests-2026-12-07.md](flaky-tests-2026-12-07.md).

## 1. What happened this morning

| Run on CI | Red in | Cause | Kind |
| --- | --- | --- | --- |
| v0.8.40, three times | the integration tier | the reference scale's wall-clock test, 29% slower there after step 0117 | real, seen on CI's machine alone |
| v0.8.41, the push | `make check`, browser mode in Firefox | `kept-page-rows`: CI's fonts left a card a few pixels off | a test that varies on CI |
| v0.8.41, the tag | check-pr's browser tier | `cast.spec.ts:196`, which had passed seven minutes earlier in the same job | a test out of date, passing by an accident of timing |

Each run ended at its first red step, so each showed one failure, and each fix cost a whole run.

## 2. Where the time goes

### On CI (the tag's run, one job, 36 minutes to its failure)

| Step | Time | Note |
| --- | --- | --- |
| Setup | 3 min | freeing the runner's disk alone is 118 s |
| `make check` | 22.4 min | 2 min here |
| …its lints and Go tests | 8 min | cold caches |
| …vitest | 270 s | 41% tests, 25% import, 19% environment, 14% transform |
| …browser mode | 156 s in Chromium, then 156 s in Firefox | 97% is the workers; the tests are 5 s of each |
| …the whole end-to-end tier | 6.7 min | "no complete browser map" on a fresh runner |
| The integration tier | 127 s | 120 s of it one package, `internal/store` |
| check-pr | 8 min | the tag is `origin/main`, so nothing had changed and every tier was skipped but the end-to-end tier, which ran whole **a second time**, 414 s |

- The end-to-end tier ran twice on one commit in one job. The cast test passed the first and failed
  the second.
- CI's machine meets a batch for the first time at the release: nothing is pushed between
  releases, and the nightly run tests GitHub's `main`, which is the last release.

### Here (the gates' own records since 2026-12-01)

| Gate | Runs | Failed | Passing run | Failing run | Hours in passes | Hours in failures |
| --- | --- | --- | --- | --- | --- | --- |
| `make spot` | 1442 | 33% | 23 s | 36 s | 6.8 | 5.4 |
| `make check` | 799 | 32% | 122 s | 44 s | 32.5 | 5.2 |
| `make check-pr` | 108 | 35% | 366 s | 852 s | 9.1 | 10.8 |

- **check-pr's failures cost more than its passes**, because a failing run ends late. The worst
  streak was five failures and 156 minutes before a pass (12-11).
- **`make check` is over its 90 s budget in two runs of five.** Its two largest steps are browser
  steps: the end-to-end specs a change reaches (median 145 s when it runs, 717 minutes in twelve
  days) and the browser-mode tests (124 s, 453 minutes).
- **A full check-pr is about 920 s:** the end-to-end tier 370 s, revert-red about 150 s, the
  integration tier 140 s, the full lint 115 s, the acceptance run 105 s. They run one after another.
- **The hardware is a third used:** check-pr's median is 3.5 of 12 cores, `make check`'s 4.7.
- **What failed is not kept.** A run's record holds its time and steps, not the step or test that
  failed, so "which tests fail most" cannot be answered from it.

## 3. Findings

### The structure

1. **A release is the first run on a second machine.** Every one of this morning's reds was a
   difference between machines. No amount of faster tests removes that; only running on the slower
   machine earlier, or imitating it here, does.
2. **A run stops at its first red tier, on CI and in check-pr.** CI's steps are one job. check-pr
   skips revert-red when a browser test fails, and the browser tier when a quick tier fails (D424).
3. **CI repeats work.** On a tag check-pr compares the commit with itself, and the end-to-end tier
   runs twice whenever the runner has no browser map, which is always.
4. **The turn's gate holds the two slowest kinds of test.** They were added so a design cycle's
   stale specs are seen before check-pr (the owner, 2026-11-24). The cost is a turn's end of two to
   four minutes instead of one.
5. **The tiers run serially to keep the browsers from load**, which leaves eight cores idle.

### The tests

Full evidence is in the halves; these are the ones that matter most.

| # | Finding | Saves | Needs |
| --- | --- | --- | --- |
| T1 | Every end-to-end film is copied with a fresh modification time; the core waits 30 s for a new file to settle and the title page polls up to 30 s more. Every "1.1 min" test on CI is this wait. | about 3 min of each check-pr and CI run | a test-fixture change |
| T2 | The reference scale's fill sends each row as a new statement: 66 s of a 71 s test. A second test, added 12-11, fills it again; the tier went from 80 s to 150 s. | about 110 s of the integration tier | a fixture change; folding the two tests into one fill |
| T3 | `cast.spec.ts:196` asserts the sender is paused after its own Stop casting. D564 §1 brings a playing film back playing, and a unit test already says so. It passes when the 10 s warm-up film ends inside the 10 s wait. | a red CI whenever the machine is slow | Done (the owner, 2026-12-12: "go with your recommendations"): "test(web): the cast test of the sender's own stop asks for the film back playing, on a film a minute long". The weakening gate did not count it, so it carries no trailer. The warm-up film keeps its 10 s, which two other specs depend on; the test casts a new film a minute long. |
| T4 | `cast.spec.ts:259` has the same trap the other way: it would pass if the film played on, since an ended film reads as paused. | — | Done (the owner, 2026-12-12): "test(web): the cast test of a receiver's own stop asks for a sender paused with film left". |
| T5 | Wall-clock assertions (the reference scale's "a fifth slower", its 50 ms page budget) depend on the machine. The step counter the plan names is not reachable in our SQLite driver; its page-access counters are. | the class of this morning's first three reds | **the page budget is built (the owner, 2026-12-12: "option 1"):** each reference page has a ceiling on the database pages it reads, its count plus a quarter, the same on every machine (identical over two runs here), and the clock's 50 ms is a 250 ms backstop for work that reads no page. The deepest-folder test's "a fifth slower" is now "a fifth more pages read", before step 0117 against after every step (the owner, 2026-12-12: "go with option 1"): 8 to 9% more here, its times logged. |
| T6 | 70 of 96 browser-mode files measure boxes at a fixed window size, in Firefox on CI's fonts. Some compare exact pixels after two animation frames. | the class of the second red | **decided (the owner, 2026-12-12: "go with option 1"):** a count of frames or a fixed sleep becomes a wait on a condition; an exact comparison of pixels stays exact, a tolerance only where a test compares against a fixed number or a recorded failure shows rounding. Then a lint refusing frame counts and fixed sleeps in browser-mode tests is proposed. The first file, `kept-page-rows`, waited on Home at rest (`test-at-rest.ts`) and, exact, showed a defect of the product in Firefox, fixed with it: a skipped row stood 14 px shorter in Firefox than the row drawn (idiosyncrasies.md, "Firefox drops a skipped scroll container's own padding from its height"). The sweep of the other files (2026-12-12) changed seven waits in four files (`app-shell`, `focus-engine-skipped`, `input-walk`, `film-stage`) and found no test red once it waited properly. It left 37 sites as they are: waits that prove nothing happens, the product's own timers waited out, mocked frames, and three in `focus-engine-skipped` (lines 53, 79, 96 before the sweep) whose condition is not known: polling "first tile drawn, last skipped" failed in Chromium. The lint is built (the owner, 2026-12-12: "go with option 1"): `noGuessedWait` in `web/eslint.config.js` refuses a frame or a sleep in a browser-mode test unless the comment disabling it on its line says why, and the 29 lines kept each say so (standards/testing.md §12). |
| T7 | The acceptance run in check-pr holds a fixed 60 s wait for the paused players' downloads to end. Its voice alone is 30 s there, not the 3 min first written here: check-pr's run is half a minute, and the 3 min is the long run's. | up to about 50 s of a check-pr whose batch touches playback | **decided (the owner, 2026-12-12: "wait for the thing itself"):** the test goes on once neither player has fetched a chunk for 5 s, the 60 s its upper limit; built in the next batch that touches playback, where the run shows the saving |
| T8 | `play-timing.spec.ts:72` plays a film to check a page's width, 62 s in each browser. | about 60 s, which T1 took: about 4 s in each browser after it, by the web half's estimate | **closed (the owner, 2026-12-12: "leave it where it is"):** the wait was the fresh film's, and the width is worth checking on the real page in both engines |
| T9 | `internal/core/api` is the unit tier's critical path, 70 s of 78 s uncached; `identify` 50 s (twelve random-library runs); `auth` 28 s (a 600,000-round key derivation per test). | 30–60 s of an uncached Go pass | profiling first; `identify`'s cut weakens a test |
| T10 | Every browser-mode file runs in both engines, also the few that are colour or CSS arithmetic. | up to a third of that tier | the owner's choice of files | **closed, not built (the owner, 2026-12-22: "agreed"):** the five candidates are 5 of 123 files, a few tests each; `follow-support` and `frame-storage` test what differs by engine, and the other three measure layout, where Firefox differs (T6). T9's profiling is the lead's; `identify`'s runs are kept |

**Nothing is proposed for deletion** but the second reference-scale test (T2), whose question
step 0118 answered. Neither half found tests kept alive for their own sake in number; the web half
found seven test-only reset functions in production modules that the allowance list does not name.

## 4. What others do

From [the practice half](test-audit-practice-2026-12-12.md), what fits a project of this size:

- **Performance is asserted in counts, not seconds.** SQLite judges its own speed by instruction
  counts, repeatable to seven digits.
- **A release candidate is tested before it is tagged**, and the tested build is promoted, not
  tested again.
- **Independent suites run as separate jobs that all finish.** Fail-fast belongs to a cheap first
  stage only.
- **A test that varies is a defect.** Sources disagree on retries: Playwright and Gradle offer one
  retry that reports "flaky"; Fowler and DORA say fix or quarantine. This project's standard is the
  second, and I would keep it.
- **A new or changed test runs several times before it is accepted** (Spotify).
- **End-to-end tests that repeat a lower tier's assertion are deleted** (Fowler).

Not worth copying here: learned test selection, merge queues, remote build caches, automatic
quarantine.

## 5. Proposals, in the order I would take them

Each is the owner's to accept, change or refuse.

### A. Find every failure in one run

1. **CI as separate jobs that all finish:** the lints and Go tests; vitest; browser mode; the
   integration tier; the end-to-end tier. One push shows every red, in about the time of the
   slowest job (the end-to-end tier, 7 min before T1) instead of 36 min.
2. **check-pr runs every tier to its end**, as `make inventory` does, and prints one list.
   Revert-red's code part still runs when a browser test is red; it needs only the unit tests
   green. This amends D424.
3. **A gate run keeps what failed** (the step and the first failing test), so the order of steps can
   follow what fails most.

### B. Meet the slow machine before the tag

4. **The release is tested before it is tagged.** The batch is pushed to `main`, CI runs it once,
   and the tag is made on a green commit. A tag's push then runs only the image's build:
   `make release` already takes any passed run of the commit.
5. **A slow-machine pass here, at a batch's close:** the test tiers once inside a container held to
   CI's four cores. It would have shown the cast test; it would not have shown the reference
   scale's red, which was the machine's memory, not its core count. T5 covers that one.
   **Not built (the owner, 2026-12-12: "go with your recommendations").** Held to four cores
   (`taskset -c 0-3`), the browser-mode tests all pass, 1588 of them, in 316 s where twelve cores
   take about 150 s; the end-to-end tier was not run so. T6's lint closes the class in browser
   mode and CI runs before the tag (B4), so a red there costs a round trip, never a release. A CI
   red that looks like the machine's speed is reproduced by hand with the same hold.
6. **CI stops repeating itself:** no branch gates on a tag, and the end-to-end tier once per job.

### C. Make the runs shorter

7. **T1 and T2 first:** about 3 min and 110 s, and neither changes what a test asserts.
8. **T7 and T8:** another 2–4 min of check-pr.
9. **The tiers side by side, each on its own cores.** The browsers get six cores of their own
   (a CPU set, so nothing else can load them); the integration tier, the full lint and revert-red's
   code part share the rest. By my estimate check-pr falls from about 920 s to under 400 s after 7
   and 8; it is not measured.
   **Waits for a measurement (the owner, 2026-12-12: "We'll wait and measure").** After T1 and T2
   check-pr took 198 to 225 s on v0.8.42's batch, which held no server or web code: the browser tier
   150 s, the integration tier 40 s, the full lint 16 s, so side by side saves 55 s at most there.
   The next batch with product code shows what revert-red's code part adds: under the 420 s budget
   this is dropped, over it only that part goes beside the browser tier.
   **Measured and dropped (2026-12-12).** The next batch, with a product stylesheet and its tests,
   passed check-pr in 210 s, half the 420 s budget: the full lint 150 s (16 s where no web file
   changed), the integration tier 51 s, revert-red's code part 32 s, the browser tier 14 s (its
   second run of the batch; 154 s in the first, which failed at 644 s on revert-red). The tiers
   stay in order.

### D. The right test at the right level

| Level | Today | Proposed |
| --- | --- | --- |
| A commit (`make spot`) | tests of what changed, 23 s | unchanged |
| A turn's end (`make check`) | everything quick, then browser mode, then the end-to-end specs reached; 122 s median, often 4 min | the quick part alone blocks the turn; the two browser steps run after it in the background and their failure blocks the next turn's end |
| A batch (`make check-pr`) | tiers in order, stopping at a red one | every tier to its end, side by side (A2, C9) |
| A batch's close | check-pr | unchanged (B5 is not built) |
| A release | CI runs everything again, serially, after the tag | CI runs once, before the tag, as separate jobs (A1, B4) |
| Nightly | CI on GitHub's `main`, which is the last release | of use only if `main` is pushed between releases; the owner's choice |

### E. Tests that are wrong or fragile

10. **T3 and T4:** correct the two cast assertions. T3 carries a `Test-Weakened` trailer, or is
    shown not to weaken: the new assertion is stricter about what D564 §1 says.
11. **T5:** the reference scale judged by SQLite's page counts, the wall clock kept as a logged
    line. This replaces the plan's "judged by SQLite's steps".
12. **T6:** the browser-mode tests that count frames or sleep wait on a condition instead, their
    exact comparisons kept exact (the owner's choice, the table's T6 row), starting with
    `kept-page-rows`' second test.
13. **A changed or new browser test runs five times, once under a slowed CPU, before its commit
    is taken** (in revert-red's browser part, which already runs it).
    **Not built (the owner, 2026-12-12: "go with your recommendations").** None of the three reds
    of 2026-12-12 varies between repeats on this machine, and T6's lint refuses the commonest
    cause of a browser-mode test that varies. It is taken up again when one is seen to vary here.

## 6. What I would not do

- **Retry failing tests.** It would have hidden all three of this morning's causes.
- **Drop Firefox from browser mode wholesale.** Firefox is where layout differs; T10 is the narrow
  version.
- **Cut `identify`'s random-library runs** without the owner weighing it: they are slow because they
  are thorough.
