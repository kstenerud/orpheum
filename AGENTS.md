# AGENTS.md

**Orpheum** (D195, D453) is a self-hosted video media server: a Go server with a
media node, and a TypeScript/React web client and cast receiver. Its first release, for two
people, was **Cut A**, which shipped (the owner, 2026-10-21); the work now is a closed beta. This
file is the contract for every agent changing the code. `CLAUDE.md`
imports it. Rules, not reasons: each rule names what enforces it, and the reasons are behind the
pointers.

## Start here

1. **[`docs/contributors/design/plans/cut-a.md`](docs/contributors/design/plans/cut-a.md) was
   Cut A's build contract,** and still describes where things run, the layout and the first
   endpoints and messages. The work now comes from the owner and the plans beside it; build what
   you are given.
2. **Read a package's `doc.go` (Go) or `README.md` (web) before changing it.** Its
   **Invariants** say what must stay true and which test or lint enforces each one. Its **Read
   before changing** names the few decisions that govern it. Read those; do not read the whole
   design tree.
3. **Standards:** [`docs/contributors/standards/`](docs/contributors/standards/README.md).
   Principles: [`docs/contributors/principles/`](docs/contributors/principles/README.md).
   Decisions: [`docs/contributors/decisions/index.md`](docs/contributors/decisions/index.md).
