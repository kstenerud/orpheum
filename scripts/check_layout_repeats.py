#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Fails make check on a CSS rule that sets exactly what the layout parts Cluster or Stack
# ABOUTME: set, unless scripts/layout_repeats.allow lists it; the list only shrinks (D716 §4).
"""A row or column a layout part can say is said by the part (D716 §4).

    check_layout_repeats.py [--write]

`Cluster` and `Stack` (web/apps/web/src/layout.tsx) lay their children out with a gap of the space
scale's. A rule written by hand that sets the same and nothing more is the part again, with a gap
of its own to drift: two such rows stood 8 px apart where the rest stood 12
(docs/contributors/design/research/layout-sweep-2026-12-14.md).

A stylesheet cannot say which children a rule lays out, so the check is narrow: it refuses a rule
whose declarations are a part's and no others,

- `display: flex`, one `gap: var(--space-N)` and `flex-wrap: wrap`, with at most an `align-items`
  and a `justify-content` that `Cluster` takes; or
- `display: flex`, one `gap: var(--space-N)` and `flex-direction: column`, with at most an
  `align-items` that `Stack` takes;

each with or without the parts' own `min-width: 0`. A rule that sets anything else passes: a row
with a margin added is not found, which is the check's known gap.

`scripts/layout_repeats.allow` lists the rules that did when the check came, each
`<path from web/> | <selector>`: held to their class by an element's type, a child selector, a
query or a test. This check fails on such a rule the list lacks, and on a line of the list whose
rule is gone or now sets more, so the list stays what is true and only shrinks.

`--write` rewrites the list from what is found, for a commit that removes rules. It adds too, so
the list is a gate file: a branch that grows it needs the owner's `Gate-Changed:` trailer.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ALLOW = Path("scripts") / "layout_repeats.allow"
WEB = Path("web")
# The parts' own rules, which are what every other rule is compared with.
PARTS = Path("apps") / "web" / "src" / "layout.css"
HEADER = """\
# The CSS rules that set exactly what Cluster or Stack set (scripts/check_layout_repeats.py), as
# they stood when the check came: <path from web/> | <selector>. The list only shrinks: draw the
# row with the part, then run `python3 scripts/check_layout_repeats.py --write`.
"""

# Folders whose stylesheets are built or fetched, not written.
NOT_OURS = frozenset({"node_modules", "dist"})
COMMENT = re.compile(r"/\*.*?\*/", re.DOTALL)
# A block holding no other: a rule's, at the top or inside a query.
RULE = re.compile(r"([^{}]+)\{([^{}]*)\}")
SCALE_GAP = re.compile(r"var\(--space-\d+\)")
CLUSTER_MAY = {
    "align-items": {"flex-start", "center", "flex-end", "baseline"},
    "justify-content": {"flex-end", "space-between"},
    "min-width": {"0"},
}
STACK_MAY = {"align-items": {"flex-start", "center", "flex-end"}, "min-width": {"0"}}


def declarations(body: str) -> dict[str, str] | None:
    """A rule's declarations by property; None where one is set twice, which no part does."""
    out: dict[str, str] = {}
    for declaration in body.split(";"):
        name, colon, value = declaration.partition(":")
        if not colon:
            continue
        if name.strip() in out:
            return None
        out[name.strip()] = " ".join(value.split())
    return out


def repeats_a_part(body: str) -> str:
    """The part ("Cluster", "Stack") whose signature a rule's declarations are, exactly; else ""."""
    rest = declarations(body)
    if rest is None or rest.pop("display", "") != "flex" or not SCALE_GAP.fullmatch(rest.pop("gap", "")):
        return ""
    if rest.pop("flex-wrap", "") == "wrap":
        part, may = "Cluster", CLUSTER_MAY
    elif rest.pop("flex-direction", "") == "column":
        part, may = "Stack", STACK_MAY
    else:
        return ""
    return part if all(value in may.get(name, ()) for name, value in rest.items()) else ""


def rules_found(root: Path) -> dict[str, str]:
    """Every rule of web/'s own stylesheets that repeats a part, as `<path from web/> | <selector>`,
    with the part; never a built or fetched one's."""
    found: dict[str, str] = {}
    sheets = (sheet for sheet in sorted((root / WEB).rglob("*.css")) if not NOT_OURS.intersection(sheet.parts))
    for sheet in sheets:
        path = sheet.relative_to(root / WEB)
        if path == PARTS:
            continue
        for selector, body in RULE.findall(COMMENT.sub("", sheet.read_text(encoding="utf-8"))):
            part = repeats_a_part(body)
            if part and not selector.strip().startswith("@"):
                found[f"{path.as_posix()} | {' '.join(selector.split())}"] = part
    return found


def parse_allow(text: str) -> set[str]:
    """The list's rules."""
    return {" ".join(line.split()) for line in text.splitlines() if line.strip() and not line.startswith("#")}


def format_allow(found: dict[str, str]) -> str:
    """The list as written: sorted, a rule a line."""
    return HEADER + "".join(f"{rule}\n" for rule in sorted(found))


def problems(found: dict[str, str], allowed: set[str]) -> list[str]:
    """What stands between what is found and what the list says."""
    out = [
        f"web/{rule}: sets exactly what {found[rule]} sets: draw it with <{found[rule]}> "
        "(web/apps/web/src/layout.tsx), which keeps the gap on the scale"
        for rule in sorted(found.keys() - allowed)
    ]
    out += [f"{ALLOW}: {rule}: no longer repeats a part, or is gone: remove its line"
            for rule in sorted(allowed - found.keys())]
    return out


def main(arguments: list[str]) -> int:
    root = Path.cwd()
    found = rules_found(root)
    if "--write" in arguments:
        (root / ALLOW).write_text(format_allow(found), encoding="utf-8")
        print(f"check_layout_repeats: wrote {ALLOW}: {len(found)} rule(s)")
        return 0
    found_problems = problems(found, parse_allow((root / ALLOW).read_text(encoding="utf-8")))
    for problem in found_problems:
        print(problem)
    if found_problems:
        print(f"check_layout_repeats: {len(found_problems)} problem(s)")
        return 1
    print(f"check_layout_repeats: no rule sets exactly what a layout part sets, but the {len(found)} listed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
