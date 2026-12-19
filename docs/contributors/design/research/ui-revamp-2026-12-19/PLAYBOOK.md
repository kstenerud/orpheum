# Playbook: the playback and navigation revamp

What to do, in what order, with which checks and which impeccable commands, from preflight to the
last commit. It assumes the package has been integrated as INTEGRATE.md describes and the owner has
agreed the result; until then, do not start Stage 0.

Each stage has: **Enter when**, **Do**, **impeccable**, **Gate** (what must be true to leave it),
and **Write down** (what goes in `progress.md`). Stop at every gate marked **owner** and wait.

## Standing rules for every stage

1. **The rulings win.** `spec/rulings.md` is the owner's. If the code, an older decision or an
   impeccable finding disagrees with a ruling, the ruling stands and the disagreement goes in the
   slice report. Never "improve" a ruling.
2. **When the spec and the code disagree**, or a ruling cannot be built as written, or two rulings
   collide: stop that piece, write the question in `progress.md` under "Waiting on the owner" with
   the ruling's number, what you found and your recommendation, and carry on with the rest of the
   slice if you can.
3. **Build each part once** (`spec/components.md`). Before writing any component, search for one
   that does the job. A second copy of a part is a defect even if it is "temporary".
4. **Delete as you go.** A slice is not done while what it replaces is still in the tree. Each
   brief lists what to remove.
5. **The design cycle governs the looks** (`docs/contributors/standards/design-cycle.md`): defer
   the gate, look on staging, no commits until the owner's go, then `make inventory`, fix, and
   commit in logical pieces.
6. **impeccable advises; it does not decide.** Its findings are input for the slice report. Act on
   one only when it agrees with the rulings and ui.md; list the ones you did not act on, with why.
7. **Never use** impeccable's `bolder`, `colorize`, `delight`, `animate`, `overdrive`, `typeset`,
   `taste`, `frontend-design`, `design-system`, `unslop`, live mode, the Chrome extension, or its
   install hooks. The problems here are structure and state, not styling; the tokens stay.
8. **Fictional names only.** Test data, gallery mock-ups and screenshots use invented titles that
   are in `scripts/media_names.allow`, or none. Never write a title from a real library anywhere.
9. **One slice per session** where the work allows. `progress.md` is how the next session knows
   where things stand; keep it current at every gate.

## The impeccable commands

impeccable comes in two halves:

- **The CLI**, run with npx and no install: `npx impeccable detect <url>` (63 fixed rules, no
  model) and `npx impeccable shot <url>` (desktop and phone screenshots).
