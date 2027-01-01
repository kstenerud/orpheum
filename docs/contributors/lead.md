> **ABOUTME:** How the lead agent works in this project: the owner's standing rules on cost,
> agents, gates, commits, staging and design questions, each with the incident behind it. Read the
> section for the job at hand, not the whole file. Agents' own rules are in `AGENTS.md`; this file
> is for the session that runs them.

# The lead's handbook

The lead is the agent session the owner talks to: it plans, briefs agents, merges, deploys and
reports. These rules come from the owner's corrections (most cite the date said); before 2026-10-31
they lived in the lead's private memory, which is outside the repository and unseen by reviewers.
Machines and access are in the sibling repository `orpheum-ops`, file `machines.md`.
Its table "Devices for testing: who can drive what" is read before a verification-queue item is
written and before a check is said to wait on a device or on the owner: what the lead can walk, it
walks, and the item gives the owner only the rest (the owner, 2026-12-03; agent-failures A111).
The current work is in `.claude/standing-orders.md` and the plan files.

## 1. Tokens and context

Cost is (model calls) × (context per call): every call re-reads the whole context. Measured
2026-10-31 (plan file "Token use",
[`navigation-and-widgets-answers-2026-10-27.md`](design/plans/navigation-and-widgets-answers-2026-10-27.md)):
cache reads were 85% of the bill, agents 77% of it.

- **Keep tool output small.** Ask for the lines needed (`grep -n … | head`, `sed -n a,bp`), never a
  whole table to read by eye. Analysis is a script that writes its result to a file and prints the
  conclusion.
- **Fewer, fuller calls.** Related reads and greps in one command.
- **Wide read-only sweeps go to an Explore agent**, whose reading never enters the lead's context.
- **A fresh session per phase** (a batch, a merge round, a move), with the handoff memory (§10); never a day
  on one context.
- **At most 2–3 agents at once**, more only when the owner asks for that scale (2026-10-26: seven
  Opus agents took the whole 5-hour quota and 20% of the week; 2026-10-31: fifteen took the week to
  91%).
- **No polling loops**, for agents or for gates: wait for the notification.
- **Measured again 2026-12-14**
  ([`token-use-audit-2026-12-14.md`](design/research/token-use-audit-2026-12-14.md)): one lead session
  of 2,546 calls was 73% of two days' use, compacted 45 times, each leaving about 85k; two thirds of
  its cost was re-reading the context. From it:
  - **A batch's end is a session's end.** A compaction is for the middle of a phase, never a way to
    keep one session for days.
  - **What a compaction loads again stays small:** a line of the memory index is one line of at most
    200 characters, a handoff's history stays in its file, and a summary points at `CLAUDE.md` and
    this file rather than saying their rules again.
  - **`make spot` passes before a turn ends**, and no scratch edit is left in the tree: 102 turns
    ended into a red gate, each several calls at the full context.
  - **A turn does not end moments before a background task does:** the next read with it, or other
    work until it ends. 199 wake-ups read the whole context for one line.
  - **A device walk is one script that prints a verdict**, kept on the machine that runs it, not a
    probe at each step.
  - **A single replacement is an Edit**, a script only for many at once.
- **Measured a third time 2026-12-15**
  ([`token-use-audit-2026-12-15.md`](design/research/token-use-audit-2026-12-15.md)): the rules above
  were a day old and the lead's session was again three quarters of the use, 2,485 calls, half of them
  small reads by the shell. A compaction now comes at about 116k and leaves about 48k, so the lever is
  the number of calls, no longer the session's length. From it:
  - **What is needed is fetched in one message of parallel Read calls**, with an offset and a limit, not
    by a shell command per slice; a shell's batched output is cut at about 2 KB and read again.
  - **A slice of a plan is built by an agent**, the lead reading its report: eight slices built by the
    lead were 910 calls, 38% of the day.
  - **The lead's calls are counted for it** since the owner's last message, and said at 150 and at each
    doubling, and to the owner at the turn's end ([`hooks.md`](hooks.md), "On cost"). After a week,
    the counts say whether more than saying is worth building.
- **A token audit is made each day** while the owner asks for it (2026-12-15), and written into
  [`token-audit-log.md`](design/research/token-audit-log.md): what was changed, and what the next day's
  measurement showed of each change. Its "How a day's entry is made" is the method.
