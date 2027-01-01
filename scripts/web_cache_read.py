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

**A cold cache** (the gate audit of 2027-01-01, the owner's go the same day): an agent's new worktree
starts with none, as `npm ci` leaves `node_modules/.cache` empty, and eslint keys its cache by
absolute path, so none can be carried over; its first lint read 2,370 of 2,375 files in 161 s, where a
warm one took 3 s. Where a cache holds fewer than half the web's sources unchanged and area_stamp.py
names a pass to narrow from, eslint lints only the files changed since that pass and those using an
export whose type changed (impact.web_lint_scope, `make check-pr`'s own narrowing), and prettier
checks only the changed files, every file where one of its configurations changed. A file unchanged
since the pass passed then, and neither reads another's text but eslint's types, which the narrowing
follows: a cached lint follows none.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import impact  # noqa: E402
from area_stamp import CHANGED, PASSED  # noqa: E402
from gate_audit import decided  # noqa: E402

WEB = Path(__file__).resolve().parent.parent / "web"
ESLINT_DEBUG = "eslint:eslint-helpers"
ESLINT_SKIPPED = re.compile(r"eslint:eslint-helpers Skipping file since it hasn't changed: ")
ESLINT_LINTED = re.compile(r'eslint:eslint-helpers File ".*" linted in ')
ESLINT_LINE = re.compile(r"(?:^\S+ |^\s*)eslint:eslint-helpers ")
PRETTIER_CACHE = WEB / "node_modules" / ".cache" / "prettier" / ".prettier-cache"
ESLINT_CACHE = WEB / "node_modules" / ".cache" / "eslint"
# Below this share of the web's sources held unchanged, a cache is cold (the module's docstring).
COLD_BELOW = 0.5
# The files whose change alters how prettier reads every other: changed, a cold check reads them all.
PRETTIER_WIDE = re.compile(r"(^|/)(\.editorconfig|\.prettierrc[^/]*|\.prettierignore|package(-lock)?\.json)$")
STEPS = {"eslint": "web-lint", "prettier": "web-format-check"}


def run_eslint(command: list[str], cwd: Path | None = None) -> int:
    """Runs eslint with its debug channel on, passing on all but its lines, and says what it skipped."""
    env = {**os.environ, "DEBUG": ESLINT_DEBUG}
    with subprocess.Popen(command, env=env, stderr=subprocess.PIPE, text=True, errors="replace",
                          cwd=cwd) as running:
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


def cache_held(cache: Path) -> tuple[int, int]:
    """Of the files a file-entry-cache holds, prettier's or eslint's, how many still have the content
    it recorded; and how many it holds. (0, 0) when it has none or cannot be read."""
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


def run_prettier(command: list[str], cache: Path = PRETTIER_CACHE, cwd: Path | None = None) -> int:
    """Runs prettier after reading what its cache holds, and says what it could skip."""
    fresh, held = cache_held(cache)
    status = subprocess.run(command, check=False, cwd=cwd).returncode
    decided(STEPS["prettier"], f"prettier's cache held {held} files, {fresh} of them unchanged: "
                               f"it skipped at most {fresh}")
    return status


def eslint_fresh(caches: Path = ESLINT_CACHE) -> int:
    """How many files eslint's cache holds unchanged: of its caches, one for each directory it was run
    from, the fullest."""
    return max((cache_held(cache)[0] for cache in caches.glob(".cache_*")), default=0)


Scope = Callable[[list[str], str], tuple[list[str], str]]


def eslint_scope(changed: list[str], passed: str) -> tuple[list[str], str]:
    """The web files, relative to web/, whose lint a change since passed can alter, ["."] for every
    one: `make check-pr`'s own narrowing."""
    return impact.web_lint_scope(changed, passed)


def prettier_scope(changed: list[str], _passed: str) -> tuple[list[str], str]:
    """The changed web files that are there, relative to web/, ["."] where a configuration changed:
    prettier reads each file alone."""
    for path in changed:
        if PRETTIER_WIDE.search(path):
            return ["."], f"{path} changes how every file is read"
    files = [path.removeprefix("web/") for path in changed if path.startswith("web/") and (WEB.parent / path).is_file()]
    return files, f"{len(files)} changed web file(s)"


def cold_scope(step: str, fresh: int, sources: int, scope_of: Scope) -> list[str] | None:
    """On a cold cache (fresh of sources held unchanged) with a pass to narrow from, what to read,
    relative to web/, and it says so; None to run the step as it is."""
    changed, passed = os.environ.get(CHANGED), os.environ.get(PASSED)
    if changed is None or not passed or fresh >= COLD_BELOW * sources:
        return None
    scope, why = scope_of(changed.splitlines(), passed)
    if scope == ["."]:
        decided(step, f"its cache is cold ({fresh} of {sources} files held), but it reads every file: {why}")
        return None
    decided(step, f"its cache is cold ({fresh} of {sources} files held): only what changed since its last pass, "
                  f"{why}")
    return scope


def narrowed_to(script: str, files: list[str]) -> list[str] | None:
    """web/package.json's script, run on files in place of the whole tree it names by its last
    word, "."; None where it names no such tree."""
    words = json.loads((WEB / "package.json").read_text(encoding="utf-8"))["scripts"][script].split()
    if words[-1:] != ["."]:
        return None
    unnamed = "--no-warn-ignored" if words[0] == "eslint" else "--ignore-unknown"
    return ["npx", "--no-install", *words[:-1], unnamed, *files]


def main(argv: list[str]) -> int:
    if len(argv) < 3 or argv[0] not in STEPS or argv[1] != "--":
        print("usage: web_cache_read.py eslint|prettier -- COMMAND...", file=sys.stderr)
        return 2
    tool, command = argv[0], argv[2:]
    step = STEPS[tool]
    scope = None
    if os.environ.get(CHANGED) is not None:
        fresh = eslint_fresh() if tool == "eslint" else cache_held(PRETTIER_CACHE)[0]
        scope = cold_scope(step, fresh, len(impact.web_sources()),
                           eslint_scope if tool == "eslint" else prettier_scope)
    if scope == []:
        return 0
    narrowed = narrowed_to("lint" if tool == "eslint" else "format:check", scope) if scope else None
    if narrowed is not None:
        command = narrowed
    cwd = WEB if narrowed is not None else None
    return run_eslint(command, cwd) if tool == "eslint" else run_prettier(command, cwd=cwd)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
