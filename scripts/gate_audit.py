#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The daily audit of each check type: the reminder its first run of a day leaves, the record of
# ABOUTME: what its steps chose not to run, and the report an audit reads (make gate-audit TARGET=...).
"""Each check type audited once a day, the reminder left by the check itself (the owner, 2026-12-21:
"have the check itself output something that reminds you to audit it (a mechanical thing, so that it
doesn't become a rule that an LLM can forget). Only allow it to trigger once per day per check type").

The audit asks of a run what research/check-pr-verdict-audit-2026-12-20.md asked of one check-pr: did
every step that ran need to, or was a verdict, map or cache it could have trusted thrown away? The
procedure and the log of findings are docs/contributors/design/research/gate-audit-log.md.

- **The reminder.** Every run that records itself (gate_runs.record: make check, check-turn,
  check-browser, check-pr, spot, and any later one) asks remind() for its target. The first run of
  a UTC day in the main checkout prints the reminder and leaves it in `gate-logs/audit-due/`, where
  the Stop hook says it once at the next turn's end (on_stop.py): a passing gate's output never reaches
  the agent that the hook ran it for. An agent's worktree leaves none, so the day's mark is not spent
  where no lead sees it.
- **The decisions.** A step that chooses not to run, or how much to run, says why through decided(),
  which prints the line it always printed and appends it, with the run it was part of
  (ORPHEUM_GATE_RUN, set by the runner), to `gate-logs/decisions.jsonl`. Before, the reasons lay as
  free text in a 200 kB log, found by searching it.
- **The report.** `make gate-audit TARGET=check-pr` puts the day's runs of a target together: their
  count and times, the slowest one's steps longest first, what it decided not to run and why, and for
  check-pr, what revert-red found kept and what it probed.
"""

from __future__ import annotations

import argparse
import contextlib
import datetime
import json
import os
import subprocess
import sys
from pathlib import Path
from statistics import median
from typing import Any, Callable, TextIO

import gate_runs
import last_run
import revert_red_web

# The run a decision is part of, "<target> <start>", set by the runner for every step under it.
RUN = "ORPHEUM_GATE_RUN"
DECISIONS = "decisions.jsonl"
DECISIONS_KEPT = 5000
# The reminders left and not yet said, and the day each target's was last left, by target.
DUE = "audit-due"
REMINDED = "audit-reminded"
LOG = "docs/contributors/design/research/gate-audit-log.md"
# The technical sweep's reminder rides the same mark, under a key no check type has (D918): owed once a
# day, whether or not the owner orders it (the owner, 2027-01-01).
SWEEP = "technical-sweep"
SWEEP_DOC = "docs/contributors/technical-sweep.md"
# How many of the slowest run's steps the report lists, and of revert-red's probed files.
STEPS_SHOWN = 15
PROBED_SHOWN = 10
# The repository the audit reads the web's imports from.
ROOT = Path(__file__).resolve().parent.parent


def run_id(target: str, start: str) -> str:
    """The name a run's decisions carry: its target and its start, as its record has them."""
    return f"{target} {start}"


def logs_dir(checkout: Path | None = None) -> Path:
    return gate_runs.record_path(checkout).parent


def today() -> str:
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%d")


def decided(step: str, reason: str, out: TextIO | None = None) -> None:
    """Says why step runs less than all it could, or nothing, and records it for the audit; a record
    that cannot be written is let go, never failing the step."""
    print(f"{step}: {reason}", file=out or sys.stdout, flush=True)
    entry = {"at": datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds"),
             "run": os.environ.get(RUN, ""), "step": step, "reason": reason}
    path = logs_dir() / DECISIONS
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as log:
            log.write(json.dumps(entry) + "\n")
        lines = path.read_text(encoding="utf-8").splitlines()
        if len(lines) > DECISIONS_KEPT + DECISIONS_KEPT // 10:
            path.write_text("\n".join(lines[-DECISIONS_KEPT:]) + "\n", encoding="utf-8")
    except OSError:
        pass


def in_linked_worktree() -> bool:
    """Whether this checkout is a worktree of another, an agent's: its git directory is not the common one."""
    def git(*args: str) -> str:
        return subprocess.run(["git", "rev-parse", "--path-format=absolute", *args], capture_output=True,
                              text=True, check=False).stdout.strip()
    return git("--git-dir") != git("--git-common-dir")


def reminder(target: str) -> str:
    if target == SWEEP:
        return (f"Technical sweep owed, once a day (D918). It is run when the owner orders it: tell the owner "
                f"it is owed and when the last one ran ({SWEEP_DOC}, the ledger). The procedure and the "
                "kinds it looks for are there and in docs/contributors/debt-kinds.md.")
    return (f"Gate audit due: make {target}, once a day (scripts/gate_audit.py). Run `make gate-audit "
            f"TARGET={target}` and follow {LOG}: did every step its slowest run of the day ran need to, or "
            "was a verdict, map or cache it could have trusted thrown away? Write the day's entry there, "
            "and take any gate change it finds to the owner.")


