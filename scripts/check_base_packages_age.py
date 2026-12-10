#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: In check-pr: fails when the runtime base image's packages were last taken anew too long
# ABOUTME: ago, naming the date to move, so Debian's updates reach a release by a check, not by memory.
"""The age of the runtime base's packages (the owner, 2026-12-10: "yes, but only on a check-pr").

    check_base_packages_age.py             check deploy/Containerfile against today
    check_base_packages_age.py --today D   against the day D (YYYY-MM-DD), for a test

A release's image is built on a runtime base published once for each content key, so the base's
Debian packages are taken anew only when the stage's text changes. Its
`ARG RUNTIME_BASE_PACKAGES_AS_OF=<day>` is the text to change for that alone. Nothing moved it but
someone remembering to (principles §17): past MAX_AGE_DAYS since that day, check-pr fails and says to
move it to today, which publishes a new base with the next release.
"""

from __future__ import annotations

import argparse
import datetime
import re
import sys
from pathlib import Path

CONTAINERFILE = Path(__file__).resolve().parent.parent / "deploy" / "Containerfile"
ARGUMENT = "RUNTIME_BASE_PACKAGES_AS_OF"
MAX_AGE_DAYS = 30


def packages_as_of(text: str) -> datetime.date | None:
    """The day the Containerfile text says the base's packages were taken, or None for no such line."""
    found = re.search(rf"^ARG {ARGUMENT}=(\d{{4}}-\d{{2}}-\d{{2}})\s*$", text, re.MULTILINE)
    return datetime.date.fromisoformat(found.group(1)) if found else None


def problem(text: str, today: datetime.date) -> str | None:
    """Why the base's packages fail the check on today, or None when they pass."""
    as_of = packages_as_of(text)
    if as_of is None:
        return f"deploy/Containerfile has no `ARG {ARGUMENT}=<YYYY-MM-DD>` line: the check has nothing to read."
    age = (today - as_of).days
    if age <= MAX_AGE_DAYS:
        return None
    return (
        f"the runtime base's packages were last taken anew on {as_of.isoformat()}, {age} days ago "
        f"(more than {MAX_AGE_DAYS}). Set `ARG {ARGUMENT}={today.isoformat()}` in deploy/Containerfile: "
        "the next release then publishes a base with Debian's updates."
    )


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--today", type=datetime.date.fromisoformat, default=None)
    arguments = parser.parse_args(argv)
    today = arguments.today or datetime.datetime.now(datetime.timezone.utc).date()
    why = problem(CONTAINERFILE.read_text(encoding="utf-8"), today)
    if why is not None:
        print(f"check_base_packages_age: {why}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
