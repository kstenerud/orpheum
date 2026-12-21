> **ABOUTME:** Whether each step and revert-red probe of `make check-pr` on the D766 batch
> (2026-12-20) ran because what it tests changed, or because a verdict, map or cache it could have
> trusted was thrown away. Measured from the run's log and the revert-red records, against a copy of
> them taken just before. The owner agreed to all five proposals on 2026-12-21, and they are built
> (§8); every change to a gate is the owner's (AGENTS.md rule 2).

# check-pr's verdicts on the D766 batch: needed, or tossed?

- **Date:** 2026-12-20.
- **Requested by** the owner, 2026-12-20: "Make sure the tests it runs actually needed to run, and
  aren't just running because our verdicts are incorrectly being tossed."
- **Builds on:** [check-pr-time-2026-12-18.md](check-pr-time-2026-12-18.md), D190, D279, D681, D765.
- **Measured from:** the first run, `.git/gate-logs/check-pr-verbose.log` of 22:47 UTC (base "fix(together): a page welcomed as a panel is no follower until its roster says it plays",
  head "docs: D767 recorded, the bar's pill in the standard, A138 to A141, and the next batch's finds", six commits); `.git/revert-red/lookups.jsonl`, whose entry
  for that run logs each file's lookup; and a copy of `known-red`, `clean-runs.json`,
  `lookups.jsonl`, `probe-seconds` and the area stamps taken at 21:22 UTC, before the batch's commits.

## 1. The answer

**No recorded verdict was found and thrown away.** But three kinds of result are never kept, or are
lost too early:
- a claimed file's cheap green is kept in no record, so seven files cost ~260 s at every run (§7.1);
- the browser map is emptied before a whole run and restored only on a pass (§5);
- acceptance keeps no pass (§7.2).

One scope rule is also too broad (§3). The longest step of the first run, revert-red, had no verdicts
to keep at all, because the background probe that makes them was off by design all through the batch
(§2).

| Step | Time | Ran on | Needed? |
| --- | --- | --- | --- |
| commit lint, decision status, test weakening, source | 2 s | the six commits | yes |
| integration | 33 s | all 14 packages | **no**: §3 |
| full web lint | 72 s | 1076 of 2007 files | yes: §4 |
| acceptance (home) | 59 s | Watch Together changed | yes |
| browser tier | 192 s | all tests | **partly**: §5 |
| revert-red, code | 1627 s | 71 files, 1 held | yes, but owed to the probe being off: §2 |
| revert-red, browser | — | did not run (the tier failed first) | — |

## 2. Revert-red: 71 files, one verdict to keep, none thrown away

The run's lookup entry (`known()` logs every lookup, `revert_red_known.py`):

| Outcome | Files |
| --- | --- |
| kept: a verdict whose inputs had not changed | 1 |
| stale: a verdict whose inputs had changed | 0 |
| unprobed, "its own change has no verdict yet" | 41 |
| unprobed, "never probed" | 29 |

Not one verdict was found and discarded. The 70 files had none because nothing had made one: the
background probe (`background_probe.py`), which probes each commit as it lands, so that check-pr
finds its verdicts waiting, was off for all six commits. `make inventory` failed at 22:02 UTC and left
`.git/revert-red/sweep-off`, which keeps the probe off until a check-pr passes (the owner,
2026-11-24: a fix sweep's commits would be probed against tests not yet trusted). The batch's commits
landed at 22:32–22:45, inside that window. The probe log's last run is 18:11.

So the probing was needed, as nothing had done it, but it was done in check-pr's wall time (1627 s of
wall time; the lookups' seconds sum to 3102 s across its six workers) and not in the background between commits. The heaviest
were three stylesheets, run in the browser tests that reach them (439 s, 410 s, 390 s).

**Proposal A.** `sweep-off` was meant for an inventory's fix sweep; here it also held through a batch
of feature work that the sweep had nothing to do with. Either:
1. end `sweep-off` when the inventory's own failures pass again (a passing `make inventory`, or its
   failed steps re-run green), not at the next check-pr; or