def remind(target: str, logs: Path | None = None, day: str | None = None) -> str:
    """The day's reminder for target, left in DUE for the turn's end, the first time this is asked on a
    UTC day in the main checkout; empty after it, in an agent's worktree, or where it cannot be left."""
    return leave(target, logs, day)


def remind_sweep(logs: Path | None = None, day: str | None = None) -> str:
    """The day's technical-sweep reminder, left as a check type's is and on the same terms (D918)."""
    return leave(SWEEP, logs, day)


def leave(key: str, logs: Path | None, day: str | None) -> str:
    if not key or in_linked_worktree():
        return ""
    logs, day = logs or logs_dir(), day or today()
    mark = logs / REMINDED / key
    with contextlib.suppress(OSError):
        if mark.read_text(encoding="utf-8").strip() == day:
            return ""
    try:
        text = reminder(key)
        (logs / DUE).mkdir(parents=True, exist_ok=True)
        (logs / DUE / key).write_text(text + "\n", encoding="utf-8")
        mark.parent.mkdir(parents=True, exist_ok=True)
        mark.write_text(day + "\n", encoding="utf-8")
    except OSError:
        return ""
    return text


def take_due(logs: Path) -> str:
    """The reminders left and not yet said, the folder emptied: said once, as the turn's end says them."""
    said = []
    for note in sorted((logs / DUE).glob("*")):
        try:
            said.append(note.read_text(encoding="utf-8").strip())
            note.unlink()
        except OSError:
            continue
    return "\n\n".join(text for text in said if text)


def read_lines(path: Path) -> list[dict[str, Any]]:
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    read = []
    for line in lines:
        try:
            read.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    return read


def when(stamp: str) -> datetime.datetime:
    return datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00"))


def probing(lookups: list[dict[str, Any]], run: dict[str, Any],
            readers: Callable[[str, str], list[str]] | None = None) -> list[str]:
    """What revert-red's lookups say of a check-pr run: the journal's entries made inside it, not the
    background probe's, as counts by what each file's lookup found and the files probed longest. For
    the first web file probed because its verdict was stale, which test reads what made it stale
    (read_by)."""
    began = when(run["start"])
    ended = began + datetime.timedelta(seconds=float(run.get("seconds") or 0) + 60)
    inside = [entry for entry in lookups if not entry.get("background") and began <= when(entry["at"]) <= ended]
    if not inside:
        return ["revert-red: no lookup journal entry inside this run (`.git/revert-red/lookups.jsonl`)."]
    lines = []
    for entry in inside:
        files = entry.get("files") or []
        found: dict[str, int] = {}
        for each in files:
            kind = each.get("found", "?") + (f" ({each['why']})" if each.get("why") else "")
            found[kind] = found.get(kind, 0) + 1
        counts = ", ".join(f"{kind} {count}" for kind, count in sorted(found.items(), key=lambda kv: -kv[1]))
        lines.append(f"revert-red at {entry['at']}: {len(files)} files in {entry.get('wallSeconds')} s: {counts}")
        probed = sorted((each for each in files if each.get("found") != "kept"), key=lambda each: -each.get("seconds", 0))
        traced = next((each for each in probed[:PROBED_SHOWN] if each.get("found") == "stale"
                       and each["path"].startswith("web/") and each.get("changed")), None)
        for each in probed[:PROBED_SHOWN]:
            lines.append(f"  probed {each['path']}: {each.get('seconds')} s, {each.get('verdict', '?')}; {why_probed(each)}")
            if each is traced:
                lines += read_by(each, readers or revert_red_web.importing_tests)
            lines += [f"    changed by: {subject}" for subject in each.get("changedBy") or []]
            lines += [f"    {run.get('seconds')} s  {run.get('kind')}" + ("" if run.get("passed", True) else "  failed")
                      for run in each.get("runs") or []]
    return lines


# How many of the tests reading a changed file the audit names.
READERS_NAMED = 3


def read_by(each: dict[str, Any], readers: Callable[[str, str], list[str]]) -> list[str]:
    """Of what made a web file's verdict stale, which the tests reaching that file read, and by which,
    and which none of them reads: a file none reads says the verdict was kept by a set wider than its
    tests (the gate audit of 2026-12-25). Read from the tree as it is now, through relative imports
    alone (revert_red_web.importing_tests), so a file reached through a package's name shows as unread."""
    reach = set(readers(str(ROOT), each["path"]))
    if not reach:
        return ["    which test reads what changed: none imports it by a relative path, so it cannot be told"]
    read, unread = [], []
    for changed in each["changed"]:
        if not changed.startswith("web/"):
            unread.append(changed)
            continue
        own = changed.removeprefix("web/")
        by = sorted(({own} & reach) | (set(readers(str(ROOT), changed)) & reach))
        if by:
            read.append(f"{changed} (by {', '.join(by[:READERS_NAMED])}"
                        + (f", and {len(by) - READERS_NAMED} more" if len(by) > READERS_NAMED else "") + ")")
        else:
            unread.append(changed)
    lines = [f"    of what changed, read by its {len(reach)} tests: {'; '.join(read)}"] if read else []
    if unread:
        lines.append(f"    read by none of its {len(reach)} tests: {unread}")
    return lines


