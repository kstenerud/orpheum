#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Runs the web's eslint or prettier check and records, for the gate audit, how many files
# ABOUTME: its own cache let it skip: whether a long run was a cache thrown away or the load.
"""How much of the web's lint and format check their own caches saved (the gate audit of 2027-01-01).

    web_cache_read.py eslint|prettier -- COMMAND...

`web-lint` and `web-format-check` are stamped on the whole `web` area (area_stamp.py) and hand the
rest to eslint's and prettier's caches, so how many files a run re-read was in neither the record
nor the audit's report: a 250 s `web-lint` could not be told a cold cache from the load. This runs
COMMAND and says it through gate_audit.decided, with COMMAND's exit status its own.

- **eslint** says each file its cache skips, and each it lints, on its debug channel
  (`eslint:eslint-helpers`). COMMAND runs with that channel on; its lines are counted and kept out
  of the output, and every other line of its error output is passed on.
- **prettier** says nothing of its cache. Its cache file is read before COMMAND runs: a file it holds
  whose content has the checksum recorded is one prettier skips, if its options are the same.
  The count is of those, against the files the cache holds, so a cache emptied or thrown away
  shows as none held.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gate_audit import decided  # noqa: E402

WEB = Path(__file__).resolve().parent.parent / "web"
ESLINT_DEBUG = "eslint:eslint-helpers"
ESLINT_SKIPPED = re.compile(r"eslint:eslint-helpers Skipping file since it hasn't changed: ")
ESLINT_LINTED = re.compile(r'eslint:eslint-helpers File ".*" linted in ')
ESLINT_LINE = re.compile(r"(?:^\S+ |^\s*)eslint:eslint-helpers ")
PRETTIER_CACHE = WEB / "node_modules" / ".cache" / "prettier" / ".prettier-cache"
STEPS = {"eslint": "web-lint", "prettier": "web-format-check"}


def run_eslint(command: list[str]) -> int:
    """Runs eslint with its debug channel on, passing on all but its lines, and says what it skipped."""
    env = {**os.environ, "DEBUG": ESLINT_DEBUG}
    with subprocess.Popen(command, env=env, stderr=subprocess.PIPE, text=True, errors="replace") as running:
        assert running.stderr is not None
        skipped = linted = 0
        for line in running.stderr:
            if ESLINT_SKIPPED.search(line):
                skipped += 1
            elif ESLINT_LINTED.search(line):
                linted += 1
            elif not ESLINT_LINE.search(line):
                sys.stderr.write(line)
        status = running.wait()
    decided(STEPS["eslint"], f"eslint's cache skipped {skipped} of {skipped + linted} files; it linted {linted}")
    return status


def unflatten(text: str) -> Any:
    """A value `flatted` wrote, the form file-entry-cache keeps: every string and object in a flat
    list, referred to by its index written as a string."""
    values = json.loads(text)

    def resolve(value: Any, seen: dict[int, Any]) -> Any:
        if isinstance(value, list):
            return [follow(each, seen) for each in value]
        if isinstance(value, dict):
            return {key: follow(each, seen) for key, each in value.items()}
        return value

    def follow(reference: Any, seen: dict[int, Any]) -> Any:
        if not isinstance(reference, str):
            return reference
        index = int(reference)
        if index not in seen:
            seen[index] = None
            seen[index] = resolve(values[index], seen)
        return seen[index]
    return resolve(values[0], {})


def prettier_cached(cache: Path = PRETTIER_CACHE) -> tuple[int, int]:
    """Of the files prettier's cache holds, how many still have the content it recorded; and how
    many it holds. (0, 0) when it has none or cannot be read."""
    try:
        entries = unflatten(cache.read_text(encoding="utf-8"))
    except (OSError, ValueError, IndexError, TypeError):
        return 0, 0
    held = fresh = 0
    for entry in entries if isinstance(entries, list) else []:
        if not isinstance(entry, dict) or not isinstance(entry.get("value"), dict):
            continue
        held += 1
        try:
            content = Path(entry["key"]).read_bytes()
        except (OSError, TypeError):
            continue
        fresh += hashlib.md5(content, usedforsecurity=False).hexdigest() == entry["value"].get("hash")
    return fresh, held


def run_prettier(command: list[str], cache: Path = PRETTIER_CACHE) -> int:
    """Runs prettier after reading what its cache holds, and says what it could skip."""
    fresh, held = prettier_cached(cache)
    status = subprocess.run(command, check=False).returncode
    decided(STEPS["prettier"], f"prettier's cache held {held} files, {fresh} of them unchanged: "
                               f"it skipped at most {fresh}")
    return status


def main(argv: list[str]) -> int:
    if len(argv) < 3 or argv[0] not in STEPS or argv[1] != "--":
        print("usage: web_cache_read.py eslint|prettier -- COMMAND...", file=sys.stderr)
        return 2
    return (run_eslint if argv[0] == "eslint" else run_prettier)(argv[2:])


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