2. let the probe run while `sweep-off` is there but record its verdicts as the sweep's, which
   check-pr re-probes only if a test the sweep touched changed.

The first is the smaller change. Either is a gate change, so the owner decides.

**Also seen:** two files went green on revert, and the run failed for them: a zero value written out
(`from_trakt.go`) and dead strings removed (`en-discovery.ts`). This is correct: both are now covered
by `Refactor-Only:` trailers.

## 3. Integration: 33 s for a change that reaches none of it

`impact.py integration` gave "api/openapi.json is in no Go package, so it may reach any" and ran
all 14 packages. A file outside every Go package may be one a test reads, so running everything is
the safe guess for a file it knows nothing about. But `api/openapi.json` is known: it is
`make generate`'s output from the handlers, and no integration test reads it (the Go files that do
are unit tests of `internal/core/api`, `internal/archtest` and `cmd/orpheum`, none tagged
`integration`). With it left out, the same change reaches **0 of 14** packages: the nine Go
packages it changed contain no integration test and nothing integration-tagged imports them.

The spec changes whenever an endpoint does, so this widening will repeat on most batches that
touch the API.

**Proposal B.** List `api/openapi.json` with the paths that reach no integration package
(`OUTSIDE_GO` in `impact.py`, or a list of generated outputs beside it), with a test that an
integration-tagged file reading it fails that test. That saves about 35 s per batch.

## 4. The full web lint: 1076 files, as designed

105 web files changed. The lint reached 1076 of 2007 because it re-lints every file that uses an
export whose type changed (`web_lint_reach.cjs`): typed lint rules read those types, so the
re-lint is needed. The generated `web/packages/sdk/src/gen/api.ts` (53 lines added) accounts for 403
of them. Without it, the batch's own sources reach 673. No change proposed: the reach follows real
type dependencies.

## 5. The browser tier: all of it, for want of a map

`impact.py browser` narrows the tier to the tests that loaded a changed client source, using the
browser map. It found "no complete browser map" and ran everything (192 s). The map is not a
verdict thrown away by mistake, but it is thrown away early:

- a whole run (`make test-browser` with no narrowing) empties `.dev/browser-map/` **before** it runs,
  and stamps the new map `complete` only if every test passes on a clean tree (Makefile,
  `test-browser`);
- `make inventory` runs the whole tier (`inventory.py`). Its run at 21:54 emptied the map and failed
  (eleven Watch Together, cast and discovery tests timed out under load), so no map stood;
- check-pr's own whole run then emptied it again and failed on one test (the D339 in-step check, a
  flake: four passes of four alone, now `flakes.md` F4). So no map stands for the next run either.

One failing test thus costs the next run the whole tier, and the one after it, until a whole run
passes. The map a failed run collected is a true record of what every passing test loaded. Only the
failing tests' entries are in doubt.

**Proposal C.** Keep the old map until a new one is complete (write the new one to a side folder
and swap it in on a pass), so a failed whole run leaves the last good map standing. A map of an
older commit is already handled: narrowing compares against the map's commit. A further step, the
owner's call: stamp a failed run's map as complete for every test but the failed ones, and have
narrowing always run those.

## 6. What this run does not show

- `check-revert-red-browser` did not run in the first run (the tier failed first). In the second it
  had nothing owed (1 s).
- Whether `sweep-off` would have kept the probe off for this batch even without the inventory: the
  probe's own log shows no run after 18:11, and the batch began at 22:32.

## 7. The second run: passed in 490 s, and one verdict that is never kept

The second run was on the same code plus one docs commit (`flakes.md` F4, the plan file's note, the
`Refactor-Only:` trailers). Only the docs changed, so every step that ran again with nothing new to
test shows a verdict that was not kept.

