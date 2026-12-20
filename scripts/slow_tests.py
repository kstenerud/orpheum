#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The slow-test journal: each gate run that ran a test file or Go package taking SLOW_SECONDS or
# ABOUTME: more appends a line saying which, how long, and why the gate ran it, outside the tree.
"""Which slow tests make spot and make check ran, and why (the owner, 2026-12-20: "I only really care
about the tests that take a long time to run. If those run in make spot or make check, and take a long
time, then they should be recorded as well"), to audit whether each run of one was justified.

A line a run that ran one, appended to the git common directory's `gate-logs/slow-tests.jsonl`, as
gate_runs.py keeps runs.jsonl:

    {"at", "gate", "suite", "worktree", "tree", "why": {...}, "slow": [{"file", "project", "seconds",
     "reachedBy"?: [changed...]}]}

`why` is the run's own: for the web suites (web_tests.Why) whether it ran the whole suite, the tests the
changes reach, or `vitest related`, the reason, the passed tree it was measured from and the paths
changed since; a reached test's line names the changes that reach it. For Go, whose test cache picks
what runs, a package that ran (not cached) names the files changed since the suite's last pass among
the packages it builds from and its own directory, where a test's data lies.

    python3 scripts/slow_tests.py [--last N]    the journal's newest lines, readably
"""

from __future__ import annotations

import argparse
import datetime
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gate_runs  # noqa: E402
import last_run  # noqa: E402

# A test file or package this long or longer is journalled (the slow ones measured 2026-12-20: Go's
# identify 53 s, cmd/orpheum 38 s, store 29 s; vitest's app.test.tsx 25 s; the browser walks 15-22 s).
SLOW_SECONDS = 10.0
JOURNAL = "slow-tests.jsonl"
TIMINGS = Path(__file__).resolve().parent.parent / ".dev" / "test-timings"
# The changed paths a line names; the rest are counted.
CHANGED_KEPT = 20
# Which gate runs each suite.
GATE_OF = {"vitest": "make check", "vitest-browser": "make check", "go": "make check", "go-dev": "make check",
           "go-spot": "make spot", "go-integration": "make check-pr"}


def journal_path() -> Path:
    return last_run.record_path("gate-logs", JOURNAL)


def now() -> str:
    return datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds")


def slow_of(record: dict, seconds: float = SLOW_SECONDS) -> list[dict]:
    """A timings record's files that took seconds or more, the longest first, cached Go packages left
    out. Playwright's records keep tests alone: a spec's time in a browser is its tests' sum."""
    files = record.get("files")
    if files is None:
        summed: dict[tuple[str, str], float] = {}
        for test in record.get("tests", []):
            key = (test["file"], test.get("project", ""))
            summed[key] = summed.get(key, 0) + test.get("ms", 0)
        files = [{"file": file, "project": project, "ms": ms} for (file, project), ms in summed.items()]
    slow = [{"file": f["file"], "project": f.get("project", ""), "seconds": round(f["ms"] / 1000, 1)}
            for f in files if f.get("ms", 0) >= seconds * 1000 and not f.get("cached")]
    return sorted(slow, key=lambda f: -f["seconds"])


def passes_since(suite: str, started: str, root: Path = TIMINGS) -> list[dict]:
    """The suite's kept timings records of the passes that started at or after started (ISO, UTC)."""
    found = []
    for path in sorted((root / suite).glob("*.json")):
        try:
            record = json.loads(path.read_text())
        except (OSError, ValueError):
            continue
        if _instant(record.get("startedAt", "")) >= _instant(started):
            found.append(record)
    return found


def _instant(iso: str) -> float:
    try:
        return datetime.datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0.0


def changed_listed(changed: list[str]) -> dict:
    """The changed paths as a line names them: the first CHANGED_KEPT, and how many more."""
    more = len(changed) - CHANGED_KEPT
    return {"changed": changed[:CHANGED_KEPT], **({"more": more} if more > 0 else {})}


def write(line: dict, path: Path | None = None) -> None:
    """Appends the line when it names a slow test; never fails the gate it describes."""
    if not line.get("slow"):
        return
    try:
        gate_runs.record(line, path or journal_path())
    except (OSError, subprocess.SubprocessError):
        pass