- **The skill**, whose sub-commands are prompts you run as an agent: `critique` (scored on
  Nielsen's ten heuristics, findings P0–P3), `distill`, `quieter`, `clarify`, `layout`, `harden`.
  How they are invoked depends on how the owner installed it; Preflight finds out and writes the
  exact form in `progress.md`.

Their output goes under `.dev/impeccable/<stage>/` (ignored by git), never in the tree. What
matters from it goes in the slice report.

`shape` is not used: the spec is the brief it would write.

---

## Stage P: Preflight

**Enter when:** the owner says to start.

**Do:**
1. Read `progress.md`. If a stage is marked in progress, resume it instead.
2. Check the tools, and record each result in `progress.md`:
   - `npx --yes impeccable --version` runs (needs the npm registry; if the sandbox refuses it, the
     owner decides whether to allow it or to go without the CLI).
   - `npx impeccable detect` and `shot` reach staging. Staging's URL is in `orpheum-ops`'
     `staging/README.md`; the screenshots need a headless browser, so check one is present.
   - The skill is installed and its sub-commands can be run. It lives where the owner put it
     (`.claude/` is a gate path, so the agent cannot install it there itself; nor may it add an npm
     dependency without `ORPHEUM_ALLOW_DEPS=1`). If it is not there, ask; do not install it.
   - `./staging quick` works from this checkout.
3. Read the decisions INTEGRATE.md recorded (their D-numbers are in `progress.md`), the plan file,
   ui.md's rules and catalogue, and `spec/`.

**impeccable:** none.

**Gate:** every check passed, or the owner has said how to go without the one that failed.

**Write down:** tool results, the exact skill invocation, staging's URL as a variable name only.

## Stage B: Baseline

**Enter when:** Preflight passed.

**Do:** on staging as it is now, signed in as an admin and as a viewer:
1. `npx impeccable detect` and `npx impeccable shot` on these routes: Home, a library, a title
   page, the player (playing and paused), the player while casting, the player while hosting,
   and a guest's player.
2. Run `critique` on the same set, desktop and phone.
3. Sum both up in `.dev/impeccable/baseline/summary.md`: detect's counts by rule, critique's
   findings by heuristic and priority.

**Gate:** none; this is a measurement. Show the owner the summary in one paragraph.

**Write down:** the baseline counts, and where the summary is.

## Stages 0–7: the slices

Every slice follows the same eight steps. The brief in `briefs/` says what is particular to it.

**Enter when:** the previous slice is committed (or the owner allows overlap), and its brief's
"Depends on" are done.

1. **Reconcile.** Read the brief and every ruling it names. Read the code it touches. Write in
   `progress.md` what already exists, what the brief asks that the code already does, and every
   conflict with the code or an older decision.
2. **Plan.** Write the slice plan into the plan file's section for this slice: the parts to build
   or change, the files to delete, the tests to add (behaviour first: each transition or rule the
   brief lists), and what will need a worktree (server, API or schema; design-cycle rule 3).
3. **Gate (owner): the plan.** Stop. The owner agrees or changes it.
4. **Build in looks.** `touch .claude/.cache/check-deferred`. Build; after each look,
   `npm --prefix web run typecheck` then `./staging quick`, and tell the owner what to look at,
   where, and on which device.
5. **impeccable, on the looks.** Once a look is close (not on every look):
   - `distill` and `quieter` on each screen the slice changed;
   - `clarify` on every new or changed string (labels, notes, errors);
   - `layout` on the phone layouts the slice changed;
   - the brief may add `harden` for empty and error states.
   Triage each finding: act (it agrees with the rulings and ui.md), drop (it contradicts a ruling;
   say which), or ask (it raises something the rulings do not cover). Bring the "ask" ones to the
   owner with the look.
6. **Gate (owner): the look.** The owner says "happy with the look" (design cycle step 4).
7. **Finish.** Follow design-cycle step 4 in full: gallery gets the real part, remove the mark,
   `make inventory`, fix from `.dev/inventory/failures.md`, add the tests the brief lists, update
   ui.md's catalogue and the plan's status, commit in logical pieces. Then:
   - `npx impeccable detect` on the same routes as the baseline; compare. A rule that got worse is
     either fixed or explained in the report.
   - `critique` on the slice's screens; compare with the baseline's findings for them.
8. **Report.** Append the slice report to `progress.md`: what was built, what was deleted (files
   and lines), tests added, detect before → after, impeccable findings acted on / dropped / asked,
   conflicts and how the owner settled them, anything left for later (and where it was recorded:
   `code-debt.md`, `plan-deviations.md`, `verification-queue.md`).

**Gate (owner): the report.** The next slice starts when the owner has read it.

| Slice | Brief | Main rulings | Extra impeccable |
| --- | --- | --- | --- |
| 0 | `briefs/slice-0-parts.md` | components.md | none (no screens yet) |
| 1 | `briefs/slice-1-store.md` | R1, R5, R22, R33–R35, state-model.md | none (no look) |
| 2 | `briefs/slice-2-bar-and-player.md` | R2, R10–R15, R30–R31, R40–R45, R90 | `harden` on the hand-over |
| 3 | `briefs/slice-3-sheet.md` | R3, R20–R26, R32 | `harden` on empty lists |
| 4 | `briefs/slice-4-full-screen.md` | R50–R59 | `layout` on both full screens |
| 5 | `briefs/slice-5-menus-and-sound.md` | R60–R63 | `clarify` on every Settings page |
| 6 | `briefs/slice-6-audience.md` | R4, R70–R72 | `distill` on the title page |
| 7 | `briefs/slice-7-navigation.md` | R80–R82, R30 | `critique` on the whole app |

## Stage F: Final

**Enter when:** slice 7 is reported.

**Do:**
1. `npx impeccable detect` and `critique` on every baseline route, as admin and viewer, desktop
   and phone. Compare with the baseline in one table.
2. Walk the journeys of the audit once more on staging and say, for each, whether its dead end is
   gone: local play; cast to another browser (including no answer in 30 s); start Watch Together;
   the host leaves the player; cast while hosting; end the session; a guest leaves; the phone
   player with a mouse; full screen over a white frame.
3. Search the tree for every copy listed in components.md "Copies to remove"; each must be gone.
4. Set the plan's status, and the decision's "Proven by" items, per the decisions conventions
   (`make check-claims`).

**Gate (owner):** the owner signs off the revamp.

**Write down:** the final table, the journey walk, and what was deferred.
