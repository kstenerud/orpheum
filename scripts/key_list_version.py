#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Prints the version of a publisher key list as served, for the release workflow to write
# ABOUTME: into the unsigned release record, so no person has to remember it after a key change.
"""The version of a key list (`.well-known/orpheum/publisher-root/latest`), read from a file.

    key_list_version.py <file>

The list is lines of `field value`; its version is the one `version <n>` line. A list with none,
with several, or with one that is no whole number above zero prints nothing and exits 1: the
workflow then stops, since a record under a guessed version is one cores pass over (v0.8.15 was
signed under version 1 the day after the list became version 2, 2026-11-27). Nothing here checks the
list's signatures: the owner's `discovery-sign release` does, against the owner's own folder, and
`release-record` refuses a version older than the record's own.
"""

from __future__ import annotations

import sys
from pathlib import Path


def version_of(text: str) -> int | None:
    """The key list's version, or None when the text states none, several or a bad one."""
    stated = [line.split()[1:] for line in text.splitlines() if line.split()[:1] == ["version"]]
    if len(stated) != 1 or len(stated[0]) != 1 or not stated[0][0].isascii() or not stated[0][0].isdigit():
        return None
    version = int(stated[0][0])
    return version if version > 0 else None


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: key_list_version.py <file>", file=sys.stderr)
        return 2
    version = version_of(Path(argv[1]).read_text())
    if version is None:
        print(f"key_list_version: {argv[1]} states no one version above zero", file=sys.stderr)
        return 1
    print(version)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
