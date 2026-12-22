#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Fails make check when a browser storage key breaks naming.md §6: its constant is not its
# ABOUTME: last segment plus Key, or the key is not `orpheum.` and camelCase words joined by dots.
"""A browser storage key and its constant are named as naming.md §6 says (D783 §6).

    check_storage_keys.py [ROOT]

Read from the web's tracked TypeScript (`web/**/*.ts`, `*.tsx`; not a declaration file, a test or
an e2e spec): each string that starts `orpheum.` followed by a letter. It is a storage key, and
it is `orpheum` and camelCase words joined by dots alone: no `-`, `_`, `/` or `:` (K3). Each
constant declared to one, `const <name> = "orpheum.…"`, is the key's last segment plus `Key`
(K1): `limitedNetworkCapKbpsKey` holds `orpheum.dataCap.limitedNetworkCapKbps`.

A prefix, a string ending in a dot or holding `${…}` (`orpheum.core.${coreId}.`), is the start of
keys: its written segments are read, and its constant is not.

A constant whose name starts `former` holds a renamed key's old name, which the mover of
D783 §5 reads once and removes; its old name is the one thing it may not change, so it is not
read.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

KEY_LITERAL = re.compile(r"""["'`](orpheum\.[A-Za-z][^"'`\s]*)["'`]""")
WELL_FORMED = re.compile(r"orpheum(\.[a-z][A-Za-z0-9]*)+")
DECLARED = re.compile(r"""\b(?:const|let|var)\s+(\w+)\s*(?::\s*[\w.]+\s*)?=\s*["'`](orpheum\.[^"'`]*)["'`]""")
COMMENT = re.compile(r"//[^\n]*|/\*.*?\*/", re.S)


def without_comments(source: str) -> str:
    """source with its comments blanked to their newlines, so line numbers hold."""
    return COMMENT.sub(lambda match: "\n" * match.group(0).count("\n"), source)


def is_read(path: str) -> bool:
    """Whether a tracked path is the web's own TypeScript, not a declaration, test or e2e spec."""
    return (path.startswith("web/") and path.endswith((".ts", ".tsx")) and not path.endswith(".d.ts")
            and ".test." not in path and "/e2e/" not in path and "/node_modules/" not in path)


def source_files(root: Path) -> list[str]:
    listed = subprocess.run(["git", "-C", str(root), "ls-files", "web"], check=True, capture_output=True,
                            text=True).stdout.splitlines()
    return [path for path in listed if is_read(path)]


def is_prefix(key: str) -> bool:
    """Whether key is the start of keys, `orpheum.core.` or `orpheum.core.${coreId}.`, not a key."""
    return key.endswith(".") or "${" in key


def fixed_part(key: str) -> str:
    """The segments of key written out: a prefix's, without its open end."""
    return key.split("${", 1)[0].rstrip(".")


def problems_in(path: str, source: str) -> list[str]:
    source = without_comments(source)
    found = []
    for match in KEY_LITERAL.finditer(source):
        key = match.group(1)
        if not WELL_FORMED.fullmatch(fixed_part(key)) and fixed_part(key) != "orpheum":
            line = source.count("\n", 0, match.start()) + 1
            found.append(f"{path}:{line}: {key!r} is not `orpheum` and camelCase words joined by dots "
                         "(naming.md §6, K3)")
    for match in DECLARED.finditer(source):
        name, key = match.group(1), match.group(2)
        wanted = key.rsplit(".", 1)[-1] + "Key"
        if name != wanted and not name.startswith("former") and not is_prefix(key):
            line = source.count("\n", 0, match.start(1)) + 1
            found.append(f"{path}:{line}: {name} holds {key!r}; it is {wanted}, the key's last segment "
                         "plus Key (naming.md §6, K1)")
    return found


def problems(root: Path, paths: list[str] | None = None) -> list[str]:
    found = []
    for path in source_files(root) if paths is None else paths:
        found += problems_in(path, (root / path).read_text(encoding="utf-8"))
    return found


def main(argv: list[str]) -> int:
    root = Path(argv[0]) if argv else Path(".")
    found = problems(root)
    for problem in found:
        print(problem)
    if found:
        print("check_storage_keys: name the constant for its key's last segment, or the key for what it "
              "holds; a renamed key's old name is read once by a mover (naming.md §6, D783 §5)")
        return 1
    print("check_storage_keys: every browser storage key is dotted camelCase and its constant is its last "
          "segment plus Key")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
