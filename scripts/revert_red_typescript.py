# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Whether a web source file's change only removed top-level functions no source names, so
# ABOUTME: reverting restores code nothing can call (check_revert_red: UNREACHABLE).
"""Removed functions nothing reached, in the web client's TypeScript.

The Go case's reason holds here too (revert_red_unreachable): deleting a function the last caller
stopped using restores, when reverted, code nothing calls, and no test can go red. D883's commit
dropped `middleShortened` from file-picker-path.ts with the shortened button it served, and the
browser probe listed the deletion as a behaviour change nothing noticed (2026-12-29).

The question is exact within its guard, and declines whenever it cannot be sure:

* both versions are prettier's shape: a top-level function opens at column 0 with `function` (or
  `export`, `async` before it) and closes at the first line that is `}` alone, no other column-0
  line inside it but a long head's `): Type {`; its JSDoc, if any, sits just above it;
* the new version is the old with some such functions removed, their JSDoc with them, and blank
  lines aside nothing else changed: no import, no other declaration, no kept function;
* no removed function's name is a word anywhere in web/ at the new revision: so no module imports
  it, no namespace import reads it by a spelled name, and no string carries it.
"""

from __future__ import annotations

import re
import subprocess

TS_SOURCE = re.compile(r"^web/.*\.tsx?$")
FUNCTION_HEAD = re.compile(r"^(?:export\s+)?(?:async\s+)?function\*?\s+([A-Za-z_$][\w$]*)\s*[<(]")


def _git(*args: str, cwd: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["git", *args], capture_output=True, text=True, cwd=cwd, check=False)


def _function_end(lines: list[str], head: int) -> int | None:
    """The index of the line closing the top-level function opening at head, None where the shape
    is not prettier's."""
    if lines[head].rstrip().endswith("}") and lines[head].count("{") == lines[head].count("}"):
        return head
    for index in range(head + 1, len(lines)):
        line = lines[index]
        if line == "}":
            return index
        if line and not line[0].isspace() and not line.startswith(")"):
            return None  # a column-0 line inside, not a long head's `): Type {`: a template literal
    return None


def chunks(text: str) -> list[tuple[str | None, list[str]]] | None:
    """The file's non-blank lines, each top-level function with its JSDoc as one (name, lines) and
    every other line as (None, [line]); None where the file is not in the shape this can read."""
    lines = text.splitlines()
    out: list[tuple[str | None, list[str]]] = []
    index = 0
    while index < len(lines):
        start = index
        if lines[index].startswith("/**"):
            close = index
            while close < len(lines) and not lines[close].rstrip().endswith("*/"):
                close += 1
            if close == len(lines):
                return None
            if close + 1 < len(lines) and FUNCTION_HEAD.match(lines[close + 1]):
                index = close + 1
            else:
                out.extend((None, [line]) for line in lines[start:close + 1])
                index = close + 1
                continue
        head = FUNCTION_HEAD.match(lines[index])
        if head:
            end = _function_end(lines, index)
            if end is None:
                return None
            out.append((head.group(1), lines[start:end + 1]))
            index = end + 1
            continue
        if lines[index].strip():
            out.append((None, [lines[index]]))
        index += 1
    return out


def dropped_functions(before: str, after: str) -> list[str] | None:
    """The functions a change dropped, when all it did was drop top-level functions; else None."""
    split_before, split_after = chunks(before), chunks(after)
    if split_before is None or split_after is None:
        return None
    kept_names = {name for name, _ in split_after if name}
    dropped = [name for name, _ in split_before if name and name not in kept_names]
    remaining = [chunk for chunk in split_before if not (chunk[0] and chunk[0] in dropped)]
    if not dropped or remaining != split_after:
        return None
    return dropped


def unreachable_removal(tree: str, base: str, head: str, path: str) -> list[str]:
    """The removed functions when the change to the web source at `path` only removed top-level
    functions no web source names at head; else []."""
    if not TS_SOURCE.search(path):
        return []
    before = _git("show", f"{base}:{path}", cwd=tree)
    after = _git("show", f"{head}:{path}", cwd=tree)
    if before.returncode != 0 or after.returncode != 0:
        return []  # added or deleted whole: not this case
    dropped = dropped_functions(before.stdout, after.stdout)
    if not dropped:
        return []
    for name in dropped:
        used = _git("grep", "-q", "-w", "-F", "-e", name, head, "--", "web/", cwd=tree)
        if used.returncode != 1:  # 0: a web source says the name; anything else: could not tell
            return []
    return dropped
