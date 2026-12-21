> **ABOUTME:** The daily audit of each check type: whether every step its slowest run of the day ran
> needed to, or a verdict, map or cache it could have trusted was thrown away. The procedure, then one
> dated entry per check type per day. Every gate change it finds is the owner's (AGENTS.md rule 2).

# The daily gate audit

The owner, 2026-12-21: "Let's make the check audit you just did into a regular thing", with the
reminder put out by the check itself, "a mechanical thing, so that it doesn't become a rule that an
LLM can forget", and at most once a day per check type. The audit it repeats is
[check-pr-verdict-audit-2026-12-20.md](check-pr-verdict-audit-2026-12-20.md).

## The reminder

`scripts/gate_audit.py`. Every run `gate_runs.record` records (make check, check-turn,
check-browser, check-pr, spot, and any type added later) asks for its type's reminder. The first run
of a UTC day in the main checkout prints it and leaves it in `.git/gate-logs/audit-due/`; the Stop hook
says it at the next turn's end, once, as a passing gate's output reaches no one. An agent's worktree
leaves none and does not spend the day's mark.

## How an entry is made

1. `make gate-audit TARGET=<type>`. It prints the type's runs of the last day (count, median,
   failures), the slowest one's steps longest first, what that run's steps chose not to run and why
   (`.git/gate-logs/decisions.jsonl`, written by `gate_audit.decided`), and for check-pr, revert-red's
   lookups for the run: how many files each lookup found kept, stale or unprobed, and the files probed
   longest with why.
2. Ask of each long step: did what it tests change since it last passed? A step that ran in full
   with nothing it reads changed, a stale verdict whose `changed since` names nothing it reads, or a
   lookup that found "never probed" for a file the background probe should have probed, is a verdict
   thrown away. "No complete browser map", "may reach any" and the like are a scope widened for want
   of knowledge: name what knowledge would have narrowed it.
3. Where the report cannot answer, read the run's log (`.git/gate-logs/<type>-verbose.log`), and
   make the report answer it next time: a step that decides how much to run says why through
   `gate_audit.decided`, so its reason lands in the record and not only the log.
4. Write the entry below: the run audited, what was needed, what was tossed, and the proposals, each
   with what it saves. A day with nothing tossed is one line. Proposals go to the owner; none is built
   unasked.

## Entries

### 2026-12-21: the reminder built

No entry yet: the record of decisions begins with this change, so the first runs it can audit are
the next ones.