| Step | Time | Why |
| --- | --- | --- |
| integration, full web lint | 0 s each | "passed before on the same files, base and toolchain" (`check_pr_steps.py`): kept, correctly |
| acceptance (home) | 58 s | **ran again on the same inputs**: §7.2 |
| browser tier | 157 s | "no complete browser map" again (§5); passed, and the map is now stamped at the new head |
| revert-red, code | 265 s | 64 of 71 kept; **7 probed again**: §7.1 |
| revert-red, browser | 1 s | nothing owed |

The pass removed `sweep-off`, so the background probe is on again.

### 7.1 A claimed file's cheap green is kept in no record

The 7 files probed again all have the verdict CLAIMED: their revert turned nothing red, and a
`Verified-By:` trailer (VQ525, VQ526) claims them. For a claimed file, `probe` runs only the cheap
runs, and `probe_unclaimed`'s docstring says "a green of which is kept in no record". So every run
probes them again, even when nothing they read has changed:

| File | Run 1 | Run 2 |
| --- | --- | --- |
| `icons.tsx` | 224 s | 262 s |
| `play.tsx` | 222 s | 232 s |
| `together-guest-controls.tsx` | 194 s | 228 s |
| `page-live.ts` | 210 s | 214 s |
| `title.tsx` | 167 s | 197 s |
| `cast-remote-choices.tsx` | 25 s | 49 s |
| `locales/en-play.ts` | 19 s | 11 s |

That is 1193 s of probe time and the whole 262 s of the step's wall time in run 2, on code that did
not change. This is the one place in either run where a verdict that could have been trusted was
not kept. It repeats at every check-pr until the VQ items are ticked or the files change again.

**Proposal D.** Keep a claimed file's cheap green like any other green, under its own part (for
example `cheap`), keyed by the trees its runs read. `verdict_key` already keeps greens by part, so
a cheap green is never taken for a whole probe's green. The claim itself is read fresh each run
(`claimed`), so a ticked or withdrawn VQ item still changes the outcome. That saves about 260 s per
check-pr while a batch's claims stand.

### 7.2 Acceptance keeps no pass

`check_pr_steps.py`'s `STEP_INPUTS` lets integration, the full web lint and the browser tier skip
when they passed before on the same inputs. `test-acceptance-home` is not listed, so it ran its
58 s again for a docs-only change. Nothing in the script or its history says it was left out on
purpose.

**Proposal E.** Add `test-acceptance-home` to `STEP_INPUTS` with the browser tier's inputs (all but
`docs/`), unless the owner wants the timing test run every time as a load sample. That saves about
58 s per re-run.

## 8. The proposals, by what they save

| | Proposal | Saves | Where |
| --- | --- | --- | --- |
| D | keep a claimed file's cheap green | ~260 s per check-pr while claims stand | `check_revert_red.py`, `revert_red_known.py` |
| A | end `sweep-off` at the inventory's own green | the background probe's whole benefit, while a sweep is open (here 1627 s) | `background_probe.py`, `inventory.py` |
| C | keep the browser map until a new one is complete | ~120–190 s per run after a failed whole run | Makefile `test-browser` |
| E | acceptance reuses a pass on the same inputs | ~58 s per re-run | `check_pr_steps.py` |
| B | `api/openapi.json` reaches no integration package | ~35 s per API batch | `impact.py` |

All five are gate changes, the owner's to order. No test was removed or skipped.

**Built (the owner, 2026-12-21: "Agreed."),** in one commit, "build(gates): the five proposals of
the check-pr verdict audit":
- D: a claimed file's cheap green is kept under the part `<browser>:cheap`, which a whole probe never reads.
- A: A takes option 1. `make inventory-failed` re-runs only the tiers the sweep-off mark lists. When
  they pass, or a whole inventory passes, the mark goes.
- C: a whole browser run writes its map to `.dev/browser-map.next`. The map replaces the kept one only
  once it is stamped.
- E: `test-acceptance-home` is in `STEP_INPUTS` with the browser tier's inputs.
- B: `READ_BY_NO_INTEGRATION_TEST` in `impact.py`. A test fails if any Go file of an integration
  package names a listed path.
- Not built: C's further step (a failed run's map stamped for all but its failed tests). Nothing was
  asked for it.
