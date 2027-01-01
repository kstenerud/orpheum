> **ABOUTME:** Router for docs/contributors — picks the right doc by task and states the
> conventions shared across the tree, including how content in it retires over time.

# Contributors

Docs for building and changing this project.

## Where to go

| You want to | Read |
| --- | --- |
| Understand what we are building and why | [`design/overview.md`](design/overview.md) |
| See what exists already and how it fails | [`design/research/`](design/research/README.md) |
| Know *why* a technology was picked | [`decisions/index.md`](decisions/index.md) |
| Know where each feature stands: built, partly built, designed, proposed or deferred | [`status.md`](status.md) |
| Find unbuilt work | [`design/plans/`](design/plans/README.md) |
| Start building | [`AGENTS.md`](../../AGENTS.md), then [`design/plans/cut-a.md`](design/plans/cut-a.md) |
| Know the coding rules | [`standards/`](standards/README.md) |
| Know the engineering disposition | [`principles/`](principles/README.md) |
| Audit between milestones | [`audit-checklist.md`](audit-checklist.md) |
| Find why the gates or test tiers got slower | [`test-weight.md`](test-weight.md) |
| Record an improvement you spotted, or plan a code-fixing batch | [`code-debt.md`](code-debt.md) |
| Record a video file that failed, or see which wait for a closer look | [`failing-files.md`](failing-files.md) |
| Record a test that failed and then passed alone, or see what is known of one | [`flakes.md`](flakes.md) |
| Run the project as the lead agent (agents, gates, staging, the owner's rules) | [`lead.md`](lead.md) |
| Learn what a Claude Code hook did when it refused or blocked | [`hooks.md`](hooks.md) |

Some operations material lives in private companion repositories (ops, the hosted discovery
service, security keys); references to orpheum-ops, orpheum-connect and orpheum-security point
there.

## The directories

- **`design/`** — the shaping cluster: the overview, `research/` (evidence), `plans/`
  (designed-but-unbuilt work).
- **`decisions/`** — append-only, D-numbered. Non-trivial decisions land here first; other
  docs cite them by number.
- **`principles/`** — **why**. A principle wins over any conflicting standard.
- **`standards/`** — **what** and **how**, per technology.
- **`architecture/`** — how the code is put together. Empty until there is code.

## Doc conventions

Adopted wholesale from the [yoloAI docs tree](https://github.com/kstenerud/yoloai), which this
project uses as its template.

- Every source document under `docs/contributors/` opens with an **ABOUTME** blockquote saying
  what the file is for. Say what it is *for*; don't inventory what it contains, and **never
  state a count** — a count carries no information the artifact doesn't, and the next addition
  makes it false.
- Every directory `README.md` **routes**; it does not inventory. `ls` plus `head -3` is the
  inventory, and it cannot be incomplete.
- Filenames are lowercase kebab-case and name the subject, not its status.
- **Where each feature stands is said once, in [status.md](status.md)**: one row per feature,
  its level, what is left and what proves it (the owner, 2027-01-01). A plan carries no status
  of its own; it names its row in one line under its title, and declares its other metadata in
  a bolded list there (`- **Depends on:**`), not in its ABOUTME.
- **Run `make check` before committing** (the Claude Code Stop hook and the pre-commit hook run
  it for you; `make check-documentation`, no test of the code, for a documentation-only change,
  which is what the hooks and check-pr run for one). The docs part is
  `python3 scripts/check_docs.py`. It fails on a broken link or
  anchor, a decision link that lands on the wrong entry, a gap or duplicate in the D-numbers,
  and a plan, principle or register citing an archived decision. Anchors are GitHub-slugged;
  don't hand-derive one, let the checker tell you. Its tests: `python3 -m unittest discover -s
  scripts/tests`.
- **Factual accuracy matters.** Star counts, feature claims, and performance numbers must be
  verified and dated. Marketing language and unverifiable numbers do not go in. Where a claim
  could not be verified, it is marked **UNVERIFIED** in place rather than dropped or laundered.

## How we work

- **Research before design changes.** A design question gets researched in `design/research/`
  with verified facts first; the design is then updated from the findings.
- **Commit granularity.** One commit per logical change. Research, design updates, and
  decisions are separate commits.