- **The hooks hold the limits, not memory:** the prompt hook warns past 120k of context and asks for a compaction
  at the next phase boundary (one costs about $0.50, paid back over about 25 calls: never mid-step or
  before a short stretch), an agent launch
  needs a model and a free slot of three, an agent past its call budget is told to stop (§2) ([`hooks.md`](hooks.md), "On
  cost"). At a batch's end, read `python3 scripts/token_usage.py --since <the batch's first day>` and put
  its totals in the batch's report.

## 2. Agents

- **Model by the job:** Sonnet for mechanical work (renames, test fixes, docs, small features with a
  clear brief), Opus only for design-heavy or wide-reaching work; read-only searches on Explore.
- **Small changes the lead makes itself.** A "small" logging change briefed to an agent took 41
  minutes and 269 tool calls (2026-10-29); the same kind of fix done directly took 10.
- **A brief names the files, the mechanism and the exact report text**, drops optional parts, and
  says: end at `make spot` (the lead runs `make check` once at the merge), no polling, never walk
  `/` (`find / -path /tank -prune -o …`), regenerate generated files rather than edit them, classify
  each value it adds (setting, config key, constant: §7).
- **A brief states its call budget** on a line of its own, `Call budget: N` (150 when it states none;
  `scripts/call_budget.py`). Size it to the work: two of three schema rounds stopped at a flat 150 with
  their work uncommitted (2026-11-05). The hook warns the agent at four fifths to land its stage, and at the
  budget it commits, reports what is left with its estimate of the calls the rest needs, and stops. A small
  remainder: resume the same agent (SendMessage, its context intact) with a new `Call budget:` line. A large
  one, or a context already long: a fresh agent from the committed state. An agent's calls over all its runs
  never pass twice its brief's budget. `scripts/token_usage.py` sets each agent's calls against its budget:
  read it at the batch's end and size the next briefs from it.
- **Every agent that can edit gets `isolation: "worktree"`**; read-only work goes to Explore
  (2026-10-26: five agents in one tree starved commits for 90 minutes; 2026-10-31: one sharing the
  tree failed the Stop hook three times, so `pre_agent.py` now refuses the launch). The lead rebases each finished branch onto main and fast-forwards. Each agent
  gets its own D-number range, with "Reserved" entries committed on main first (check-docs fails a
  numbering gap), and its own block of VQ numbers.
- **A wire or schema decision gets an independent design first** (D910 §3). Before recommending one,
  brief a fresh agent (Opus, read-only, so Explore or Plan) with the problem alone: what is wrong, the
  code it lives in, and that raising the protocol, adding a migration or changing an API costs nothing
  here. Don't include the lead's proposal. If its clean form differs from the lead's, the owner sees both,
  with what in the code makes the clean one dear, if anything does. D908 §2 kept a released version by
  reusing a status; the clean form was a field of its own (A158, D909).
- **In a worktree, install web dependencies for real** (`npm --prefix web ci`); a symlinked
  `node_modules` gets emptied by `npm ci` through the link (2026-10-01).
- **Never stage beside an agent working in the same tree:** its commit takes the whole index
  (2026-09-30), and a bare `git add -A` takes its half-written files (2026-10-05). Stage by path.

## 3. Gates and test cadence

The owner (2026-10-27): "Every second added to our dev cycle reduces our velocity quadratically. The
optimal dev cycle cadence is 30 seconds. It can still be acceptable up to 5 minutes, provided the
protection really is worth it."

- **While working:** the change's own narrow tests. **A commit** runs `make spot`. **The turn's end**
  runs `make check` (the Stop hook): its quick part blocks the turn, its browser steps run after it in
  the background and their failure blocks the next turn's end; never close a batch or propose a
  release on a background run still going, check-pr runs those tests itself (D681). **One `make check-pr` per batch**, before the owner applies,
  never per item (2026-10-01, again 2026-10-11).
- **check-pr's budget is 5 minutes.** Measure every run's wall time and report an overrun; omit
  `BASE=` (an old base re-probes every commit since). While it runs it works in its own tree under a
  lock: edit freely; if it fails, `git stash`, fix, commit, `make check-pr-failed`, `git stash pop`.
- **Fail fast:** `make spot` lints the changed Go packages (since 2026-10-31: four gate runs in one
  session went to line lengths) and the changed web files, and type-checks the web (since 2026-11-24); `make fmt` before `make check`; chain with `&&` and `set -o pipefail` (a `make check | tail`
  once let a failed check commit). A load-flaky failure is diagnosed by running the one test alone,
  never retried blind.
- **Slow tests:** find out why, fix it when cheap, record the mechanism in
  [`test-weight.md`](test-weight.md). A regime-wide audit happens when the owner asks (2026-10-31).
- **No gates while the owner tests on staging** (it shares the sandbox's CPUs; three times a gate
  run spoiled a live test). "Watching now" counts. After a deploy, check staging's core log for a
  non-headless browser before any heavy run, and run heavy measurements under `nice -n 19`.
- **Design cycles defer the gate** for the whole cycle:
  [`standards/design-cycle.md`](standards/design-cycle.md).
- **Run gates through `./dev` with the dev loop's exact `ORPHEUM_DEV_*` environment** while a loop is
  up, or `./dev` replaces the container and kills the loop (2026-10-01). Stop a loop with
  `./dev --stop` before starting another.

## 4. Commits in the sandbox

The owner takes commits out with `yoloai apply` (`git am`); branches do not travel, tags do with
`--tags`.

- **Never rewrite a commit** (amend, reset, rebase of made commits): fix forward (2026-09-29, an
  applied series diverged). **Never an empty commit**: `git am` stops on it; a trailer rides on a real
  change.
- **Before every commit:** `git diff --cached --stat` lists only this commit's files (`git mv`/`git rm`
  stage at once), and `git status --short` shows no `??` a path-limited commit would leave out.
