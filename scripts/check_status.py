#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Keeps docs/contributors/status.md the one place that says where each feature stands:
# ABOUTME: rows well formed, a built row's proof paths real, every plan pointing to its row.
"""Check docs/contributors/status.md against the plans and the tree (the owner, 2027-01-01).

- Each row has a kebab-case id, unique, and one of the five levels.
- A `built` or `partly built` row names its proof: backticked paths, each of which exists.
- Each plan under design/plans/ (its README aside) is linked from a row's Behind column, and
  says where it stands by one line pointing to a row that exists.
- No plan carries a status of its own: no `Status:` line, no "State against the code" line.

A feat commit keeping its row current is lint_commits.py's (`check_status_row`).
"""

from __future__ import annotations

import re
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATUS = Path("docs/contributors/status.md")
PLANS = Path("docs/contributors/design/plans")

LEVELS = ("built", "partly built", "designed", "proposed", "deferred")
PROVEN_LEVELS = ("built", "partly built")

ROW_RE = re.compile(r"^\| `([^`]+)` \|")
ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
PATH_RE = re.compile(r"`([^`]+)`")
PLAN_LINK_RE = re.compile(r"\]\(design/plans/([^)#]+\.md)(?:#[^)]*)?\)")
POINTER_RE = re.compile(
    r"^Where it stands: \[status\.md\]\(\.\./\.\./status\.md\), rows? (`[^`]+`(?:(?:, | and )`[^`]+`)*)\.$",
    re.MULTILINE,
)
OWN_STATUS_RE = re.compile(r"^(?:\*\*Status:?\*\*:?|Status:|\*\*State against the code)", re.MULTILINE)


@dataclass(frozen=True)
class Row:
    line: int
    id: str
    level: str
    behind: str
    proof: str


def rows_of(text: str) -> tuple[list[Row], list[str]]:
    """The table rows of status.md, and the problems of their shape."""
    rows: list[Row] = []
    problems: list[str] = []
    for number, line in enumerate(text.splitlines(), start=1):
        if not ROW_RE.match(line):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split(" | ")]
        if len(cells) != 6:
            problems.append(f"status.md:{number}: a row has six cells (Row, Feature, Level, Left, Behind, Proof), this has {len(cells)}")
            continue
        row = Row(number, cells[0].strip("`"), cells[2], cells[4], cells[5])
        rows.append(row)
    return rows, problems


def check_rows(rows: list[Row], root: Path) -> list[str]:
    problems: list[str] = []
    seen: dict[str, int] = {}
    for row in rows:
        where = f"status.md:{row.line}"
        if not ID_RE.match(row.id):
            problems.append(f"{where}: row id `{row.id}` is not kebab-case")
        if row.id in seen:
            problems.append(f"{where}: row id `{row.id}` is also row {seen[row.id]}'s")
        seen.setdefault(row.id, row.line)
        if row.level not in LEVELS:
            problems.append(f"{where}: level '{row.level}' is none of {', '.join(LEVELS)}")
        if row.level in PROVEN_LEVELS:
            paths = PATH_RE.findall(row.proof)
            if not paths:
                problems.append(f"{where}: a {row.level} row names its proof, a backticked path")
            for path in paths:
                if not (root / path).exists():
                    problems.append(f"{where}: proof `{path}` does not exist")
    return problems


def check_plans(rows: list[Row], root: Path) -> list[str]:
    problems: list[str] = []
    ids = {row.id for row in rows}
    linked = {name for row in rows for name in PLAN_LINK_RE.findall(row.behind)}
    for plan in sorted((root / PLANS).glob("*.md")):
        if plan.name == "README.md":
            continue
        name = f"{PLANS / plan.name}"
        text = plan.read_text(encoding="utf-8")
        if plan.name not in linked:
            problems.append(f"{name}: no row of status.md links it in its Behind column")
        pointer = POINTER_RE.search(text)
        if pointer is None:
            problems.append(
                f"{name}: says where it stands by the line "
                "'Where it stands: [status.md](../../status.md), row `<id>`.'"
            )
        else:
            for named in PATH_RE.findall(pointer.group(1)):
                if named not in ids:
                    problems.append(f"{name}: points to row `{named}`, which status.md has not")
        own = OWN_STATUS_RE.search(text)
        if own is not None:
            line = text.count("\n", 0, own.start()) + 1
            problems.append(f"{name}:{line}: carries a status of its own; status.md's row says it")
    return problems


def check(root: Path) -> list[str]:
    status = root / STATUS
    if not status.exists():
        return [f"{STATUS}: missing"]
    rows, problems = rows_of(status.read_text(encoding="utf-8"))
    return problems + check_rows(rows, root) + check_plans(rows, root)


def row_ids(root: Path) -> set[str]:
    """The row ids status.md has; none where it is absent."""
    status = root / STATUS
    if not status.exists():
        return set()
    return {row.id for row in rows_of(status.read_text(encoding="utf-8"))[0]}


def main() -> int:
    problems = check(ROOT)
    for p in problems:
        print(f"check_status: {p}", file=sys.stderr)
    if problems:
        print(f"check_status: {len(problems)} problem(s); the rules are status.md's head", file=sys.stderr)
        return 1
    print(f"check_status: {len(row_ids(ROOT))} rows, every plan pointing to one")
    return 0


if __name__ == "__main__":
    sys.exit(main())
