> **ABOUTME:** Why `make check-pr` took 3158 s on D740's UI batch (2026-12-18) and `make check` 400–600 s
> the same day, and what six tests that fail only under load wait on. Measured from that run's log
> and `runs.jsonl`; the flakes diagnosed from their code. A proposal for the owner: nothing here is
> built, and every change to a gate is the owner's (AGENTS.md rule 2).

# check-pr's time and the load flakes, D740's batch

- **Date:** 2026-12-18.
- **Requested by** the owner, 2026-12-17: after the UI batch, diagnose check-pr's overruns and the
  tests that fail under load.
- **Builds on:** [check-pr-time-2026-12-14.md](check-pr-time-2026-12-14.md), D190, D279, D681.
- **Measured from:** `.git/gate-logs/check-pr-verbose.log` of the run of 2026-12-18 16:11 UTC (kept
  at `/yoloai/cache/check-pr-audit/2026-12-18T1611Z/`) and `.git/gate-logs/runs.jsonl`.

## 1. check-pr: 3158 s, failed

| Step | Time |
| --- | --- |
| lint, docs, decision status, test weakening | 4 s |
| integration | 37 s |
| acceptance (home) | 54 s |
| browser tier | 177 s |
| revert-red, code | 2186 s |
| revert-red, browser | 692 s |

Revert-red is 91% of the run. Three things made it long:

1. **The batch was large:** 121 commits and 210 behavioural files, against some 20–40 files on
   the batches of 12-14 to 12-16, whose passing runs took 500–900 s.
2. **Every file that went unheld walked the whole probe ladder.** A file a test notices goes red on
   its first cheap probe, in a few seconds. A file nothing notices runs every probe in turn: the
   type check, `vitest related` twice, the catalogue's test, then the browser tier. That came to
   711 s for `together-group-plays.ts`, 663 s for `together-debug.tsx`, 403 s for `set-up.tsx` and
   292 s for `en-settings.ts`. The stylesheets' halving took 581 s and 534 s for its two groups.
   The 14 unheld files account for most of the 2179 s critical path, on `wt-0` at 100% busy
   against 63–72% for the other five trees. All 14 are held now (the commits "test(web): ten
   sheets' looks in the playback batch are held by browser tests" and "test(web): hold the link
   guest's end, …").
3. **The machine was shared:** the load was 32.8 at the start. Of the run's CPU, 16554 s was the
   gate's, 4053 s other work in this sandbox and 4929 s other sandboxes on the host. Browser-tier
   probes run one at a time, and the browser step spent 1038 s of its 1745 s of probing waiting for
   that tier.

**The cause under all three: the background probe was dead.** The post-commit probe should have
found each unheld file within minutes of its commit. Its log ends at 2026-11-30 04:55 UTC: an asker
killed while it waited had left `.git/revert-red/stop` behind, and every run since obeyed it and
probed nothing. "fix(scripts): a stop its asker left behind dying no longer holds the background
probe off, …" makes a stop count only while its asker holds a lock the kernel frees when it dies,
and the turn's end now says while `background-off` or `sweep-off` holds the probe off.

**What would cut it**, for the owner. The owner's answers, 2026-12-18: (a) is dropped, because a file
changed in several slices would be reverted once per run; (b) waits until the living probe is seen
still to miss files; (c) and the browser tier's parallelism are queued, to be measured first.

- (a) **Smaller batches.** Revert-red's time grows with the number of files it reverts, so a
  check-pr per slice, or per two or three, would spread these 3158 s into runs near the 630 s
  budget. This trades against the owner's "check-pr once at the batch end" (principles §23).
- (b) **Find an unheld file before check-pr.** `make spot` could warn when a commit typed
  `feat`/`fix` changes a stylesheet or a TypeScript file and adds or changes no test that imports
  it. That is cheap, and only a hint: revert-red stays the proof.
- (c) **Stop an unheld file's ladder sooner.** When the browser tier will run anyway, the second
  `vitest related` (202 s and then 445 s for `together-group-plays.ts`) could be skipped. This is to
  be measured before it is proposed as a gate change.
- (d) **The browser tier, one probe at a time, waited 1038 s.** Two ways to measure, queued: two
  browser-tier probes at once, each worktree's servers on its own ports; or a revert's browser
  probe run in one engine (Chromium), with all three engines kept for the unreverted tree.

**The run after the 14 were held** (17:36 UTC, 1467 s, failed) found two more files unheld, both
behaviour-free in any state a browser reaches: `player-overlay-state.ts` still sets controls from
fields no caller passes any more, and `together-guest-cast.tsx` moved onto `BrowserCastEntry`, which
differs from the two entries it replaced only where Chrome's picker and AirPlay are offered together,
which no browser does. Both are claimed `Refactor-Only:`. Its one other failure was
`play-group-reports.test.tsx` timing out at 15 s with nothing reverted, finding 4's class below.

## 2. make check: 400–600 s

`runs.jsonl` for 2026-12-18 shows these passing run times:

| Target | Runs | Times |
| --- | --- | --- |
| `check-turn`, the Stop hook's blocking part | 14 | 27–179 s, median about 55 s |
| `check-browser`, its two browser steps after the turn (D681) | 3 that ran | 7, 310, 340 s |
| `check`, the whole target the lead ran before each merge | 22 | 15–627 s |

The 400–600 s runs are the whole `make check` that the lead ran in the foreground before each
merge, browser steps and all. The turn's own budget is met but for two runs under load (139 s and
179 s). The overrun is the lead's choice of target. When an agent's branch has passed the turn's
check, and the browser steps were run in the background, the merge needs `check-turn` plus
`check-browser`. Running them in that order would let the lead go on while the browser steps run.