- **A hand revert probe** copies the file to the scratchpad first and back after; never
  `git checkout` a file holding uncommitted work (2026-09-27).
- **orpheum-connect has no pre-commit hook:** commit only inside `if make check; then … fi`, never
  after a pipe. After an Orpheum commit touching `discovery/`, run `make pin` in connect and commit
  the pin.
- **New migration goldens** are generated and committed with `Gate-Changed:` citing D201 §4's
  standing approval; changing an existing golden is the owner's call. **Allowlisted Go modules** come
  in by import plus `go mod tidy`.

## 5. Staging and live work

- **Debugging live:** targeted test, `./staging quick` (~35 s), tell the owner; gates and commits
  after they confirm. During UI iteration the lead fixes small things itself, in minutes; agents only
  for larger pieces.
- **Never redeploy while the owner may be watching:** check the core log for a recent playback; once
  the owner has been told a build is ready, ask before any further deploy (2026-10-29: a restart
  ended their Watch Together set-up). `./staging quick` ships the whole working tree, an agent's
  half-written code included.
- **Staging is disposable** (wipe its data freely), but `./staging wipe` also loses its discovery
  claim: to start its data over, move only `persistent.db*` and `cache.db` aside.
- **The dev loop and `./staging` apply uncommitted draft migrations:** never deploy while an agent has
  one.
- **The discovery's loader and sign-in page come from connect's build:** after changing
  `loader-*.tsx` or sign-in/discovery web code, run connect's `deploy/staging/up.sh`.
- **A video file that fails in any way is queued for a closer look** in
  [`failing-files.md`](failing-files.md), by its id, and dealt with: compensated for, or recorded as
  beyond it with why; never left as a failure nobody read (the owner, 2026-11-28).
- **The production NAS** is the owner's stable demo: updated only for major changes, built untagged from main,
  at the owner's go. No release tags until the owner asks.

## 6. Working with the owner

- **Finish what is asked; propose side work, don't start it** (2026-10-26, a lost day).
- **Remind the owner of every question left unanswered**; a non-answer is never a default.
- **A design gap is asked conceptually first** (what kind of gap, one question); concrete options
  after. **Search the decisions before offering options** (`working-notes.md`); a settled question
  is not re-asked.
- **Decisions are revisable** (principles §27): when evidence shows one wrong, say so at once with
  the change proposed as a new decision.
- **Report every architectural issue noticed**, now, while it is cheap (2026-10-21).
- **Propose the properly designed fix**, even when it is a gate edit; never a workaround around a gate
  (2026-09-24, 09-26, 09-30). Gates stay the owner's; the fix goes to them as a tested patch.
- **Break early:** no compatibility shims, migrations-for-safety or kept legacy names during the beta;
  strip such compromises from agents' recommendations (2026-10-31).
