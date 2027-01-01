#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: make check's end-to-end step: the browser tier's specs a change to the web client reaches, both
# ABOUTME: passes, so a spec a change left stale is found at the turn's end, not first in check-pr.
"""The end-to-end specs a change to the web client reaches, run by make check.

Ten specs a design cycle left stale were first seen in check-pr's browser tier, an hour into it (the
owner, 2026-11-24, agreeing to the test fixes after a design cycle, item 1: "make check runs them for
a change to the web client, chosen by reach, as make spot chooses unit tests").

Only a change under web/ that the browser tier builds or runs calls for a run: the client's sources
and stylesheets, the specs and their helpers, the build's configuration; not a unit test, a document
or M4's acceptance. A change of the server, the gates or the docs is check-pr's tier's to find.

The reach is check-pr's (impact.browser_scope): the tests that loaded a chunk holding a changed
source or drew what a changed stylesheet's rules select, by the last complete browser map, and each
changed spec whole. It is measured from the nearest tree this step passed on (its record, kept as
web_tests.py keeps its own), or, before any pass, from the map's commit; what the map cannot place
runs the whole tier, as check-pr's does, but a file only unit tests and their helpers load, which no
build takes in and no spec loads, runs none (the owner, 2026-12-28). The run is the browser tier's (`make browser-tier`), both
passes, side by side and timed. A narrowed run records no map; a whole one on a clean tree records
it, as check-pr's whole run does: a file the map could not place had every make check run the whole
tier until a check-pr came, four times in two days for one new file (the owner, 2026-12-31, after
the gate audit's make check-browser entry). A whole one on a tree with uncommitted changes records a
map of its own, stamped with that tree and read by make check alone, when it next measures from that
tree: a turn's new file had the whole tier run three times more before its commit (the gate audits of
make check, 2026-12-31; the owner, 2027-01-01: "go with your recommendations"). check-pr reads only
the map stamped with a commit.
"""

from __future__ import annotations

import fnmatch
from dataclasses import asdict
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import browser_map  # noqa: E402
import gate_audit  # noqa: E402
import impact  # noqa: E402
from area_stamp import stamp_path  # noqa: E402
from check_stamp import working_tree_id  # noqa: E402
import slow_tests  # noqa: E402
from web_tests import Why, passed_trees, record_pass  # noqa: E402

STEP = "test-e2e-reached"
# Under web/, what the browser tier neither builds nor runs: tests of other suites, documents, and M4's
# acceptance with its own configuration and server (test-acceptance-home runs them).
NOT_RUN = (*impact.NOT_IN_THE_TIER, "web/e2e/acceptance*")


def read_by_the_tier(path: str) -> bool:
    """Whether path, changed, is one the browser tier builds or runs."""
    return path.startswith("web/") and not any(fnmatch.fnmatch(path, pattern) for pattern in NOT_RUN)


def changes_between(before: str, after: str) -> list[str] | None:
    """The paths the browser tier reads that differ between two trees; None when git no longer has
    before (pruned)."""
    done = subprocess.run(["git", "diff", "--name-only", "--no-renames", before, after, "--", "web"],
                          capture_output=True, text=True, check=False)
    if done.returncode != 0:
        return None
    return [path for path in done.stdout.splitlines() if path and read_by_the_tier(path)]


def nearest_pass(trees: list[str], tree: str) -> tuple[str, list[str]] | None:
    """The passed tree the fewest such paths differ from, the newest of those, and its changes; None
    when no passed tree is usable."""
    nearest = None
    for passed in trees:
        changes = changes_between(passed, tree)
        if changes is not None and (nearest is None or len(changes) < len(nearest[1])):
            nearest = (passed, changes)
    return nearest


def tree_map(map_dir: Path) -> Path:
    """Where a whole run on a tree with uncommitted changes records its map, beside the commit's."""
    return map_dir.with_name(map_dir.name + "-tree")


