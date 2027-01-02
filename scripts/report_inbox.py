#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The drain of the problem reports cores' admins send the project (D920 §6): each queued on
# ABOUTME: Connect is fetched over SSH into orpheum-ops, oldest first, and deleted there once written.
"""A report an admin sends waits in Connect's queue, which refuses new ones once full; this empties it.

The queue is connectd's `sent-reports/` folder, and `connectd reports list|show <name>|delete <name>`
reaches it on its host, over SSH, as everything the operator panel does is reached by
`up.sh connectd` (orpheum-ops production/README.md): no credential on the internet. The command that
runs connectd there is the one line of `sent-reports/remote` in orpheum-ops, a command and its
arguments, to which `reports …` is added.

    report_inbox.py fetch         every queued report, written into orpheum-ops's sent-reports/inbox/
    report_inbox.py done <name>   a report read and acted on: moved into sent-reports/read/
    report_inbox.py show          what a session start says: the day's fetch owed, or reports unread

A report is written whole, a temporary file renamed and synced, before its delete is asked for, so a
fetch cut short loses nothing, and a second fetch writes nothing twice: a report already held is
deleted without being written again. A full queue drops its oldest report for a newer one (D921),
so one that vanishes between the listing and its show or delete is counted as dropped, not an error. The last fetch's time is kept under the git directory, as the
morning CI look's is.
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import re
import shlex
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import flake_retry  # noqa: E402

# orpheum-ops, checked out beside this repository; ORPHEUM_OPS_DIR names it elsewhere, and in the tests
# (as .claude/hooks/on_session_start.py).
OPS_DIR_VARIABLE = "ORPHEUM_OPS_DIR"
FOLDER = "sent-reports"
REMOTE = "remote"
INBOX = "inbox"
READ = "read"
# A queued report's name, as Connect's internal/sentreports names it.
NAME = re.compile(r"^\d{8}T\d{6}Z-\d{9}\.json$")
KINDS = frozenset({"filing", "problem", "bugreport"})
# The day it is, in place of the clock's: the tests' own day (as scripts/ci_evidence.py).
TODAY_VARIABLE = "ORPHEUM_TODAY"
TIMEOUT_SECONDS = 120


class DrainError(Exception):
    """A fetch that stopped: what was written before it stays written, and its delete is asked again."""


def folder() -> Path:
    ops = os.environ.get(OPS_DIR_VARIABLE)
    return (Path(ops) if ops else flake_retry.ROOT.parent / "orpheum-ops") / FOLDER


def stamp() -> Path:
    return flake_retry.common_dir() / "gate-logs" / "report-inbox-fetched"


def today() -> datetime.date:
    named = os.environ.get(TODAY_VARIABLE)
    return datetime.date.fromisoformat(named) if named else datetime.datetime.now(datetime.UTC).date()


def last_fetch(path: Path) -> datetime.datetime | None:
    try:
        return datetime.datetime.fromisoformat(path.read_text().strip())
    except (OSError, ValueError):
        return None


def remote(place: Path) -> list[str]:
    """The command that runs connectd on the queue's host, from its one line."""
    try:
        line = (place / REMOTE).read_text(encoding="utf-8").strip()
    except OSError as err:
        raise DrainError(f"{place / REMOTE} names no command that runs connectd on the queue's host: "
                         "one line, such as `ssh root@<host> /srv/connect/up.sh connectd`") from err
    return shlex.split(line)


def reports(command: list[str], *arguments: str) -> str:
    """`connectd reports …` run on the queue's host: what it printed."""
    try:
        done = subprocess.run([*command, "reports", *arguments], capture_output=True, text=True,
                              timeout=TIMEOUT_SECONDS, check=False)
    except (OSError, subprocess.TimeoutExpired) as err:
        raise DrainError(f"connectd reports {' '.join(arguments)}: {err}") from err
    if done.returncode != 0:
        raise DrainError(f"connectd reports {' '.join(arguments)} failed ({done.returncode}): "
                         f"{done.stderr.strip()}")
    return done.stdout


def queued(listing: str) -> list[str]:
    """The names `reports list` printed, oldest first, each checked before it reaches a path."""
    names = []
    for line in listing.splitlines():
        name = line.split("\t", 1)[0]
        if not NAME.match(name):
            raise DrainError(f"connectd reports list printed {line!r}, not a report's name and size")
        names.append(name)
    return names


