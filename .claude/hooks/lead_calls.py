# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The lead's tool calls since the owner's last message, and how many of them only read: counted
# ABOUTME: by the hook after each tool, reset by the owner's prompt, said to the owner at the turn's end.
"""A lead session made 2,485 model calls in twenty hours, half of them small reads by the shell, and every
call re-reads the whole context (the token measurement, 2026-12-15). The rule against it was written the
day before and not followed, so the count is put in front of the lead as it works and in front of the
owner at the turn's end. It only says: a refusal mid-work costs a call itself and can strand a tree."""
from __future__ import annotations

import contextlib
import fcntl
import json
import os
import re
from collections.abc import Iterator
from pathlib import Path

import hooklib

# The calls after which the lead is first told its count; the agents' default budget (call_budget.py).
LEAD_BUDGET = 150
# Where the counts are kept in place of .claude/.cache/lead-calls: the tests' own directory.
STATE_DIR_VARIABLE = "ORPHEUM_LEAD_CALLS_DIR"
READING_TOOLS = frozenset({"Read", "Grep", "Glob"})
# A shell command that only reads, by the program it starts with, after any `cd … &&` before it.
READING_COMMAND = re.compile(
    r"^(?:cd\s+\S+\s*(?:&&|;)\s*)*(?:grep|rg|cat|head|tail|ls|wc|find|sed\s+-n|"
    r"git\s+(?:log|show|diff|status|blame|grep))\b")


def state_dir() -> Path:
    named = os.environ.get(STATE_DIR_VARIABLE)
    return Path(named) if named else hooklib.ROOT / ".claude" / ".cache" / "lead-calls"


def _path(session: str) -> Path | None:
    safe = "".join(c for c in session if c.isalnum() or c == "-")
    return state_dir() / f"{safe}.json" if safe else None


@contextlib.contextmanager
def _record(path: Path) -> Iterator[dict[str, int]]:
    """The session's record, held alone while it is read and written: tools of one message end together."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a+", encoding="utf-8") as file:
        fcntl.flock(file, fcntl.LOCK_EX)
        file.seek(0)
        try:
            recorded = json.loads(file.read() or "{}")
        except ValueError:
            recorded = {}
        recorded = recorded if isinstance(recorded, dict) else {}
        yield recorded
        file.seek(0)
        file.truncate()
        json.dump(recorded, file)


def is_reading(tool: str, tool_input: object) -> bool:
    """Whether the call only read: a reading tool, or a shell command that starts with a reader."""
    if tool in READING_TOOLS:
        return True
    command = tool_input.get("command") if isinstance(tool_input, dict) else None
    return tool == "Bash" and isinstance(command, str) and READING_COMMAND.match(command.strip()) is not None


def next_reminder(reminded: int) -> int:
    """The count the next reminder is due at: LEAD_BUDGET, then twice the last each time, so a night's
    work of a thousand calls is told three times, not twenty (the owner, 2026-12-15)."""
    due = LEAD_BUDGET
    while due <= reminded:
        due *= 2
    return due


def reminder(calls: int, reads: int) -> str:
    return (f"{calls} tool calls since the owner's last message, {reads} of them reads. Every call re-reads "
            "the whole context. Decide what you still need to know and fetch it in one message of parallel "
            "calls, or give wide reading to an agent that returns the conclusion (docs/contributors/lead.md §1). "
            f"Said again at {next_reminder(calls)}.")


def count(session: str, tool: str, tool_input: object) -> str | None:
    """Counts one more call of the session's lead; the reminder, when one is due at this count."""
    path = _path(session)
    if path is None:
        return None
    with _record(path) as recorded:
        calls = recorded["calls"] = int(recorded.get("calls", 0)) + 1
        reads = recorded["reads"] = int(recorded.get("reads", 0)) + (1 if is_reading(tool, tool_input) else 0)
        if calls < next_reminder(int(recorded.get("reminded", 0))):
            return None
        recorded["reminded"] = calls
    return reminder(calls, reads)


def reset(session: str) -> None:
    """The owner spoke: the count starts again."""
    path = _path(session)
    if path is not None and path.exists():
        with _record(path) as recorded:
            recorded.clear()


def report(session: str) -> str | None:
    """What the owner is told at a turn's end that passed LEAD_BUDGET, once for each count."""
    path = _path(session)
    if path is None or not path.exists():
        return None
    with _record(path) as recorded:
        calls, reads = int(recorded.get("calls", 0)), int(recorded.get("reads", 0))
        if calls < LEAD_BUDGET or calls <= int(recorded.get("reported", 0)):
            return None
        recorded["reported"] = calls
    return f"The lead made {calls} tool calls since your last message, {reads} of them reads (its mark is {LEAD_BUDGET})."