def web(gate: str, suite: str, started: str, why: dict, tree: str, path: Path | None = None,
        root: Path = TIMINGS) -> None:
    """Journals the slow files of a web run that began at started (ISO): why is web_tests.Why's dict,
    its `by` (test → the changes reaching it) put on each slow file's line."""
    by = why.get("by") or {}
    slow = []
    for record in passes_since(suite, started, root):
        for file in slow_of(record):
            reached_by = by.get(file["file"])
            slow.append({**file, **({"reachedBy": reached_by} if reached_by else {})})
    reason = {key: value for key, value in why.items() if key not in ("by", "changed") and value}
    write({"at": now(), "gate": gate, "suite": suite, "worktree": gate_runs.worktree(), "tree": tree,
           "why": {**reason, **changed_listed(why.get("changed") or [])}, "slow": slow}, path)


def go_changes_reaching(packages: list[str], changed: list[str]) -> dict[str, list[str]]:
    """Of changed (paths from the repository's root), those under each package's own directory or a
    directory of the module it builds from, its tests' included (`go list -deps -test`)."""
    if not packages or not changed:
        return {}
    top = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True,
                              check=False).stdout.strip() or ".")
    reaching = {}
    for package in packages:
        done = subprocess.run(["go", "list", "-deps", "-test", "-f", "{{.Dir}}", package], capture_output=True,
                              text=True, check=False)
        dirs = {_relative(Path(line), top) for line in done.stdout.splitlines() if line.strip()} - {None}
        own = subprocess.run(["go", "list", "-f", "{{.Dir}}", package], capture_output=True, text=True,
                             check=False).stdout.strip()
        own_dir = _relative(Path(own), top) if own else None
        hits = [path for path in changed
                if str(Path(path).parent) in dirs or (own_dir is not None and _under(path, own_dir))]
        if hits:
            reaching[package] = hits
    return reaching


def _relative(path: Path, top: Path) -> str | None:
    try:
        return str(path.resolve().relative_to(top.resolve())) or "."
    except ValueError:
        return None  # outside the module: the standard library's, a dependency's


def _under(path: str, directory: str) -> bool:
    return directory == "." or path == directory or path.startswith(directory.rstrip("/") + "/")


def changed_between(since: str, tree: str) -> list[str] | None:
    """The paths that differ between two trees; None when git cannot tell (a tree since pruned)."""
    done = subprocess.run(["git", "diff", "--name-only", "--no-renames", since, tree], capture_output=True,
                          text=True, check=False)
    return done.stdout.splitlines() if done.returncode == 0 else None


def go(record: dict, since: str | None, tree: str, path: Path | None = None) -> None:
    """Journals the slow packages of a Go run's timings record: why, the files changed since the tree
    since (the suite's last pass, or spot's base) among what each builds from."""
    slow = slow_of(record)
    if not slow:
        return
    suite = record["suite"]
    if since:
        resolved = subprocess.run(["git", "rev-parse", "--verify", "--quiet", since], capture_output=True, text=True,
                                  check=False).stdout.strip()
        since = resolved or since
    changed = changed_between(since, tree) if since else None
    if since is None:
        why = {"run": "go-cache", "reason": "no record of the suite's last pass: Go's cache ran every package it "
                                            "did not hold"}
    elif changed is None:
        why = {"run": "go-cache", "reason": f"git no longer holds {since}, the suite's last passed tree", "since": since}
    else:
        why = {"run": "go-cache", "reason": "Go's cache ran the packages a changed file reaches", "since": since,
               **changed_listed(changed)}
        reaching = go_changes_reaching([file["file"] for file in slow], changed)
        for file in slow:
            file["reachedBy"] = reaching.get(file["file"], [])
    write({"at": now(), "gate": GATE_OF.get(suite, suite), "suite": suite, "worktree": gate_runs.worktree(),
           "tree": tree, "why": why, "slow": slow}, path)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--last", type=int, default=20, help="the newest N lines (default 20)")
    arguments = parser.parse_args(argv)
    path = journal_path()
    lines = path.read_text(encoding="utf-8").splitlines()[-arguments.last:] if path.exists() else []
    for text in lines:
        line = json.loads(text)
        why = line["why"]
        print(f"{line['at']} {line['gate']} {line['suite']} ({line['worktree']}): {why.get('run', '')}, "
              f"{why.get('reason', '')}")
        for file in line["slow"]:
            by = f" <- {', '.join(file['reachedBy'])}" if file.get("reachedBy") else ""
            print(f"    {file['seconds']:6.1f} s  {file['file']} [{file['project']}]{by}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
