#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Fails make check when a web component reaches for something a view may not, unless
# ABOUTME: scripts/views.allow lists that file with that kind of reach; the list only shrinks.
"""A web component is a view (the owner, 2026-12-08).

    check_views.py [--write]

A view draws from props, its own state and named behaviour hooks, and its actions trigger
behaviours. It holds no effect, timer or listener, touches no page or storage, writes no ref,
calls no server and declares no hook: a behaviour (a `*.ts` hook or model) does (docs/contributors/design/research/
components-as-views-2026-12-08.md and its expert-opinion note, §7).

`web/eslint.views.config.js` finds each reach in the apps' `*.tsx` files and names its kind
(`effect`, `hook`, `listener`, `page`, `ref`, `server`, `storage`, `timer`) before its message's colon.
`scripts/views.allow` lists the files that reached when the rule came, each `<path> | <kinds>`.
This check fails on:

- a kind of reach in a file the list does not give that kind to: a new component, or a listed one
  reaching for something more;
- a kind the list gives a file that the file no longer reaches for, or a listed file that is gone,
  so the list stays what is true and only shrinks.

`--write` rewrites the list from what is found, for a commit that removes reaches. It adds too, so
the list is a gate file: a branch that grows it needs the owner's `Gate-Changed:` trailer.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ALLOW = Path("scripts") / "views.allow"
WEB = Path("web")
KIND = re.compile(r"\b(effect|hook|listener|page|ref|server|storage|timer): ")
HEADER = """\
# The web components that reach for what a view may not (scripts/check_views.py), each with the
# kinds of reach it had when the rule came: <path from web/> | <kinds>. The list only shrinks:
# move the reach into a behaviour hook, then run `python3 scripts/check_views.py --write`.
"""


def kinds_found(report: list[dict], web_root: str) -> dict[str, set[str]]:
    """Each file's kinds of reach, by its path from web/, from ESLint's JSON report."""
    found: dict[str, set[str]] = {}
    prefix = web_root.rstrip("/") + "/"
    for entry in report:
        kinds = {
            match.group(1)
            for message in entry.get("messages", [])
            if (match := KIND.search(message.get("message", "")))
        }
        if kinds:
            found[entry["filePath"].removeprefix(prefix)] = kinds
    return found


def parse_allow(text: str) -> dict[str, set[str]]:
    """The list's files and the kinds each may reach for."""
    allowed: dict[str, set[str]] = {}
    for line in text.splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        path, _, kinds = line.partition("|")
        allowed[path.strip()] = set(kinds.split())
    return allowed


def format_allow(found: dict[str, set[str]]) -> str:
    """The list as written: sorted, a file a line."""
    lines = [f"{path} | {' '.join(sorted(kinds))}" for path, kinds in sorted(found.items())]
    return HEADER + "\n".join(lines) + "\n"


def problems(found: dict[str, set[str]], allowed: dict[str, set[str]]) -> list[str]:
    """What stands between what is found and what the list says."""
    out: list[str] = []
    for path in sorted(found.keys() | allowed.keys()):
        new = found.get(path, set()) - allowed.get(path, set())
        gone = allowed.get(path, set()) - found.get(path, set())
        if new:
            out.append(
                f"web/{path}: a view does not reach for this ({', '.join(sorted(new))}): "
                "move it into a behaviour hook (a *.ts file) the component calls"
            )
        if gone and path not in found:
            out.append(f"{ALLOW}: {path} no longer reaches for anything, or is gone: remove its line")
        elif gone:
            out.append(f"{ALLOW}: {path} no longer has: {', '.join(sorted(gone))}: remove from its line")
    return out


def run_lint(root: Path) -> list[dict]:
    """ESLint's report of the views configuration over the apps."""
    result = subprocess.run(
        ["npm", "exec", "--", "eslint", "-c", "eslint.views.config.js", "-f", "json", "apps"],
        cwd=root / WEB,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode not in (0, 1):
        raise SystemExit(f"check_views: eslint failed:\n{result.stderr or result.stdout}")
    return json.loads(result.stdout)


def main(arguments: list[str]) -> int:
    root = Path.cwd()
    found = kinds_found(run_lint(root), str((root / WEB).resolve()))
    if "--write" in arguments:
        (root / ALLOW).write_text(format_allow(found))
        print(f"check_views: wrote {ALLOW}: {len(found)} file(s)")
        return 0
    found_problems = problems(found, parse_allow((root / ALLOW).read_text()))
    for problem in found_problems:
        print(problem)
    if found_problems:
        print(f"check_views: {len(found_problems)} problem(s)")
        return 1
    print(f"check_views: no component reaches for what a view may not, but the {len(found)} listed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
