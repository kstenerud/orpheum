#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The catalogue of technical-debt kinds (docs/contributors/debt-kinds.md, D918): its card ids,
# ABOUTME: which the Debt-Kind commit trailer, code-debt.md's Kind column and the sweep's ledger cite.
"""The ids of debt-kinds.md's cards. A card is a heading `### K<n> — <name>`; an id once given is never
reused, and a retired kind keeps its card, marked retired, so old trailers still resolve (D918)."""

from __future__ import annotations

import re
import subprocess

DOC = "docs/contributors/debt-kinds.md"
CARD_RE = re.compile(r"^### (K\d+) — ", re.MULTILINE)
# What a commit that owes a Debt-Kind trailer names when it touches no kind: a bug of logic, a wording fix.
NONE = "none"


def kinds_of(text: str) -> frozenset[str]:
    return frozenset(CARD_RE.findall(text))


CODE_DEBT = "docs/contributors/code-debt.md"


def unknown_kinds_in_code_debt(text: str, known: frozenset[str]) -> list[str]:
    """code-debt.md's rows whose Kind cell names a card the catalogue has not, or is empty: each as
    '<the row's first words>: <what it names>'. A dash stands for a gap in tooling or an unbuilt feature."""
    bad, column = [], None
    for line in text.splitlines():
        if not line.startswith("|"):
            column = None
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if column is None:
            column = cells.index("Kind") if "Kind" in cells else -1
            continue
        if column < 0 or set(cells[0]) <= set("-: ") or column >= len(cells):
            continue
        named = cells[column].replace(",", " ").split()
        if named == ["—"]:
            continue
        unknown = [kind for kind in named if kind not in known]
        if unknown or not named:
            bad.append(f"{' '.join(cells[0].split()[:6])}: {' '.join(unknown) or '(none)'}")
    return bad


def kinds_at(ref: str) -> frozenset[str] | None:
    """The card ids the catalogue has at ref (`:` alone is the index); None where it has no catalogue."""
    spec = f"{ref}{DOC}" if ref == ":" else f"{ref}:{DOC}"
    shown = subprocess.run(["git", "show", spec], capture_output=True, text=True)
    if shown.returncode != 0:
        return None
    return kinds_of(shown.stdout)
