#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The flaky tests docs/contributors/flakes.md registers, and which of them a failed gate's
# ABOUTME: output shows, so that each occurrence is added to its entry rather than re-run blind.
"""A flake seldom repeats on demand, so the register gathers its evidence one failure at a time
(D765). That holds only if each failure of a listed flake is noticed as one: quiet_gate names the
entry under a failed run's lines whenever the output's failure lines hold the entry's **Seen as**
string. A test's name is printed for its passing runs too, by vitest's header over what it printed
and by each runner's line for a pass, so those lines are not read (flakes.md, F3's and F4's
**Named falsely**; the owner, 2026-12-21). flake_retry.py retries a failed test by the same
strings, matched against its own failure alone (D907)."""

from __future__ import annotations

import re
from pathlib import Path

REGISTER = Path(__file__).resolve().parent.parent / "docs" / "contributors" / "flakes.md"
ENTRY = re.compile(r"^### (F\d+) — (.+)$")
SEEN_AS = re.compile(r"^\*\*Seen as:\*\* `([^`]+)`")
# The header vitest prints over what a test wrote, passing or not; its block runs to a blank line.
PRINTED = re.compile(r"^(stderr|stdout) \| ")
# The line each runner prints for a test that passed: vitest's and Playwright's tick, Go's PASS and
# ok, and Go's RUN, printed before it is known whether the test passes.
PASSED = re.compile(r"^\s*(✓|ok\s|--- PASS:|=== (RUN|PAUSE|CONT)\s)")


def register(text: str) -> list[tuple[str, str, str]]:
    """Each entry whose signature is known, as (its id, its heading, the string it is seen as)."""
    entries: list[tuple[str, str, str]] = []
    heading: tuple[str, str] | None = None
    for line in text.splitlines():
        if found := ENTRY.match(line):
            heading = (found.group(1), found.group(2))
        elif heading and (seen := SEEN_AS.match(line)):
            entries.append((*heading, seen.group(1)))
            heading = None
    return entries


def failure_lines(output: str) -> list[str]:
    """The output's lines less those a passing test prints: a pass's line and the blocks vitest
    prints under a test's name, which a failing test's own lines (its ×, FAIL, error) never are."""
    kept: list[str] = []
    printed = False
    for line in output.splitlines():
        if PRINTED.match(line):
            printed = True
        elif printed and not line.strip():
            printed = False
        elif not printed and not PASSED.match(line):
            kept.append(line)
    return kept


def known_in(output: str, text: str | None = None) -> list[str]:
    """A line for each registered flake whose signature the output's failure lines hold."""
    lines = failure_lines(output)
    if text is None:
        text = REGISTER.read_text(encoding="utf-8") if REGISTER.is_file() else ""
    return [f"A known flake, {flake} ({heading}), is in this failure: add the occurrence to its entry in "
            f"docs/contributors/flakes.md and take its next step; do not re-run blind (D765)."
            for flake, heading, seen in register(text) if any(seen in line for line in lines)]
