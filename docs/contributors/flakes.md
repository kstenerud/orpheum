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

**Named falsely:** 2026-12-21 04:56 UTC, `make check` named F3 for a failure of F5's: its **Seen as**
is also in the stderr headers vitest prints for this file's passing tests ("goes Down from a long
row's 7th poster…"). A test's name is printed for passing tests too, so no name alone is "in no
passing run"; `known_flakes.py` matching only the output's failure lines would end it (put to the
owner, 2026-12-21). Again 2026-12-21 06:49 UTC, for F6's failure, from the same passing headers.
Ended the same day: `known_flakes.py` reads only failure lines, leaving out vitest's printed blocks
and each runner's line for a pass; on the 06:49 log it names F6 alone.

### F5 — `input-pages.browser.test.tsx`, "opens Switch user or sign out from You's list", in Firefox

**Seen as:** `opens Switch user or sign out from You's list by OK with focus on the page`

`AssertionError: expected false to be true` at `input-pages.browser.test.tsx:133`: pressing Left
until focus is in `.listed-pages__list` never got it there.

**Occurrences:**
- Before 2026-12-21, in CI (the lead's handoff, "input-pages Switch user (Firefox, CI)"); no log kept.
- 2026-12-21 04:56 UTC, `make check`'s browser-mode tests in the main checkout, at a load of 8.4
  falling to 6.4; the one failure of 124 files. The screenshot is in
  `.dev/browser-mode-results/failure-screenshots/input-pages.browser.test.tsx/`.

**Seen 2026-12-21 (the screenshot):** the You page drawn with its five rows, and the focus ring still
on **You** in the rail. OK on You opened the page but left focus on the rail, which the test allows
for (`if (!isFocusIn(".listed-pages__list"))`); its fallback then presses Left, which from the rail
cannot reach the page, so once OK leaves focus behind the test can only fail.

**Next step:** find why OK on You sometimes leaves focus on the rail: whether the page moves focus
into the list only if the list is drawn by then (a race a loaded machine loses), against D755 §1's
"with focus on the page". If the code is right to leave it, the fallback's key is Right, not Left.

**Named falsely:** 2026-12-21 06:49 UTC, `make check` named F5 for F6's failure: its name is in the
stderr headers vitest prints for this file's passing tests (F3's **Named falsely**).

### F6 — `popover.browser.test.tsx`, a pop-up on a phone's screen keeps clear of the edges, 🔈 by hover, in Chromium

**Seen as:** `AssertionError: expected 0 to be greater than or equal to 7`

The second `expectClearOfTheEdges` (`popover.browser.test.tsx:179`), on 🔈 opened by hover: its
box's left was 0, not yet laid at its button.

**Occurrences:**
- 2026-12-21 05:50 UTC, `make check`'s browser-mode tests in the main checkout, at a load of 23.9
  (a staging deploy beside it), "its button at the top left"; the one failure of 951. Then the file
  alone, three runs at a load near 14: passed, failed (the same line), passed. `known_flakes.py`
  named F3 and F5 for it, both falsely: their names are in the passing tests' stderr headers (F3's
  **Named falsely**).
- 2026-12-21 06:49 UTC, `make check`'s browser-mode tests in the main checkout, "its button at the
  top right", the same line; the one failure of 951. `known_flakes.py` named F3 and F5 for it again,
  falsely. Then the file alone, six runs beside twelve busy loops (a load near 9), with the pop-up's
  `data-placed` and left logged at the measure: all passed, and each of the 48 measures found it
  already placed. Not reproduced, so the cause below is neither confirmed nor ruled out.

**Cause, read from the code:** the modal layer opens the dialog in a layout effect
(`modal-layer.ts`, `useModalLayer`), and `usePlacedAtOpener` (`popover-placing.ts`) lays it at its
button in a passive effect, after what it holds has focused its choice. A render from a hover, not
a discrete input, may be painted before passive effects run, so the pop-up can be drawn, and
measured, one frame at its unplaced spot: the test polls only for `dialog[open]`. If so a person
may see it flash at the screen's corner too; that is not yet seen on a device.

**Next step:** confirm by the test polling `dialog[open][data-placed]` and passing under load; then
the owner's call (put to the owner, 2026-12-21): lay it in a layout effect as it opens, and again
after its content focuses, so no frame is drawn unplaced.

### F4 — `together.spec.ts`, "the group plays on from one episode into the next together" (D339), in Chromium

**Seen as:** `plays on from one episode into the next together`

The guest plays the second episode but never comes within 200 ms of the host in the poll's 30 s
(290.5 ms at the end): the in-step assertion at the test's end.

**Occurrences:**
- 2026-12-20 ~22:00 UTC, `make inventory`'s whole browser tier, with ten other Watch Together, cast
  and discovery tests failing beside it (a `toBeVisible`, not the in-step check).
- 2026-12-20 ~23:15 UTC, `make check-pr`'s whole browser tier after the D766 batch; passed alone four
  times of four on the same commit.

**Named falsely:** 2026-12-21 05:12 UTC, `make check-pr` named F4 for a failure of
`TestReferenceScale` (stale statistics after step 0122): the test had passed, and its **Seen as** was
in the passing line Playwright prints for it. The same cause as F3's false naming.

**Next step:** at the next failure note the load beside it and whether the offset was shrinking when
the poll ended (a slow catch-up) or held steady (a correction never sent); that says whether the
player or the test's 30 s guesses wrong.
