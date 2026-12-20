#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The flaky tests docs/contributors/flakes.md registers, and which of them a failed gate's
# ABOUTME: output shows, so that each occurrence is added to its entry rather than re-run blind.
"""A flake seldom repeats on demand, so the register gathers its evidence one failure at a time
(D765). That holds only if each failure of a listed flake is noticed as one: quiet_gate names the
entry under a failed run's lines whenever the output holds the entry's **Seen as** string."""

from __future__ import annotations

import re
from pathlib import Path

REGISTER = Path(__file__).resolve().parent.parent / "docs" / "contributors" / "flakes.md"
ENTRY = re.compile(r"^### (F\d+) — (.+)$")
SEEN_AS = re.compile(r"^\*\*Seen as:\*\* `([^`]+)`")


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


def known_in(output: str, text: str | None = None) -> list[str]:
    """A line for each registered flake whose signature the output holds."""
    if text is None:
        text = REGISTER.read_text(encoding="utf-8") if REGISTER.is_file() else ""
    return [f"A known flake, {flake} ({heading}), is in this failure: add the occurrence to its entry in "
            f"docs/contributors/flakes.md and take its next step; do not re-run blind (D765)."
            for flake, heading, seen in register(text) if seen in output]
