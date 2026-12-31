> **ABOUTME:** Why the D898–D901 batch's `make check-pr` took 1,318 s (2026-12-31): one locale
> file's revert probe was 983 s of it, because the locale scan has not read `en.ts` since
> 2026-11-21. Proposals 1 and 2, both to gates, were agreed by the owner on 2026-12-31 and are built
> (§4).

# `make check-pr`'s time on the D898–D901 batch

- **Date:** 2026-12-31.
- **Requested by** the owner, 2026-12-31: "I also want an investigation into why the test took so
  long".
- **Builds on:** [check-pr-time-2026-12-14.md](check-pr-time-2026-12-14.md),
  [check-pr-time-2026-12-18.md](check-pr-time-2026-12-18.md).
- **Measured from:** `.git/check-pr/last-results`, `.git/revert-red/lookups.jsonl` (the two
  probes' records at the batch's head), `.git/revert-red/last-timings` and
  `.git/revert-red/background-probe.log`. One cause was checked by running it again alone (§2.3).

## 1. What was measured

The batch: 33 commits (8 `feat`/`fix`/`perf`), 171 files changed, 43 sources probed. The run passed
in 1,318 s against its budget of 630 s.

| Step | Took (s) |
| --- | ---: |
| check-revert-red-code | 696 |
| check-revert-red-browser | 297 |
| test-browser | 190 |
| web-lint-full | 67 |
| test-acceptance-home | 56 |
| test-integration | 31 |
| the rest | about 1 each |

The code step ran 6 jobs over 43 files; its wall time was 691 s. **One file was 689 s of it:**
`web/apps/web/src/locales/en.ts`. The browser step probed only that file: 294 s.

## 2. Findings

### 2.1 The locale scan cannot read `en.ts` (689 s + 294 s)

`revert_red_locales.py` narrows a locale file's probe to the catalogue's own test and the tests
rendering its changed keys. It finds the catalogue by `export const x = {`. Since "build(web): every
export's type is written, by isolatedDeclarations" (2026-11-21), `en.ts` holds `const enOwn = {` and
exports `en` with a written type, so the parser raises `Unparseable` at every revision. The probe
then falls back to its usual runs, as the module's docstring says it should for a file it cannot
read:

| Run | Took (s) | Passed |
| --- | ---: | --- |
| the catalogue's own test, three times | 22 | yes |
| `vitest related`, the first | 271 | yes |
| the web type check | 26 | yes |
| `vitest related`, the second | 368 | yes |
| browser tier | 97 | no (red; a flake, F45: see §4) |
| browser tier, nothing reverted | 197 | yes |

`vitest related` on a locale file is nearly the whole web suite, since 103 of 167 app test files
import `i18n.ts` (test-architecture-2026-10-26.md, finding 4). It ran twice. The change itself was
two keys removed. Every `en.ts` change since 2026-11-21 has paid this; the record holds 294 s for
it before this run too.

### 2.2 The browser tier's red is confirmed by the whole tier again (197 s)

A browser-tier red names no tests the probe can read, so `revert_red_clean.py` confirms it by running
the whole tier with nothing reverted, once per head. That is 197 s to learn that the clean tree
passes, which `test-browser` had shown 3 minutes before, in the main tree.

### 2.3 A 3 s test took 292 s under load

`answer-freshness.ts`'s probe ran the one test file that caught its revert before: 292 s, red. Run
alone with the same revert, the same test fails in 3 s (0.8 s of vitest). The difference is the
machine: it ran beside `en.ts`'s whole-suite `vitest related` runs, on 6 jobs. This is a guess
about the cause, from the timing alone.

### 2.4 The background probe banked part of the batch

Between 09:28 and 10:14 UTC the background probe started eight times; my own gate runs (spot, check,
one e2e spec) stopped it six times. 31 of the 43 files were found from its records ("stale", a
seconds-long check), so it did save time. `en.ts`, `answer-freshness.ts` and 9 others had no verdict
from it and were probed in the foreground.

## 3. Proposal

1. **Read `en.ts` as it is now.** The locale parser takes the catalogue from the module's
   `const <name> = {` that the export spreads, not only from `export const x = {`, and a test
   holds it to the real `en.ts` so the next change to its shape fails at once rather than silently
   widening every probe. On this batch, `en.ts` would have taken the narrowed runs, seconds each,
   in place of the two `vitest related` runs: the code step's wall would have been its next file,
   166 s, and the other jobs would not have run beside the whole suite (§2.3). Whether the narrowed
   runs alone would have turned this revert red, which put back two keys no source asks for, is
   not checked: if not, the browser step's run stays as it was.
2. **Confirm a browser-tier red by its failed specs.** Read the failed specs from Playwright's
   report and run those again with nothing reverted, as a vitest red already is: 197 s → about
   10–30 s.
3. **Not proposed:** smaller batches. The budget already grows with the batch, and the cost here
   came from one file.

With 1 and 2, this run would have been about 1,318 − 690 + 166 − 197 + 20 ≈ 620 s, inside its
630 s budget.

## 4. Built (the owner, 2026-12-31: "Agreed on the proposal questions, and the test fixes")

1. "fix(gates): the locale scan reads en.ts's typed export and the catalogue it spreads": the export
   may carry a type, and a spread name the file does not import is read as a const of its own. A
   test reads the real `en.ts` at HEAD (1,226 leaves). On this batch the scan now finds the two
   removed keys, `problemReport.sent` and `problemReport.tooMany`.
2. "perf(gates): a browser-tier red is confirmed by its failed specs, not the whole tier again":
   the failed specs are read from Playwright's list reporter and run again alone through
   `ORPHEUM_E2E_ONLY`.

**The browser red was not the revert's.** The whole browser tier with `en.ts` at the batch's base,
run alone in the main tree on 2026-12-31, passed (36 and 5 tests). The revert put back two keys
no source asks for, so the red of §2.1's table was a flake; its spec was not kept. It is F45 in
[flakes.md](../../flakes.md), and fix 2 names its spec at the next occurrence.
