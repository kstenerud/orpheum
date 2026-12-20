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

**Seen as:** not yet known: the occurrence's output was not kept.

**Occurrences:**
- 2026-12-20, a web test run under load during the dependency graph's batch; passed alone.

**Next step:** at the next failure keep the failed log's lines here and set **Seen as** from them;
then find what the overlay waits on that a loaded machine delays.

### F3 — `poster-rows.browser.test.tsx`, "goes Down from a row's 7th poster", in Firefox

**Seen as:** `goes Down from a row's 7th poster`

**Occurrences:**
- 2026-12-16, a whole-tier browser run during the forms audit's batch; passed alone.

**Next step:** find what the test waits on that a loaded machine delays (a poster's measure, a
scroll's end), and whether the code under test or the test guesses at it.

### F4 — `together.spec.ts`, "the group plays on from one episode into the next together" (D339), in Chromium

**Seen as:** `plays on from one episode into the next together`

The guest plays the second episode but never comes within 200 ms of the host in the poll's 30 s
(290.5 ms at the end): the in-step assertion at the test's end.

**Occurrences:**
- 2026-12-20 ~22:00 UTC, `make inventory`'s whole browser tier, with ten other Watch Together, cast
  and discovery tests failing beside it (a `toBeVisible`, not the in-step check).
- 2026-12-20 ~23:15 UTC, `make check-pr`'s whole browser tier after the D766 batch; passed alone four
  times of four on the same commit.

**Next step:** at the next failure note the load beside it and whether the offset was shrinking when
the poll ended (a slow catch-up) or held steady (a correction never sent); that says whether the
player or the test's 30 s guesses wrong.