def why_probed(each: dict[str, Any]) -> str:
    """Why a file's lookup found nothing to keep: what changed since its verdict, or that it had none."""
    if each.get("found") == "stale":
        changed = each.get("changed")
        return f"its verdict was stale, changed since: {changed}" if changed else "its verdict was stale"
    why = each.get("why") or str(each.get("found"))
    return f"{why} (it was {each['lastWas']} at {each.get('lastAt', '?')[:12]})" if each.get("lastWas") else why


def repeats(day: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The runs, of those that record their tree, on a tree an earlier run had passed: work a kept
    pass would have saved."""
    passed: set[str] = set()
    again = []
    for run in sorted(day, key=lambda run: run["start"]):
        tree = run.get("tree")
        if tree and tree in passed:
            again.append(run)
        if tree and not run.get("exit"):
            passed.add(tree)
    return again


def failed_again(day: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The runs on a tree an earlier run had failed and none had passed: one fault run again, not a
    fix loop's next run, whose tree a fix has changed."""
    failed: set[str] = set()
    again = []
    for run in sorted(day, key=lambda run: run["start"]):
        tree = run.get("tree")
        if not tree:
            continue
        if tree in failed:
            again.append(run)
        if run.get("exit"):
            failed.add(tree)
        else:
            failed.discard(tree)
    return again


def report(target: str, runs: list[dict[str, Any]], decisions: list[dict[str, Any]],
           lookups: list[dict[str, Any]], now: datetime.datetime) -> str:
    """The audit's page for target: its runs of the last day, and the slowest of them laid out."""
    since = now - datetime.timedelta(days=1)
    day = [run for run in runs if run.get("target") == target and when(run["start"]) >= since]
    if not day:
        return f"make {target}: no run in the day before {now:%Y-%m-%d %H:%M} UTC; nothing to audit."
    slowest = max(day, key=lambda run: run.get("seconds") or 0)
    again, rerun = repeats(day), failed_again(day)
    seconds = [run.get("seconds") or 0 for run in day]
    budget = slowest.get("budget")
    lines = [f"make {target}: {len(day)} runs in the last day, median {median(seconds):.0f} s, "
             f"{sum(1 for run in day if run.get('exit'))} failed."
             + (f" {len(again)} ran on a tree an earlier run had passed, {sum(r.get('seconds') or 0 for r in again)} s."
                if again else "")
             + (f" {len(rerun)} ran again on a tree an earlier run had failed, {sum(r.get('seconds') or 0 for r in rerun)} s."
                if rerun else ""),
             f"The slowest: {slowest['start']} in {slowest.get('worktree')}, {slowest.get('seconds')} s"
             + (f" against a budget of {budget} s" if budget else "") + f", exit {slowest.get('exit')}, load "
             f"{slowest.get('loadBefore')} to {slowest.get('loadAfter')}.", "", "Its steps, longest first "
             "(a step that ran others holds their time):"]
    steps = sorted(slowest.get("everyStep") or [[name, 0, took, False] for name, took in slowest.get("steps") or []],
                   key=lambda step: -step[2])
    lines += [f"  {step[2]:>7.1f} s  {step[0]}" + ("  FAILED" if step[3] else "") for step in steps[:STEPS_SHOWN]]
    mine = [entry for entry in decisions if entry.get("run") == run_id(target, slowest["start"])]
    lines += ["", "What it chose not to run, or how much to run, and why:"]
    lines += [f"  {entry['step']}: {entry['reason']}" for entry in mine] or [
        "  none recorded: every step it has ran in full, or the run predates the record."]
    if target == "check-pr":
        lines += ["", *probing(lookups, slowest)]
    lines += ["", f"The procedure and the day's entry: {LOG}."]
    return "\n".join(lines)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("target", help="the check type: check, check-turn, check-browser, check-pr, spot")
    args = ap.parse_args(argv)
    logs = logs_dir()
    lookups = []
    if args.target == "check-pr":
        from revert_red_timings import GATE, LOOKUPS_LOG  # noqa: PLC0415 (check-pr's audit alone reads it)

        lookups = read_lines(last_run.record_path(GATE, LOOKUPS_LOG))
    print(report(args.target, gate_runs.read(), read_lines(logs / DECISIONS), lookups,
                 datetime.datetime.now(datetime.UTC)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
