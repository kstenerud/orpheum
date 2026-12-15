#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: SessionStart hook: tells the session what the last batch still owes, such as a full
# ABOUTME: check-pr after a targeted re-run passed (process review F2), and when the day's token
# ABOUTME: audit is not yet in its log; shown, never run.
from __future__ import annotations

import datetime
import json
import os
import re
import subprocess
import sys

import hooklib

AUDIT_LOG = "docs/contributors/design/research/token-audit-log.md"
# The line of the log that says the audit is made each day; the owner's ending of it rewords the line.
AUDIT_IS_DAILY = re.compile(r"^Audit: daily\b", re.M)
AUDIT_ENTRY = re.compile(r"^## (\d{4}-\d{2}-\d{2})$", re.M)
# The day it is, in place of the clock's: the tests' own day.
TODAY_VARIABLE = "ORPHEUM_TODAY"


def today() -> datetime.date:
    named = os.environ.get(TODAY_VARIABLE)
    return datetime.date.fromisoformat(named) if named else datetime.datetime.now(datetime.UTC).date()


def audit_due() -> str | None:
    """What to say when the log's last entry is of a day before today, while the audit is daily."""
    try:
        log = (hooklib.ROOT / AUDIT_LOG).read_text(encoding="utf-8")
    except OSError:
        return None
    entries = AUDIT_ENTRY.findall(log)
    if not AUDIT_IS_DAILY.search(log) or not entries or datetime.date.fromisoformat(max(entries)) >= today():
        return None
    return (f"The daily token audit is due: the last entry of {AUDIT_LOG} is {max(entries)}'s. Make today's "
            "by its \"How a day's entry is made\" before the day's work ends (the owner, 2026-12-15).")


def main() -> None:
    hooklib.read_event()
    done = subprocess.run([sys.executable, str(hooklib.ROOT / "scripts" / "check_pr_debt.py"), "show"],
                          cwd=hooklib.ROOT, capture_output=True, text=True, check=False)
    said = "\n\n".join(part for part in (done.stdout.strip(), audit_due()) if part)
    if said:
        json.dump({"hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": said}}, sys.stdout)


if __name__ == "__main__":
    main()
