> **ABOUTME:** Where `make check-pr`'s time went on the subtitle batch (973 s against its 420 s
> budget, 2026-12-13), measured from that run's log and the recorded runs of two weeks, and what
> would cut it. A proposal for the owner: every change it names is to a gate (`Makefile`,
> `scripts/`), which is the owner's (AGENTS.md rule 2). Nothing here is built.

# `make check-pr`'s time: where it goes and what would cut it

- **Date:** 2026-12-14.
- **Requested by** the owner, 2026-12-13, of a check-pr that took about 800 s: measure it and
  propose; no gate changes without the owner's word.
- **Builds on:** [make-check-time-2026-11-12.md](make-check-time-2026-11-12.md),
  [gate-throughput-2026-10-26.md](gate-throughput-2026-10-26.md), principles §23, D190, D279.
- **Measured from:** `.git/gate-logs/check-pr-verbose.failed.log` and `check-pr-verbose.steps` of
  the run of 2026-12-13 20:45 UTC, and `.git/gate-logs/runs.jsonl`. The gate's scripts were read
  only where a line says so; what a number's cause is, where it was not read, is marked a guess.

## 1. What was measured

### 1.1 The run of 2026-12-13 20:45 UTC: 973 s, failed

The batch was 32 commits, 41 behaviour-changing source files. The steps that hold the test lock
ran one after another, so the run's length is their sum:

| From (s) | Took (s) | Step |
| ---: | ---: | --- |
| 0 | 51 | before any step starts; the record does not break it down |
| 53 | 39 | `test-integration`, with `web-lint-full` (32 s) beside it |
| 93 | 53 | `test-acceptance-home` |
| 146 | 147 | `test-browser` |
| 293 | 538 | `check-revert-red-code` (failed) |
| 831 | 142 | `check-revert-red-browser` (failed) |

Every other step took under 2 s.

`check-revert-red-code` probed for 1701 s in all on six probe trees and took 535 s by the clock,
because one tree was busy for 501 s of it (94%) and the next busiest for 232 s. The busy tree's
time was one file:

| Took (s) | File | What ran |
| ---: | --- | --- |
| 395 | `web/packages/player/src/animation-clock.ts` | the type check, then `vitest related` twice, 130 s and 237 s, each to its end, nothing red |
| 320 | two stylesheets together | `vitest related` in browser mode, 317 s, red |
| 175 | `web/apps/web/src/ui-gallery.css` | `vitest related` in browser mode, 170 s, nothing red |
| 164 | `web/apps/web/src/over-the-picture.tsx` | type check 31 s, related 48 s (red), related with nothing reverted 82 s |
| under 60 | each of the other 37 files | mostly a type check of about 30 s, red |

The two files that failed the gate are the two slowest to probe: a file no test notices runs every
run it has to the end, where a file a test notices stops at the first red. The last step, 142 s,
ran the whole browser tier once more for `animation-clock.ts` alone, to find again that nothing
went red.

So of the 973 s, about 440 s was spent proving that two files have no test: 395 − 232 = 163 s by
which `animation-clock.ts` lengthened the code step past the next tree, plus the 142 s last step,
plus what the gallery's sheet added (it shared a tree; not separable from the log). Without them
the run would have been about 670 s, still over the budget.

### 1.2 Two weeks of runs

From `runs.jsonl`, 2026-11-29 to 2026-12-13: 146 runs of check-pr.

| | Runs | Median (s) | Slowest tenth from (s) | Hours in all |
| --- | ---: | ---: | ---: | ---: |
| passed | 92 | 368 | 864 | 12.0 |
| failed | 53 | 780 | | 13.6 |

40 of the 92 passed runs were over the 420 s budget. A failed run takes about twice a passed
one, and the failed runs together cost more than the passed ones: a failure is found late, in the
last steps, and the whole gate runs again after its fix.

The passed runs fall in two groups: about 200 to 225 s for a small batch (2026-12-12 10:10 to
13:33), and 700 to 950 s for a large one. The budget fits the first group.

### 1.3 What the record does not hold

- `runs.jsonl` keeps a run's six longest steps, and the run above has no entry for
  `check-revert-red-code`, its longest step (538 s): a failed step seems to be left out (a guess;
  `scripts/check_pr_steps.py` not read). Only the last run's `.steps` file has every step, so the
  two weeks cannot be broken down by step from the record.
- The 51 s before the first step is not broken down.

## 2. What would cut it

Each is a change to a gate and the owner's to decide. In the order recommended.

### 2.1 Tell of a file no test notices when its commit is probed, not at check-pr

**Background.** After each commit the post-commit hook probes that commit's files in the
background (`scripts/background_probe.py`), so check-pr finds them probed. It found, hours before
check-pr, that nothing went red for `animation-clock.ts` and the gallery's sheet (a guess from what
it is for; its log for those commits was not read).