def scope(tree: str, trees: list[str], scope_of=impact.browser_scope,
          seen: Why | None = None, map_dir: Path | None = None) -> tuple[list[str] | None, str]:
    """The tests to run: [] for none, None for the whole tier, else by name or by spec file; and why.
    Given seen, it keeps the passed tree measured from and the changes since, for the slow-test journal.
    Measured from the tree a map of a tree was recorded on, that map places the changes."""
    nearest = nearest_pass(trees, tree)
    if nearest is None:
        tests, why = scope_of()  # before any pass: every change since the map's commit
        return tests, why
    since, changes = nearest
    if seen is not None:
        seen.since, seen.changed = since, changes
    if not changes:
        return [], f"nothing the browser tier builds or runs changed since it last passed ({since[:12]})"
    of_tree = tree_map(map_dir or browser_map.BROWSER_MAP)
    stamp = of_tree / browser_map.COMPLETE
    if stamp.is_file() and stamp.read_text().strip() == since:
        return scope_of(paths=changes, since=since, map_dir=of_tree)
    return scope_of(paths=changes, since=since)


def _clean_head() -> str | None:
    """HEAD's commit when the working tree holds nothing uncommitted; None otherwise."""
    status = subprocess.run(["git", "status", "--porcelain"], capture_output=True, text=True, check=False)
    head = subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, check=False)
    if status.returncode != 0 or status.stdout.strip() or head.returncode != 0:
        return None
    return head.stdout.strip()


def _take_map(made: Path, map_dir: Path, commit: str) -> None:
    """Stamps the map made with commit and puts it in map_dir's place, emptying the folder and keeping
    it, as the Makefile's test-browser does: in check-pr's tree it is a link to the working tree's."""
    (made / browser_map.COMPLETE).write_text(commit + "\n")
    map_dir.mkdir(parents=True, exist_ok=True)
    for each in map_dir.iterdir():
        if each.is_dir() and not each.is_symlink():
            shutil.rmtree(each)
        else:
            each.unlink()
    for each in made.iterdir():
        each.rename(map_dir / each.name)
    made.rmdir()


def _tree() -> str | None:
    """The working tree's id; None when git cannot give it."""
    try:
        return working_tree_id()
    except subprocess.SubprocessError:
        return None


def run(tests: list[str] | None, map_dir: Path = browser_map.BROWSER_MAP) -> int:
    """The browser tier's two passes over tests (None: every one); its exit status. A whole run that
    passes on a clean tree, at the commit it began at, records the browser map; one on a tree with
    uncommitted changes, still that tree at its end, records the map of that tree (tree_map)."""
    env = dict(os.environ)
    env.pop("ORPHEUM_BROWSER_MAP_DIR", None)  # a narrowed run is no map
    commit = _clean_head() if tests is None else None
    tree = _tree() if tests is None and commit is None else None
    into, stamp = (map_dir, commit) if commit is not None else (tree_map(map_dir), tree)
    made = into.with_name(into.name + ".next")
    if tests is not None:
        env["ORPHEUM_E2E_ONLY"] = json.dumps(tests)
    elif stamp is not None:
        shutil.rmtree(made, ignore_errors=True)
        made.mkdir(parents=True)
        env["ORPHEUM_BROWSER_MAP_DIR"] = str(made)
    for target in ("browsers", "browser-tier"):
        done = subprocess.run(["make", "--no-print-directory", target], env=env, check=False)
        if done.returncode != 0:
            return done.returncode
    if commit is not None and _clean_head() == commit:
        _take_map(made, map_dir, commit)
    elif tree is not None and _tree() == tree:
        _take_map(made, into, tree)
    return 0


def main(scope_of=impact.browser_scope, run_tests=run) -> int:
    tree = working_tree_id()
    stamp = stamp_path(STEP)
    seen = Why()
    tests, why = scope(tree, passed_trees(stamp), scope_of, seen)
    if tests == []:
        gate_audit.decided(STEP, f"{why or 'no end-to-end test reaches what changed'}; none run")
        record_pass(stamp, tree)
        return 0
    if tests is None:
        gate_audit.decided(STEP, f"every end-to-end test, both passes: {why}")
    else:
        gate_audit.decided(STEP, f"{len(tests)} end-to-end test(s) or spec(s), both passes: {why}")
    began = slow_tests.now()
    status = run_tests(tests)
    seen.run, seen.reason = ("whole" if tests is None else "reached"), why
    slow_tests.web("make check", "browser", began, asdict(seen), tree)
    if status == 0:
        record_pass(stamp, tree)
    return status


if __name__ == "__main__":
    sys.exit(main())