def checked(name: str, shown: str) -> bytes:
    """The report `reports show` printed, whole, once it reads as one."""
    try:
        report = json.loads(shown)
    except json.JSONDecodeError as err:
        raise DrainError(f"connectd reports show {name} printed no report: {err}") from err
    if not isinstance(report, dict) or report.get("kind") not in KINDS or not report.get("markdown"):
        raise DrainError(f"connectd reports show {name} printed no report: it has no kind or Markdown")
    return shown.encode("utf-8")


def write_whole(path: Path, content: bytes) -> None:
    """content at path, or nothing there: a temporary file beside it, synced and renamed."""
    temporary = path.with_name(f".{path.name}.incoming")
    with open(temporary, "wb") as out:
        out.write(content)
        out.flush()
        os.fsync(out.fileno())
    os.replace(temporary, path)
    directory = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def fetch(place: Path, command: list[str], kept: Path, now: datetime.datetime) -> str:
    """Every queued report written into the inbox and then deleted from the queue: what it did."""
    inbox, read = place / INBOX, place / READ
    inbox.mkdir(parents=True, exist_ok=True)
    written = held = dropped = 0
    for name in queued(reports(command, "list")):
        try:
            if (inbox / name).exists() or (read / name).exists():
                held += 1  # a fetch before this one wrote it and stopped before the delete
            else:
                write_whole(inbox / name, checked(name, reports(command, "show", name)))
                written += 1
            reports(command, "delete", name)
        except DrainError:
            if name in queued(reports(command, "list")):
                raise
            dropped += 1  # a full queue dropped it, its oldest, for a newer one (D921)
    kept.parent.mkdir(parents=True, exist_ok=True)
    kept.write_text(now.isoformat() + "\n", encoding="utf-8")
    said = f"report-inbox: {written} report(s) fetched into {inbox}"
    if held:
        said += f"; {held} already held, deleted from the queue"
    if dropped:
        said += f"; {dropped} dropped by the full queue as it was fetched (D921)"
    return said + "\n" + (unread(place) or "report-inbox: nothing waits unread")


def done(place: Path, name: str) -> str:
    """A report read and acted on, moved out of the inbox."""
    if not NAME.match(name) or not (place / INBOX / name).is_file():
        raise DrainError(f"{place / INBOX} holds no report {name!r}")
    (place / READ).mkdir(parents=True, exist_ok=True)
    os.replace(place / INBOX / name, place / READ / name)
    return f"report-inbox: {name} moved to {place / READ}"


def unread(place: Path) -> str | None:
    try:
        names = sorted(entry.name for entry in (place / INBOX).iterdir() if NAME.match(entry.name))
    except OSError:
        return None
    if not names:
        return None
    return (f"{len(names)} sent report(s) wait unread in {place / INBOX} (D920 §6): read each, register or "
            "fix what it shows, then `python3 scripts/report_inbox.py done <name>`. The oldest is "
            f"{names[0]}.")


def owed(place: Path, kept: Path) -> str | None:
    """What a session start says: the day's fetch, when the last was before today, and what waits."""
    if not (place / REMOTE).is_file():
        return None  # no queue named here: a contributor's clone, CI
    said = []
    since = last_fetch(kept)
    if since is None or since.date() < today():
        said.append("The day's fetch of sent reports is owed (D920 §6): run `python3 scripts/report_inbox.py "
                    "fetch`." + (f" The last was {since:%Y-%m-%d}." if since else ""))
    waiting = unread(place)
    if waiting:
        said.append(waiting)
    return " ".join(said) or None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("action", choices=["fetch", "done", "show"])
    parser.add_argument("name", nargs="?")
    arguments = parser.parse_args(argv)
    place = folder()
    try:
        if arguments.action == "show":
            said = owed(place, stamp())
            if said:
                print(said)
        elif arguments.action == "done":
            if not arguments.name:
                parser.error("done takes the report's name")
            print(done(place, arguments.name))
        else:
            print(fetch(place, remote(place), stamp(), datetime.datetime.now(datetime.UTC)))
    except DrainError as err:
        print(f"report-inbox: {err}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