**Consequence today.** The finding is told only by check-pr, after 15 minutes, and its fix (a test,
or the owner's `Refactor-Only` word) is followed by another whole check-pr. On this batch: 973 s
failed, and the run to come.

**Options.** (a) The Stop hook's next turn end names a file the background probe found no test
for, as it names a failed browser step: the lead adds the test, or asks the owner, in the turn
after the commit. (b) As (a), and check-pr fails at its start on a file whose probe verdict stands
and is unchanged since (the same file, the same tests), without probing it again: the failure
costs seconds, not 440. Only a failing verdict is taken from the record; a passing one is still
probed as now, so nothing is trusted that was not run.

**Recommended: (b).** It removes most of the failed runs' cost, which is over half of all
check-pr time, and makes no run weaker.

### 2.2 Start revert-red's code tier beside the test tiers

**Background.** `check-revert-red-code` runs on probe trees of its own, and started at 293 s, after
the integration, acceptance and browser tiers had ended, because all hold the one test lock (the
owner, 2026-11-04: one test run at a time).

**Consequence today.** A passing large batch is about 290 s of test tiers and then 230 s or more of
probing: over the budget by construction.

**Options.** (a) Leave it. (b) Within one check-pr, which already holds the lock as one run, start
the code tier's probes as the integration tier starts. The machine was at a load of 3 as the run
began; the probes are six trees' worth of work, so the test tiers would slow by some amount this
measurement cannot give. (c) As (b) but with the probes niced, as the background probe is.

**Recommended: (c), measured on one large batch before it stays.** Expected, a guess to be
measured: a large passing batch at about 350 to 450 s in place of 520 to 950 s. The risk is the
browser tier's timing tests under load (the shield test failed that way on 2026-12-13); a failure
there would be the reason to go back.

**Withdrawn (D718, 2026-12-14).** This weighed only the tiers' steadiness. A probe counts any
failing test as the revert's red, so load from the tiers could pass a file no test covers; revert-red
stays alone.

### 2.3 Record every step of every run

`runs.jsonl` should hold each step's time and outcome, failed ones too, so the next look at this
needs no guess. Small, and it makes the two above measurable.

### 2.4 Break down the first 51 s

Not measured. The record should say what it is (the snapshot worktree, its `node_modules`, the
base's resolution) before anything is proposed for it.

### 2.5 The budget

**Background.** 420 s is one number for every batch. A check-pr's work grows with the files a
batch changed: 41 here.

**Options.** (a) Keep 420 s and treat a large batch's overrun as known. (b) A budget that grows by
the batch (for instance 240 s and 5 s a changed source file), so an overrun means a step grew, not
that the batch was large. (c) Run check-pr on smaller batches, which the standing rule (principles
§23: an accumulated batch, never a single small fix) discourages.

**Recommended: (b), after 2.1 and 2.2 are in and measured**, since they change what a large batch
costs.

## 3. What this does not cover

`make check` (median 118 s against 90 s) and `make spot` (median 24 s; 249 of 990 over 30 s) were
not looked at again; [make-check-time-2026-11-12.md](make-check-time-2026-11-12.md) is the last
look at the first.

## 4. The batch's full run, 2026-12-14, and a budget proposed from it (D717 §4, D718 §3)

The run D718 §3 waited for: one full `make check-pr` over a batch of 30 commits, on nv3090 with
staging idle. It took **1,143 s**, against the 420 s the `Makefile` holds (`CHECK_PR_BUDGET_S`).

| Step | Seconds |
| --- | --- |
| The tiers that run together (integration, acceptance, the browser tier, the lints) | 237 |
| Revert-red, alone after them | 891 |
| The rest | 15 |

Revert-red probed 22 files on six trees, 3,136 s of probing in all. Its length was one tree's:
`web/apps/web/src/scroll-into-view.ts` took 592 s, because nearly every test of the client imports
it, so "the tests related to it" is nearly the whole suite: 284 s that found no red, then 273 s
with the browser tests, which did. Three more files took 320 to 360 s each for the same
reason. The other trees were busy 29% to 80% of the run.

It failed on one file, `web/apps/web/src/home.css`: the batch changed only a comment in it, inside
a `fix` commit, so no test can fail for it. Every other step passed.

**What this says about a budget.** The run's length follows the slowest file more than the count of
files, and a file is slow when most tests import it. A count is still what can be known before
the run. So:

1. **Proposed budget: 300 s for the tiers, and for revert-red 300 s and 30 s more for each file it
   probes.** For this run that is 300 + 960 = 1,260 s, which its 1,143 s met; a batch of five files
   gets 750 s. A run over it names the step that grew, as now.
2. **Proposed with it: revert-red names a file whose own probe passes 300 s**, in its account of
   the run, since such a file is what sets the run's length. This run had four.

Neither is made: the budget is a gate edit, which waits for the owner's `Gate-Changed:` wording.
