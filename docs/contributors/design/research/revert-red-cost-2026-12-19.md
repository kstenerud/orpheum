# What revert-red costs, and what test-first would buy (2026-12-19)

The owner asked whether revert-red should give way to red-green (test-first), given how long it
takes: "I'm not saying that I want to go to test-first, but I do want the data and an honest
assessment of what it would actually buy when dealing with LLMs." This note holds the data and the
assessment. It decides nothing; the gate is the owner's.

## The data

Sources: `.git/revert-red/background-probe.log` (every background probe since 2026-11-24, about 25
days), `.git/revert-red/probe-seconds` (the last time each file's probe took), `last-timings` (the
last run, per run kind), and `.git/gate-logs/check-pr-verbose.steps`.

**Runs.** 748 background probes started. 275 ran to a report. 355 were stopped by a newer commit or
by a gate run of the gate's own, after 44,272 s (12.3 h) of wall time in all. A file that finished
keeps its verdict (`known-red`), so the loss is the probes in flight at the stop, an unmeasured
part of that 12.3 h and most likely the long `related` runs. The rest found nothing to probe.

**Wall time of a finished run.** Median 65 s, 90th percentile 413 s, longest 1,929 s (32 min).
Together the finished runs took 12.5 h of wall time and 21.9 h of probing across the worktrees.
A `make check-pr` whose batch the background probe has already covered spends 74 s on
revert-red (the run of 2026-12-18).

**Per file** (the last probe of each of 1,217 files):

| Kind | Files | Median | 90th pct | Longest | Sum |
| --- | --- | --- | --- | --- | --- |
| Go | 547 | 1.5 s | 6.6 s | 130 s | 51 min |
| web `.ts` | 402 | 8.2 s | 56 s | 402 s | 173 min |
| web `.tsx` | 210 | 9.1 s | 49 s | 205 s | 65 min |
| stylesheets, alone or in batches | 33 | — | — | 258 s | 29 min |

Go is cheap. The web is where the time goes, and within it, a few widely imported modules
(`focus-navigation.ts`, `scroll-into-view.ts`, the sdk's `index.ts`). In the last run,
`vitest related`, every test that reaches the file by any chain of imports, took 739 s of the
run's 1,071 s of probing (69%).

**Findings.** Over the 275 finished runs, distinct files by outcome:

- 299 were covered: a test went red when the file's change was reverted.
- 255 were load-bearing only at compile time.
- 37 were changed with nothing to notice: no test went red when the change was reverted. These
  are what the gate exists to find. They came up 310 times; a finding stays until it is fixed or
  exempted, so most recur from run to run.
- 3 were not checked, in 4 runs' sections of the log. Their probe failed with nothing reverted, so
  a red says nothing. A first count said 14; it counted lines, not sections (corrected the same
  day). One was a stylesheet's browser-mode stack of 2026-11-28, long gone; one,
  `play-group-shell.test.tsx` failing on the base, came up 12 times and was fixed by the commit
  "test(web): the guest's page says "video" in the hello or a role message, whichever opens
  first"; one, a stall test in `play-group-reports.test.tsx`, failed in a single run and passes
  alone and in `vitest related` at that run's commit: a transient under load.

## What test-first would buy with LLM agents

**What it gives.** Test-first gives an agent a target before it writes code: a failing test that
states the behaviour. It is the strongest thing it buys, and it is real. An agent that wrote the
test first has had to say what "done" means before it could claim it. That catches a
misread task early, before the code is shaped around the misreading. Its red is also cheap: only
the new tests run, against the old code.

**What it does not give, with agents in particular:**

1. **The red is self-reported.** Nothing records that the test failed before the code existed.
   Agents claim steps they did not take; this repo's agent-failures log is the record of it.
   Unchecked, "I saw it fail first" is a prose rule, and a prose rule is followed unevenly
   (agent-failures A8).
2. **The first red is usually a compile error.** In Go and TypeScript, a test of a function that
   does not exist yet fails because the function does not exist. That says nothing about the
   behaviour. Revert-red already sorts this out: 255 files were load-bearing only at compile time.
3. **It does not see code the test does not ask for.** Agents over-build: an extra branch, a
   neighbouring file changed "while here". Test-first pins what the test asks and nothing else.
   The 37 files revert-red found are this kind, changed alongside a tested change, and test-first
   would not have flagged them.
4. **It does not stop a test that mirrors the code.** An agent writing the test and then the code
   tends to write both from the same plan, whichever comes first. Neither order checks the
   meaning.

**Honest summary.** Test-first improves how an agent works. It does not check what the agent
delivered. Revert-red checks the delivered diff, file by file, whoever wrote it and in whatever
order. Swapping one for the other trades a mechanical check for a habit. With agents, that is the
trade this repo has learned not to make.

## Cheaper ways to cut the time (proposals, each the owner's)

1. **A red-on-base pre-step.** This is the mechanical form of test-first. Run the batch's added
   and changed tests once, against the base's sources. Each test must fail there, other than by
   compile error. It is one run, not one per file, and it catches vacuous new tests early. It does
   not replace the per-file probe; it puts the test-first discipline into the gate.
2. **The batch's own tests first.** Before `vitest related`, try the tests the batch added or
   changed, browser-mode included. They are the likeliest to go red, and a red there makes the 69%
   spent on `related` unnecessary. The probe now tries direct importers outside browser mode, then
   the type check, then `related`.
3. **Stop less.** Half the background runs were stopped, and each stop throws away its probes in
   flight. A gate run could take over a background run of the same range rather than stop it, and
   a new commit could queue its files behind the running probe rather than restart it. First
   measure how much of the 12.3 h was in flight.
4. **Fix the base-red tests.** The files that are never checked fail at the base. Fixing those
   tests gets back a full probe per file per run and the signal the gate was not giving.

## What came of them (2026-12-19, the owner's go: "can we do the cheaper changes now?")

1. **Red-on-base: not built.** It adds a run rather than saving one: the per-file probe still runs.
   And a test that rightly passes on the base fails it: a test added for coverage of old
   behaviour, or for a refactor, which is legitimate.
2. **Built.** A changed web file's probe tries first the tests its batch added or changed that
   reach it by imports, then the browser-mode ones, before the direct importers, the type check and
   `related` (`batch_tests_first`, scripts/revert_red_web.py).
3. **Measured, not built.** 357 runs were stopped, 351 for a gate run of the gate's own; a stop
   lands most often early (143 within 30 s of the start). The probes in flight at a stop had run
   about 58 s each on average (the length-weighted mean of a file's probe, 15.6 s mean over 1,217
   files), so the loss is about 7 h of probing over the 25 days (4.5 h to 11 h by the bounds taken),
   not 12.3 h. Pausing a probe instead of killing it trips its timeouts on resume. Letting the
   probes in flight finish, starting no new one, would keep most of it at the cost of loading the
   gate run's first minute. Not built (the owner, the same day): the 7 h is background time no one
   waits on, a finding come later; letting probes run on would load `make check`, which blocks every
   turn (1,576 runs since 2026-11-24, median 82 s, 74.5 h in all). The time revert-red costs a person
   is check-pr's own probing of what the background had not covered: a median of 453 s over 35 runs,
   4.8 h in all, against 74 s for a covered batch. How much of that the stops cause is not known;
   measure why check-pr finds a batch unprobed before changing anything there.
4. **Done already**, by the shell test's fix above; the stall test's red did not recur.