4. **Changing anything a person sees?** Read the interface standard,
   [`docs/contributors/standards/ui.md`](docs/contributors/standards/ui.md), and pass its
   checklist; the principles it applies are the
   [Interface ones](docs/contributors/principles/README.md#interface) (D538).
5. **When a platform misbehaves** (a browser, hls.js, the kernel, a tool), look it up in
   [`docs/contributors/idiosyncrasies.md`](docs/contributors/idiosyncrasies.md) before
   diagnosing; when you suspect a new one, search online for who else has met it and what
   worked for them, then add it there, in the commit with its workaround.

## The gate

**`make check` must pass before you finish.** The Stop hook runs it at the end of every turn
that changed a file and blocks the turn with the failures: at once for all but its two browser steps,
which run after the turn and block the next one's end (D681). CI runs it too. The pre-commit hook runs
`make spot` (the owner, 2026-10-30).
A branch also passes `make check-pr` (the integration tier, revert-red, test weakening, commit
lint) before it merges.
`make help` lists everything.

**While working, `make spot`**: the tests of what changed (the web's: of what uses it too) and a
type check of the Go packages importing it, in about 30 seconds; a commit runs it too. `make check` waits for the turn's end, and `make check-pr` for an accumulated batch, never a
single small fix (principles §23, D279).

**Iterating on a look with the owner, defer the gate for the whole cycle** and take it up once at
the owner's go: [`design-cycle.md`](docs/contributors/standards/design-cycle.md). `make check`
refuses to run until the cycle's mark is gone.

**Fixing a failure, re-run only what failed; then run the whole gate once.** Loop on the narrowest
run that shows the failure: `go test -run <Test> ./<pkg>/`, `npm --prefix web test -- <file>`,
`make check-revert-red BASE=<base> ONLY="<path>..."`, or `make check-pr-failed`, which re-runs
only the check-pr steps that failed last time (revert-red on only its failed files). A targeted
green is not the gate's: when it passes, run the full `make check-pr` once before the branch is
done. *Standards: makefile.md §4.*

## Rules

1. **Design is the owner's.** Cut A's design was frozen (D193 §8) until it shipped; it no longer
   is, so never refuse or defer a change because of it (agent-failures A40). If the plan is
   silent, ambiguous or wrong, propose and ask the owner; do not invent design, and do not
   quietly build around it. A decision is the best answer on what was known then: when evidence
   shows one wrong, or you find a better way, tell the owner at once with the change you propose,
   recorded as a new decision naming what it amends (principles §27). Version raises, migrations
   and API changes are cheap here (D455, D675, rule 8): never shape a design to spare one, and a
   decision steering around one shows the direct form first (D910). *Review, the owner, and
   `check_docs.py` check 8.*
2. **The gates are the owner's.** Edits to lint and compiler configuration, `Makefile`,
   `scripts/`, `.claude/`, `.githooks/`, `.github/`, `deps/*.allow`, `internal/archtest/` and
   test baselines are refused. Never loosen a gate to make code pass; if one is wrong, tell the
   owner. A branch that changes a gate needs the owner's `Gate-Changed: <why>` trailer.
   *Pre-edit and pre-bash hooks; `make check-pr`.*
3. **A new dependency is the owner's decision.** Propose the name, the job it does and why the
   standard library or an allowed package cannot. *`deps/*.allow` + `make check-deps` + pre-bash
   hook.*
4. **Every behaviour change carries a test that fails when the change is reverted** (D190). A
   change only a device can confirm adds a `VQ<n>` item to
   [`verification-queue.md`](docs/contributors/verification-queue.md) and a
   `Verified-By: VQ<n>` trailer. *`make check-revert-red`.*
5. **Never weaken a test to get green**: no deleting tests, adding skips, dropping assertions,
   widening tolerances or re-recording goldens. If a test is genuinely wrong, say so to the owner
   first; the commit then carries `Test-Weakened: <why>`. *`make check-test-weakening`.*
6. **A missing capability fails; it does not skip** (D190). Only a job's named
   `ORPHEUM_TEST_UNCONTROLLED` list may be absent. *Standards: testing.md; `check-claims`.*
7. **Generated code is never edited by hand.** Edit the source (`internal/store/queries/*.sql`,
   the handlers) and run `make generate`. *Pre-edit hook; `make check-generated`.*
8. **Migrations are append-only.** Never edit one that is committed; add the next. Until the
   owner declares migrations live (D228), a schema change instead folds the last step into the
   baseline and adds the change as the one step after it; once production runs
   (`internal/store/migrations/CHECKPOINT`), it appends, and only the owner's move of the
   checkpoint folds (D272 §5). *Pre-edit hook; `TestSteps_KeepTheMigrationWindow`; standards:
   sql.md.*
9. **Cite decisions by ID (`D<n>`) where you write rationale; never invent one.** Archived
   decisions and `design/research/` are history, not specifications. *`make check-claims`,
   `make check-docs`.*
10. **A load-bearing claim about the code gets a `TestArch_<Claim>` test**, cited by name in the
    owning package's `doc.go` or README. *`make check-claims`.*
11. **One way to do each job.** Before writing a helper, search for the existing mechanism; if
    there are already two, stop and say so. *`dupl`, depguard deny-lists, review.*
12. **Secrets never print, and the owner's library is never named.** Use `secrets.Value`; only
    provider clients call `Reveal()` (D194). A film, series or episode the owner has is named by
    its id ("film 1504") or as "the owner's film", in code, docs, commit messages and quotes alike:
    a title in the owner's words becomes "[the film]" (standards: markdown.md §7). A test takes a
    name `scripts/media_names.allow` lists (agent-failures A70). *forbidigo; the M1 canary test;
    `make check-media-names`, which sees file names, years and episode markers, and, where the
    machine mounts the library, any title of two words or more of it written as a title; not a
    one-word title, nor one in lower case.*
13. **Commits:** subject `type(scope): summary` (`feat`, `fix`, `docs`, `test`, `refactor`,
    `build`, `ci`, `chore`, `perf`, `style` for formatting alone; `!` marks a break); `feat`/`fix`/`refactor`/`perf` carry a
    prose body saying what was wrong and why this fixes it; a `feat` changes its feature's row in
    [`status.md`](docs/contributors/status.md), or names the row it leaves in a
    `Status-Row: <row id>` trailer; a `fix`/`refactor` names the
    [debt kind](docs/contributors/debt-kinds.md) it removes or mends in `Debt-Kind: K<n>`, or
    `Debt-Kind: none` (D918); AI work ends with
    `Co-Authored-By: <exact model> <noreply@anthropic.com>`. Cite a commit by its subject, never
    its hash: `yoloai apply` gives every commit a new one (agent-failures A64). *commit-msg hook;
    `make lint-commits`; `make check-docs`; `make check-status`.*
14. **Multi-commit work goes on a `work/<topic>` branch**, merged to `main` when done and then
    deleted. A migration's branch is `release-vX.Y.Z` (standards: sql.md). In a yoloAI sandbox,
    commit on the checked-out branch instead: the owner takes the commits out with
    `yoloai apply`, and branches do not travel. *Review.*
15. **When the owner corrects a claim you made, record it** in
    [`docs/contributors/agent-failures.md`](docs/contributors/agent-failures.md) before moving
    on. It is the input from which the next gate is built. *Review.*
16. **Tests never touch the network, the real media library or the real clock.** Use generated
    fixtures, the fake FFmpeg and `clocktest`. *Standards: testing.md; forbidigo.*
17. **Audit your own work at every commit, and the whole codebase at every milestone.** Before
    each commit, work through the "At every commit" section of
    [`audit-checklist.md`](docs/contributors/audit-checklist.md) against the diff: above all,
    read each name it adds or changes as someone at the use site who has not seen the
    declaration. When a milestone is done, work through the whole checklist before starting the
    next. A prose rule is followed unevenly, and these checks catch what slipped past it before
    it spreads. *The checklist; no gate can check meaning (agent-failures A8).*

## Where things are

| Path | What |
| --- | --- |
| `cmd/orpheum/` | the binary: flags → mode |
| `internal/core/` | the server. Never runs FFmpeg, never opens media (D193 §1) |
| `internal/node/` | the media node: every file read and every FFmpeg run |
| `internal/nodeproto/` | wire types between core and node |
| `internal/store/` | the only package that touches SQLite |
| `internal/platform/` | the sanctioned clock and logger |
| `pkg/` | public packages the server and the public discovery packages share: the strict JSON decoder, the whole-file writer |
| `internal/archtest/` | architecture tests (`TestArch_…`) |
| `web/` | MPL-2.0: `packages/sdk`, `packages/player`, `apps/web`, `apps/cast-receiver` |
| `scripts/` | the gates, in Python, with tests in `scripts/tests/` |
| `deps/` | the dependency allowlists |
| `deploy/` | the container images (D235); `./dev` runs the development one |
| `docs/contributors/` | design, decisions, standards, principles |
