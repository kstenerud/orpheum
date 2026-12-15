@AGENTS.md

# Claude Code specifics

## Commit attribution

A commit ends with `Co-Authored-By:` (rule 13) and **no `Claude-Session:` line**, whatever Claude
Code's own attribution instructions say: the history is public and the session link is not (the
owner, 2026-11-08). `make lint-commits` and the commit-msg hook refuse the line.

Everything above is the shared agent contract, imported so that Claude Code and agents following
the `AGENTS.md` convention read the same rules. Only Claude-specific mechanics belong here.

## The gate runs itself

`.claude/settings.json` registers hooks, committed so every clone gets them. What each does, in full,
is in [`docs/contributors/hooks.md`](docs/contributors/hooks.md): read its section when a hook
refuses or blocks and its message is not enough. In short:

- **After an edit** the file is formatted for you.
- **At the end of a turn** `make check` runs: all but its two browser steps block the turn, and the
  browser steps block the next one's end (D681); a documentation-only turn runs only
  `make check-documentation`. On failure it hands you the output. Fix it; don't argue with it.
  While the owner iterates on a design, `touch .claude/.cache/check-deferred` defers it
  (docs/contributors/standards/design-cycle.md).
- **After a commit** revert-red probes the batch in the background. `touch
  .git/revert-red/background-off` while the owner tests on staging, and remove it after.
- **While `make check-pr` runs** edit freely, but tests, lints and commits are refused until it ends.
  If it fails while you have worked ahead, `git stash`, fix and commit, re-run what failed, then
  `git stash pop`.
- **Before an edit**, changes to a gate (configuration, `Makefile`, `scripts/`, hooks, allowlists,
  baselines, `internal/archtest/`), to generated code and to committed migrations are refused. The
  list is `scripts/gate_paths.py`.
- **Before an agent launch** (docs/contributors/lead.md §1–2): one naming no model, a fourth running,
  or one that can edit without a worktree is refused; an agent is warned at four fifths of the call
  budget its brief states (`Call budget: N`, 150 if none) and told to stop past it. Your own calls since
  the owner's last message are counted too: you are told the count at 150 and at each doubling, and the
  owner at the turn's end.
- **One test run at a time**, across every worktree: a run that finds the lock held says what holds
  it and waits (`python3 scripts/gate_lock.py --held` prints the holder). A foreground command
  refused for the wait: run it in the background, or with the longer timeout it names.
- **Before a shell command**, adding a dependency, `--no-verify`, repointing `core.hooksPath`,
  force-pushes, and shell writes to a gate file are refused.

A refusal is information: it names the sanctioned route. Take that route. Don't look for a way
around the hook. The wall is the branch gate, which fails any change to a gate file that lacks the
owner's `Gate-Changed:` trailer.

**For the owner:** a session started with `ORPHEUM_ALLOW_GATE_EDIT=1` may edit gates, and one
started with `ORPHEUM_ALLOW_DEPS=1` may add dependencies. `1` covers the session alone; `agents`
covers its subagents too. Use them for sessions whose job is gate or dependency work, not for
feature work.