- **No outside commitments during the beta:** upstream patches are drafted and parked.
- **Batching:** a bug found mid-batch joins it only if it seriously hurts using the app; anything else
  is filed under "Next batch" in the plan file.
- **Verify a claim against the code before writing it** into a proposal or report; a correction from
  the owner goes into [`agent-failures.md`](agent-failures.md).
- **`yoloai files orpheum get <file>`** is how the owner fetches from the shared files (sandbox name
  first).
- **The shared files hold reports read once** (a morning note, a status, a walk's runbook). What will
  be referred to later (an audit, research, a proposal, a design pass, an inventory) is written in
  the repository, under `design/research/` or as a plan, and an agent's brief names that path; the
  shared files get at most a copy (the owner, 2026-12-07; agent-failures A116).

## 7. Code habits the owner asked for

- **Names say what they hold**, quantity and unit, read from the use site (audit checklist items).
- **Values:** an admin's choice is a DB setting with a starting value and its source note; a
  deployment fact a config key; a constant needs a stated reason (2026-10-20).
- **Digging means missing logs:** when explaining a report took digging, the fix adds the log line
  that would have said it.
- **One path for one kind of decision:** a bug in a second trigger of a fixed mechanism is fixed by
  routing both through one path.
- **Copy, don't publish, internal helpers** to public code or connect: byte-identical twins at the same
  path, listed in [`look-alike-watch-list.md`](look-alike-watch-list.md).
- **Generated data is regenerated, never hand-edited.**
- **Browser-specific policies are fine**, by feature detection; bounds per browser.
- **Platform misbehaviour:** read [`idiosyncrasies.md`](idiosyncrasies.md) and search the trackers
  before forming theories; add an entry with the workaround.
- **Research documents go in `design/research/`**, never only in the shared files.
- **Cite a decision after reading its heading** (`grep -n "^## D107 "`); anchors are not guessed.
- **Every Makefile defaults to `help`**; every target has a `##` line. Scripts find sibling repositories
  by relative path.
- **Between milestones, audit** with [`audit-checklist.md`](audit-checklist.md) and add to
  [`plan-deviations.md`](plan-deviations.md).

## 8. Hazards

- **Never touch `/tank/media`** (stat, ls, find, ffprobe): a hard NFS mount that froze the whole turn
  when the production NAS was away (2026-10-21). Judge the share by staging's node.
- **Never change the sandbox machine** (packages, fonts, global configuration): a system font broke
  the browser tests for a day (2026-10-26).
- **No `pgrep -f` waits or kills:** it matches its own shell. Use `ps aux | grep "[x]"` and a separate
  kill.
- **The production NAS's third library (id 3) is private:** never write a title, name or path from it anywhere;
  file ids only, logs redacted.
- **After `git stash` under a running dev loop, restart Vite** (it served stale modules, a white
  screen).

## 9. Preparing a release

When the owner says to prepare a release, the lead does all of this, in order, and reports each
step's result (the owner, 2026-11-29: the cross-release test "becomes part of the ceremony", so
nothing outside the sandbox need enforce it):

