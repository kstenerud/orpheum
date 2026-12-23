#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Keeps the gate's pass records and the browser map in the home as well as the checkout, and
# ABOUTME: puts back any the checkout lost, so a remade sandbox does not run every step cold.
"""Carry the gate's pass records across a sandbox's reset.

    gate_carry.py restore|save

A `yoloai reset` keeps the home but loses every ignored file of the work copies, the gate's records
under `.git/` and `.dev/` among them, so the first make check-turn after one ran every step cold,
about 4 minutes (gate-audit-log.md, 2026-12-23; the owner: "Sandbox resets: Sure go ahead."). Each
record carried names a tree by its content, so a pass it records holds however the checkout was made:

- every area stamp (area_stamp.py, web_tests.py) and make check's and check-turn's passed trees
  (check_stamp.py), in the git common directory;
- the main checkout's browser map (browser_map.py), which names its commit: `yoloai apply` gives
  every commit a new hash (agent-failures A64), so it is kept with its commit's tree, and put back
  naming the commit of HEAD's history that has the same tree; none has, it is not put back.

Spot's passes are not carried: each names the commit it was compared against, which a remade copy
has under another hash. Locks, logs and revert-red's records are not either: they are the run's, not
a pass's.

`restore` copies back only what the checkout lacks, never over a record it has; `save` copies the
checkout's over the home's. scripts/in_dev_image.py runs both around every gate it takes into the
image, which cannot see the home. Neither ever fails the gate: a record it cannot copy is said, and
the step it would have spared runs.
"""

from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import sys
from collections.abc import Mapping
from pathlib import Path

# The records in the git common directory, each a file or a directory of them.
COMMON_RECORDS = ("orpheum-area-stamps", "orpheum-check-passed", "orpheum-check-turn-passed")
# The main checkout's browser map, as browser_map.BROWSER_MAP, and the file naming its commit.
BROWSER_MAP = Path(".dev") / "browser-map"
COMPLETE = "complete"
# Beside a kept map: its commit's tree, which a remade checkout's commit of the same source shares.
MAP_TREE = "carried-tree"
# How far back HEAD's history is searched for the map's tree: check-pr records a map per batch.
HISTORY_SEARCHED = 2000


def store_for(common: Path, env: Mapping[str, str] = os.environ) -> Path:
    """Where the home keeps this repository's records: under the XDG state directory, one a repository
    by its common directory's path, as a sandbox's work copies keep their paths when it is remade."""
    state = Path(env.get("XDG_STATE_HOME") or Path(env.get("HOME", "~")).expanduser() / ".local" / "state")
    key = hashlib.sha256(str(common.resolve()).encode()).hexdigest()[:16]
    return state / "orpheum-gate" / key


def _git(cwd: Path, *args: str) -> str:
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, check=False).stdout.strip()


def _copy(source: Path, target: Path) -> None:
    """source over target, a file or a directory, whole: copied beside it, then moved into place."""
    partial = target.with_name(target.name + ".carrying")
    shutil.rmtree(partial, ignore_errors=True)
    partial.unlink(missing_ok=True)
    target.parent.mkdir(parents=True, exist_ok=True)
    if source.is_dir():
        shutil.copytree(source, partial)
        shutil.rmtree(target, ignore_errors=True)
    else:
        shutil.copy2(source, partial)
    os.replace(partial, target)


def _missing(source: Path, target: Path) -> list[Path]:
    """The files under source that target lacks, by their path below source."""
    if source.is_file():
        return [] if target.exists() else [Path()]
    return sorted(path.relative_to(source) for path in source.rglob("*")
                  if path.is_file() and not (target / path.relative_to(source)).exists())


def save(common: Path, main: Path, store: Path) -> list[str]:
    """Copies the checkout's records over the home's; the names of those copied."""
    saved = []
    for name in COMMON_RECORDS:
        if (common / name).exists():
            _copy(common / name, store / name)
            saved.append(name)
    complete = main / BROWSER_MAP / COMPLETE
    if complete.is_file():
        commit = complete.read_text().strip()
        kept = store / "browser-map"
        if not ((kept / COMPLETE).is_file() and (kept / COMPLETE).read_text().strip() == commit):
            tree = _git(main, "rev-parse", "--verify", "--quiet", f"{commit}^{{tree}}")
            if tree:
                _copy(main / BROWSER_MAP, kept)
                (kept / MAP_TREE).write_text(tree + "\n")
                saved.append("browser-map")
    return saved


def _commit_with_tree(main: Path, tree: str) -> str | None:
    """The newest commit of HEAD's history whose tree is tree, within HISTORY_SEARCHED."""
    log = _git(main, "log", f"-n{HISTORY_SEARCHED}", "--format=%H %T", "HEAD")
    for line in log.splitlines():
        commit, _, its_tree = line.partition(" ")
        if its_tree == tree:
            return commit
    return None


def restore(common: Path, main: Path, store: Path) -> list[str]:
    """Copies back what the checkout lacks, never over a record it has; the names of those restored."""
    restored = []
    for name in COMMON_RECORDS:
        kept = store / name
        if not kept.exists():
            continue
        lacking = _missing(kept, common / name)
        for path in lacking:
            _copy(kept / path, common / name / path)
        if lacking:
            restored.append(name)
    kept_map, target = store / "browser-map", main / BROWSER_MAP
    if (kept_map / COMPLETE).is_file() and (kept_map / MAP_TREE).is_file() and not (target / COMPLETE).exists():
        commit = _commit_with_tree(main, (kept_map / MAP_TREE).read_text().strip())
        if commit is not None:
            _copy(kept_map, target)
            (target / MAP_TREE).unlink()
            (target / COMPLETE).write_text(commit + "\n")
            restored.append("browser-map")
    return restored


def carry(action: str, directory: Path) -> None:
    """Runs action for directory's repository, saying what it put back; never raises."""
    try:
        common = Path(_git(directory, "rev-parse", "--path-format=absolute", "--git-common-dir"))
        if not common.is_dir():
            return
        main, store = common.parent, store_for(common)
        if action == "restore":
            restored = restore(common, main, store)
            if restored:
                print(f"gate_carry: put back the gate's {', '.join(restored)} from {store}", file=sys.stderr)
        else:
            save(common, main, store)
    except OSError as error:
        print(f"gate_carry: could not {action} the gate's records ({error}); the steps they spare run",
              file=sys.stderr)


def main(argv: list[str]) -> int:
    if len(argv) != 1 or argv[0] not in ("restore", "save"):
        print("usage: gate_carry.py restore|save", file=sys.stderr)
        return 2
    carry(argv[0], Path.cwd())
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
