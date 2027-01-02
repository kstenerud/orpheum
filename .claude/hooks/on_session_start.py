#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: SessionStart hook: tells the session what the last batch still owes, such as a full
# ABOUTME: check-pr after a targeted re-run passed (process review F2), and when the day's token
# ABOUTME: audit is not yet in its log, the morning CI look, and the month's provider review; shown, never run.
from __future__ import annotations

import datetime
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import hooklib

AUDIT_LOG = "docs/contributors/design/research/token-audit-log.md"
# The line of the log that says the audit is made each day; the owner's ending of it rewords the line.
AUDIT_IS_DAILY = re.compile(r"^Audit: daily\b", re.M)
AUDIT_ENTRY = re.compile(r"^## (\d{4}-\d{2}-\d{2})$", re.M)
# The day it is, in place of the clock's: the tests' own day.
TODAY_VARIABLE = "ORPHEUM_TODAY"
# The provider plan is the private ops repository's, checked out beside this one (orpheum-ops's
# README, Layout); ORPHEUM_OPS_DIR names it elsewhere, and in the tests.
OPS_DIR_VARIABLE = "ORPHEUM_OPS_DIR"
PROVIDERS = "providers.md"
PROVIDERS_REVIEWED = re.compile(r"^Reviewed: (\d{4}-\d{2}-\d{2})$", re.M)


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


def providers_review_due() -> str | None:
    """What to say when the provider plan's last review is of an earlier month than today's."""
    ops = Path(os.environ.get(OPS_DIR_VARIABLE) or hooklib.ROOT.parent / "orpheum-ops")
    try:
        plan = (ops / PROVIDERS).read_text(encoding="utf-8")
    except OSError:
        return None  # no ops repository here: a contributor's clone, CI
    found = PROVIDERS_REVIEWED.search(plan)
    if found is None:
        return (f"{ops / PROVIDERS} has no \"Reviewed: YYYY-MM-DD\" line, so its monthly review "
                "cannot be told owed: put the line back (the owner, 2026-12-23).")
    reviewed, now = datetime.date.fromisoformat(found.group(1)), today()
    if (reviewed.year, reviewed.month) >= (now.year, now.month):
        return None
    return (f"The monthly provider review is owed: {ops / PROVIDERS} was last reviewed "
            f"{reviewed}. Work through its \"Monthly review\" list, set its Reviewed line to "
            "today and commit it in orpheum-ops before the day's work ends (the owner, 2026-12-23).")


def main() -> None:
    hooklib.read_event()
    done = subprocess.run([sys.executable, str(hooklib.ROOT / "scripts" / "check_pr_debt.py"), "show"],
                          cwd=hooklib.ROOT, capture_output=True, text=True, check=False)
    # The morning CI look (D907 §5): owed when the last was before today, where a register is.
    look = subprocess.run([sys.executable, str(hooklib.ROOT / "scripts" / "ci_evidence.py"), "show"],
                          cwd=hooklib.ROOT, capture_output=True, text=True, check=False)
    # The sent reports' drain (D920 §6): the day's fetch owed, and the reports fetched not yet read.
    inbox = subprocess.run([sys.executable, str(hooklib.ROOT / "scripts" / "report_inbox.py"), "show"],
                           cwd=hooklib.ROOT, capture_output=True, text=True, check=False)
    said = "\n\n".join(part for part in (done.stdout.strip(), look.stdout.strip(), inbox.stdout.strip(),
                                           audit_due(), providers_review_due()) if part)
    if said:
        json.dump({"hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": said}}, sys.stdout)


if __name__ == "__main__":
    main()
