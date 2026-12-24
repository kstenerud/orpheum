# Slice 6: overview and diagnostics

**Goal:** what is left of System splits in two, and Needs attention becomes Overview.

- **Rulings:** K10–K14, K17, K60–K66. **Mockups:** `overview`, `overview-trouble`, `phone-overview`,
  `diagnostics`.
- **Depends on:** slices 3, 4 and 5. Check that System holds only what this slice moves.

## Server work, in a worktree

1. **Checks:** a finding gains a short sentence for a person, beside `check`, `detail` and `action`.
   Every check in `doctor` needs one: list them in the plan gate.
2. **Disks:** `DiskBody` gains an id, the same for paths on one disk, so one disk is one line.
3. **Groups:** the attention answer's groups become the entries' (`problems.md`).
4. **New kinds:** a new problem report with its "seen", stuck work, too slow to convert, wrong links.
5. **Copy details:** the scrubbed facts and recent errors, from the shareable report's own scrubber. If
   making and then deleting a problem report serves, propose that instead.
6. The new routes in `routes.go` and `client-routes.json`.

## Build

1. Overview (K10–K14): Server's first page, its count on the entry and on the rail as today.
2. Diagnostics' index and pages. This machine is at `/system`, Activity at `/jobs`.
3. The locked machine (K17), the states of a machine not connected, and several machines.
4. Resource use as a chart with its figures as text.

## Delete

`system.tsx`'s page and what is left in it, `needs-attention.tsx`'s sections, `developer.tsx`'s page.

## Tests

- Nothing wrong: Overview says so and fits 390 × 844 without scrolling.
- Each kind in `problems.md` marks its entry and leads where the table says: one table test.
- A locked machine: Overview's action reaches "Run without confinement…", which still asks first.
- Two folders on one disk are one line.
- Copy details holds no name of a person, video or folder from the fixture (the scrubber's own tests).
- `system*.test.tsx`, `node-*.test.tsx`, `attention-lines.test.ts`, `unknown-failures.test.tsx`,
  `jobs.test.tsx`, `cast-start-sign.test.tsx`, `play-timing.spec.ts` (hardware encoding on System) and
  `needs_attention_pages_test.go` pin today's shape.

## Ask at the plan gate

The threshold for wrong links; the checks' sentences; what the count on Overview counts, problems alone
or notices too.