1. **A release is made only from a closed batch**: closing the batch ran `make check-pr`, and it
   passed at the commit to be tagged. If anything was committed since, the batch is not closed:
   close it first (the owner, 2026-11-29). The ceremony runs no `check-pr` of its own. Closing a
   batch also brings up to date the status of each plan item the batch touched, checked against
   the code (closed-beta.md's Status column and Next batch words; elsewhere, the bold status at an
   item's end), in a commit before that `check-pr` (the owner, 2026-11-29).
2. **`make test-cross-release`** passes at that commit (D586 §2): this source's loader and client
   against the three newest releases'. A red here stops the release. A pass is recorded for the
   commit's tree.
3. **The batch is on staging and walked**, on the lead's own devices first, as its closing left it.
4. **Propose the version**, saying what the batch holds, whether the node protocol's number changed
   (nodes then update with the core) and whether the discovery must be deployed first (D586 §4).
5. **The owner pushes the batch to `main` without a tag, and CI passes there** (D680 §2):
   `yoloai apply`, then `git push origin main`. CI's machine is slower than this one and has shown
   reds this one did not (v0.8.40, v0.8.41). A red there reopens the batch: fix it, close the batch
   again, and the owner pushes again. The lead cannot read CI from the sandbox; the owner says when
   it is green, and `make release` checks it again before the tag leaves their machine.
6. **At the owner's go, an annotated tag** on that commit, its message the batch's summary, made by
   `make release-tag VERSION=v<x.y.z> MESSAGE=<file>` and no other way: it refuses unless check-pr
   last passed at this commit, the cross-release test passed on its tree and orpheum-connect's
   committed pin names its `discovery/` tree (`make pin` there, and commit it, when it refuses: the
   owner's `make release` packages the discovery from that pin), so steps 1 and 2 are checked, not remembered (principles §17; the owner, 2026-11-29), and the shell guard refuses a
   `git tag` that makes one. No other tag is ever made.
7. **Tell the owner what is theirs**, and build nothing more: `yoloai apply --tags`, with no push of the tag by hand, and a push of
   orpheum-connect as of this repository (the tag's last line names orpheum-connect's commit by
   its tree, and `make release` refuses first, naming the step, until its origin holds it), then
   `make release` in orpheum-ops, which pushes the tag itself, only when CI passed for its commit
   (`ACCEPT_RED_CI=<tag>` is the owner's one way past a red run), and ends there. Run again once the image is built, it looks once whether the workflows passed (nothing cycles on GitHub's API, which answers an address 60 requests an hour, the lead's reads from the sandbox counted with the owner's), packages and deploys the discovery when its
   loader is not the tag's, and signs. Where no security key is seen it ends before the signing, so
   it may be run on a machine with Docker first and again on the one with the key. Then their own
   core, `make prod-deploy`; and which verification queue items wait on the release.
8. **Once it is deployed, rewrite the handoff's release line** (§10): the versions it shipped are
   now released, so a change to the wire raises `api.ProtocolVersion` (D675 §2) and any order
   kept as "stay at N" or "only re-record" is retired or re-scoped with the owner (A158).

The lead makes no Connect package for a release (the owner, 2026-11-29): one made in the sandbox
names commits the owner's checkout never has (A105), and `make release` makes its own.

## 10. Where the lead's state lives, and the handoff

A new session reads the handoff, and from it only what its job needs. The handoff says where the
work stands and why, in a page; it points at the files below and repeats nothing they hold (the
owner, 2026-12-14: one handoff had grown to 940 kB, each state said again in it). This table is the
part that does not change from one handoff to the next, kept here so that no handoff writes it again.

| What | Where |
| --- | --- |
| The owner's orders in force | `.claude/standing-orders.md`, shown by the prompt hook |
| Where each feature stands: its level, what is left, what proves it | [`status.md`](status.md) |
| The batches: what each holds, what is left, "Next batch" | [`design/plans/`](design/plans/), above all `navigation-and-widgets-answers-2026-10-27.md` |
| What was decided, and the next free `D` number | [`decisions/index.md`](decisions/index.md) |
| What waits on a device or the owner, and the next `VQ` number | [`verification-queue.md`](verification-queue.md) |
| The lead's corrected claims, and the next `A` number | [`agent-failures.md`](agent-failures.md) |
| Video files that failed | [`failing-files.md`](failing-files.md) |
| Improvements seen and not made | [`code-debt.md`](code-debt.md) |
| A platform's quirks | [`idiosyncrasies.md`](idiosyncrasies.md) |
| What each hook does | [`hooks.md`](hooks.md) |
| Machines, access, the devices for testing | `machines.md` in `orpheum-ops` |
| Staging: how it is run and deployed | `staging/README.md` in `orpheum-ops`, and §5 |
| What a remade sandbox loses, and how each thing is put back | `sandbox/README.md` in `orpheum-ops` |
| What a commit did | `git log`, by subject |
| The owner's standing corrections not yet in a rule here, and credentials | the lead's memory, one line each in its index |

The handoff is the memory file `handoff.md`, and there is one:

- **It holds** the date, what runs where (production's and staging's versions), what is in progress
  and its next step, what waits on the owner, and the few facts the next session would otherwise
  have to find again. Anything in the table is cited, not copied.
- **It is rewritten, not appended to.** History is `git log` and the plan file. When a phase ends,
  the handoff's finished parts are deleted; a copy goes to the memory's `archive/` only if it holds
  something recorded nowhere else, and then that thing is first put where it belongs.
- **A fix made in the sandbox and committed nowhere** (a setting, a key, a local file) is added to
  `sandbox/README.md` in `orpheum-ops` in the turn it is made, with the command that makes it again.