## 3. The tests that fail under load

These are diagnosed from their code and the logs. Only the first was reproduced, under 36 busy
processes at a load of about 32. What came of each, 2026-12-18: 1 is D750, 2 and 4–6 are built (the
commits "test(web): a page is at rest once three readings agree over frames drawn, …", "test(web): the
settle gives up inside a test's 15 s, …" and "test(web): a row's menu's named action is waited for
before it is clicked"), and 3's cause is still open.

1. **`TestServe_AConfirmedFilmCopiedElsewhereAndDeletedKeepsItsTitleAndNoOther`** (`cmd/orpheum`):
   **a real priority inversion, not a slow test.**
   - **What happens:** the film's read leaves a field look and a trickplay run queued, both in the
     idle scheduling class (D739, `internal/node/execx/process_linux.go`). On a busy CPU they get no
     time, but they keep the device's single reader (`internal/nodeproto/limits.go`). Only
     play-driven work takes the reader from them (`internal/node/agent/working.go`), so a scan's
     listing waited 28.7 s and used up the test's 30 s limit. Alone it took 0.36 s.
   - **Impact:** a scan on a busy production machine waits the same way.
   - **Proposed:** a waiting listing or look pauses idle work on its device, as play does. That is
     the owner's call, beside D741 §4. The test could also wait for the background work to end
     before deleting the film.
   - **Built:** D750. Spinning and unknown disks start at two readers, idle work never holds a
     device's last one, and a waiting job that is not idle work pauses the idle work.
2. **kept-page-rows "finds Home as tall as it left it on Back"** (Firefox).
   - **Cause:** `test-at-rest.ts`'s `measuredAtRest` takes two equal readings 50 ms apart as rest,
     with nothing to prove a frame was drawn between them. A loaded browser can be measured before
     the rows near the view are laid out.
   - **Proposed:** count readings only across successive `requestAnimationFrame` callbacks. That is
     a condition, not a guessed wait.
3. **The rail's Escape ring** (`navigation-rail.browser.test.tsx`, near line 632).
   - **Cause:** the close Escape asks for can land after the ring check, or a late Back from
     `holdBack` closes the panel without the key. The earlier guess, moving `isClosedByKeyRef`'s
     reset into a layout effect, is unlikely to be it: a click's effects run at once.
   - **Proposed:** wait for the panel to be hidden before checking the ring.
   - **Found when building it:** the test already waits for the panel to be hidden, so this is not
     the cause. A late Back from `holdBack` (`isClosedByKeyRef`, `navigation-behaviour.ts`) is the
     likeliest one left. Not fixed.
4. **`app.test.tsx`, ~25 tests timing out together.**
   - **Cause:** the unit tests' 15 s timeout (`web/vitest.config.ts`) is shorter than the helpers'
     own 60 s settle (`test-dom.tsx`). A test abandoned at 15 s is not stopped, and its work runs
     on into the next tests. The helpers' "quiet" check (~15 ms) can also end before a lazy
     screen's code arrives.
   - **Proposed:** make the two limits agree, and have the settle wait on pending lazy loads. The
     timeout is in a gate file.
   - **Built:** the settle gives up at 12 s, inside the 15 s, and waits for a lazy screen's code.
     `play-group-reports.test.tsx`'s stall report still timed out once at 15 s in check-pr's
     third run, with nothing reverted. Not yet diagnosed.
   - **Built too (2026-12-19):** a tree a failed test left drawn is taken down before the next
     test, in the unit and the browser runs alike (`test-mounts.ts`, the commit "test(web): a tree
     a failed test left drawn is taken down before the next test"), so one failure no longer runs
     on into the tests after it.
5. **your-libraries "moves a row by its menu's named actions".**
   - **Cause:** the same 15 s limit, over some 14 click-and-settle rounds; or it reads the menu
     before its options are drawn.
   - **Proposed:** as for 4, and wait for the named option before clicking it.
6. **`poster-rows.browser.test.tsx`**, red in a revert-red probe and green on its re-run.
   - **Cause:** the same `measuredAtRest` weakness after a scroll, and focus checks made at once
     after a key, with no poll.
   - **Proposed:** the frame-based `measuredAtRest` (2), and a poll around each such check.
