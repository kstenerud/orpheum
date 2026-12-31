#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Reads `go test -json` on stdin, prints the text go test would have, and keeps the run's
# ABOUTME: timings, each test's and each package's, as every suite keeps its own (web/e2e/test-timings.ts).
"""Keeps a Go test run's timings, always: tests grow heavier over time, and a run found slow is
explained from what it already wrote (the owner, 2026-10-20).

    go test -json ./... | python3 scripts/go_test_timings.py SUITE [--since REV]
    python3 scripts/go_test_timings.py SUITE [--since REV] -- go test -json ...

`-json` runs the tests verbosely, so the text printed is what go test prints without it: a test's
output only when it fails, without its === RUN, PAUSE and CONT lines, held until it ends; a
package's own lines but its bare PASS; a test still running when its package fails (a panic, a
timeout) printed then; and a line that is not an event (go vet's, a build's) as it is. The exit
status is go test's, through the shell's pipefail: a record it cannot write is said, never failed. The record goes to `.dev/test-timings/SUITE/`, the newest
KEPT_PASSES kept, in the shape scripts/test_timings.py reads; a failed test's record keeps its text.

Given the command after `--`, it runs it and exits with its status, but for a run whose only failures
are flakes the register lists: each is run once more, alone, and the run passes when each passes
(flake_retry.py, D907). A package that failed outside its tests (a panic, a timeout, a build) is
retried never.

A package taking slow_tests.SLOW_SECONDS or more that Go's cache did not hold goes in the slow-test
journal (slow_tests.py), with the files changed since REV, or else since the tree the suite last passed
on, among what it builds from.
"""

from __future__ import annotations

import datetime
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import IO

sys.path.insert(0, str(Path(__file__).resolve().parent))
import flake_retry  # noqa: E402
import last_run  # noqa: E402
import slow_tests  # noqa: E402
from check_stamp import working_tree_id  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TIMINGS_ROOT = ROOT / ".dev" / "test-timings"
KEPT_PASSES = 20  # as web/e2e/test-timings.ts's keptPasses


# A test's lines the non-verbose text leaves out.
VERBOSE_ONLY = ("=== RUN", "=== PAUSE", "=== CONT", "=== NAME")
# The line that ends a test's block, which the non-verbose text puts first.
RESULT_LINE = ("--- FAIL", "--- PASS", "--- SKIP")


class Held:
    """The text of the tests still running, printed for a failed one as go test prints it: its result
    line, its own lines, then each failed subtest's block, indented under it."""

    def __init__(self, echo: IO[str]) -> None:
        self.echo = echo
        self.lines: dict[tuple[str, str], list[str]] = {}
        self.failed_children: dict[tuple[str, str], list[str]] = {}

    def add(self, package: str, test: str, output: str) -> None:
        if not output.lstrip().startswith(VERBOSE_ONLY):
            self.lines.setdefault((package, test), []).append(output)

    def end(self, package: str, test: str, has_failed: bool) -> list[str]:
        """Prints a failed test's block, unless its parent's holds it, and returns its own lines."""
        key = (package, test)
        lines, children = self.lines.pop(key, []), self.failed_children.pop(key, [])
        if not has_failed:
            return []
        result = [line for line in lines if line.lstrip().startswith(RESULT_LINE)]
        block = result + [line for line in lines if line not in result] + children
        parent = test.rpartition("/")[0]
        if parent and (package, parent) in self.lines:
            self.failed_children.setdefault((package, parent), []).extend("    " + line for line in block)
        else:
            self.echo.write("".join(block))
        return lines

    def end_package(self, package: str, has_failed: bool) -> None:
        """A package's end: a test of it still running when it failed, a panic's or a timeout's, is printed."""
        for key in [key for key in self.lines if key[0] == package]:
            self.end(package, key[1], has_failed)


def record_of(lines: IO[str], echo: IO[str], suite: str, started: datetime.datetime) -> dict:
    """Prints the run's non-verbose text to echo and returns the run's record."""
    tests: list[dict] = []
    files: list[dict] = []
    held = Held(echo)
    failed = False
    cached: set[str] = set()  # the packages whose result Go's test cache held: "ok  <package>  (cached)"
    failures: dict[tuple[str, str], list[str]] = {}  # each failed test's own lines
    failed_packages: set[str] = set()
    unattributed = 0  # the failures no test holds: a build's, a panic's, a timeout's
    for line in lines:
        try:
            event = json.loads(line)
        except ValueError:
            echo.write(line)
            continue
        if not isinstance(event, dict):
            echo.write(line)
            continue
        package, test, action = event.get("Package", ""), event.get("Test", ""), event.get("Action")
        output = event.get("Output")
        if output is not None and OUTSIDE_A_TEST.search(output):
            unattributed += 1
        if output is not None and test:
            held.add(package, test, output)
        elif output is not None and output.strip() != "PASS":
            if output.startswith("ok ") and output.rstrip().endswith("(cached)"):
                cached.add(package)
            if output.startswith(f"FAIL\t{package}"):
                held.end_package(package, True)  # a panic's or timeout's test goes before its package's FAIL
            echo.write(output)
        if action not in ("pass", "fail", "skip"):
            continue
        failed = failed or action == "fail"
        if test:
            lines_of = held.end(package, test, action == "fail")
            if action == "fail":
                failures[(package, test)] = [line.rstrip("\n") for line in lines_of]
        else:
            held.end_package(package, action == "fail")
            if action == "fail":
                failed_packages.add(package)
        if "Elapsed" not in event:
            continue
        elapsed = round(float(event["Elapsed"]) * 1000)
        if test:
            tests.append({"test": test, "project": suite, "file": package, "line": 0,
                          "status": action, "ms": elapsed, "worker": 0, "steps": [],
                          **({"failure": failures[(package, test)]} if (package, test) in failures else {})})
        else:
            files.append({"file": package, "project": suite, "ms": elapsed,
                          **({"cached": True} if package in cached else {})})
    ended = datetime.datetime.now(datetime.timezone.utc)
    unattributed += len(failed_packages - {package for package, _ in failures})
    return {"suite": suite, "pass": "run", "startedAt": started.isoformat().replace("+00:00", "Z"),
            "status": "failed" if failed else "passed", "ms": round((ended - started).total_seconds() * 1000),
            "tests": tests, "files": files, **({"unattributed": unattributed} if unattributed else {})}


# A package's line saying it failed outside what a test's own failure says.
OUTSIDE_A_TEST = re.compile(r"^panic: |test timed out after|\[build failed\]|\[setup failed\]|^FAIL\t\S+ \[")


def failed_leaves(record: dict) -> list[flake_retry.Failed]:
    """The failed tests with no failed subtest: a parent fails with its subtest, whose run is its own."""
    failed = [each for each in record["tests"] if each["status"] == "fail"]
    names = {(each["file"], each["test"]) for each in failed}
    return [flake_retry.Failed("go", each["file"], each["test"], "", 0, "\n".join(each.get("failure", [])))
            for each in failed
            if not any(package == each["file"] and name.startswith(each["test"] + "/") for package, name in names)]


def run_pattern(test: str) -> str:
    """The -run pattern matching test alone, a level of it to each of Go's slash-separated parts."""
    return "/".join(f"^{flake_retry.literal_pattern(part)}$" for part in test.split("/"))


def rerun_command(command: list[str], test: flake_retry.Failed) -> list[str]:
    """command narrowed to test: its packages, -run and -count dropped, test's own added."""
    kept: list[str] = []
    skip = False
    for argument in command:
        if skip:
            skip = False
        elif argument in ("-run", "-count"):
            skip = True
        elif argument.startswith(("-run=", "-count=", "./")):
            continue
        else:
            kept.append(argument)
    return [*kept, "-count=1", "-run", run_pattern(test.name), test.file]


def run(command: list[str], echo: IO[str], suite: str, started: datetime.datetime) -> tuple[int, dict]:
    """Runs command, a `go test -json`, through record_of; its status and its record."""
    with subprocess.Popen(command, stdout=subprocess.PIPE, text=True) as process:
        assert process.stdout is not None
        record = record_of(process.stdout, echo, suite, started)
    return process.returncode, record


def run_retrying(command: list[str], suite: str, started: datetime.datetime) -> tuple[int, dict]:
    """run, its known flakes retried (flake_retry.retried): status 0 when each passes on its retry."""
    code, record = run(command, sys.stdout, suite, started)
    if code == 0:
        return code, record
    failed = failed_leaves(record)
    clean = not record.get("unattributed") and not any(
        OUTSIDE_A_TEST.search(line) for each in failed for line in each.failure.splitlines())

    def rerun(test: flake_retry.Failed) -> bool:
        again_code, again = run(rerun_command(command, test), sys.stdout, suite,
                                datetime.datetime.now(datetime.timezone.utc))
        return again_code == 0 and flake_retry.passed_in([again], test)

    if not flake_retry.retried(suite, failed, clean, rerun):
        return code, record
    return 0, {**record, "status": "passed", "retried": [each.name for each in failed]}


def write(record: dict, root: Path = TIMINGS_ROOT) -> None:
    """Writes the record into its suite's directory and keeps only the newest KEPT_PASSES."""
    directory = root / record["suite"]
    directory.mkdir(parents=True, exist_ok=True)
    stamp = record["startedAt"].replace(":", "-")
    (directory / f"{stamp}-{record['pass']}.json").write_text(json.dumps(record))
    kept = sorted(directory.glob("*.json"))
    for old in kept[:max(0, len(kept) - KEPT_PASSES)]:
        old.unlink()


def passed_stamp(suite: str) -> Path:
    """Where the tree the suite last passed on is kept, for the slow-test journal's why."""
    return last_run.record_path("gate-logs", f"go-passed-{suite}")


def journal(record: dict, since: str | None, stamp: Path) -> None:
    """Journals the run's slow packages (slow_tests.py), measured from since, or else from the tree the
    suite last passed on, and keeps this tree as that when the run passed and gave no since."""
    tree = working_tree_id()
    if since is None:
        kept = stamp.read_text().strip() if stamp.exists() else ""
        slow_tests.go(record, kept or None, tree)
        if record["status"] == "passed":
            stamp.parent.mkdir(parents=True, exist_ok=True)
            stamp.write_text(tree + "\n")
    else:
        slow_tests.go(record, since, tree)


def main(argv: list[str]) -> int:
    command = argv[argv.index("--") + 1:] if "--" in argv else None
    argv = argv[:argv.index("--")] if "--" in argv else argv
    if len(argv) not in (1, 3) or (len(argv) == 3 and argv[1] != "--since") or command == []:
        print("usage: go test -json ... | go_test_timings.py SUITE [--since REV]\n"
              "       go_test_timings.py SUITE [--since REV] -- go test -json ...", file=sys.stderr)
        return 2
    started = datetime.datetime.now(datetime.timezone.utc)
    code = 0
    if command is None:
        record = record_of(sys.stdin, sys.stdout, argv[0], started)
    else:
        code, record = run_retrying(command, argv[0], started)
    try:
        write(record)
    except OSError as failed:
        print(f"go_test_timings: could not keep this run's timings: {failed}", file=sys.stderr)
    try:
        journal(record, argv[2] if len(argv) == 3 else None, passed_stamp(argv[0]))
    except (OSError, subprocess.SubprocessError) as failed:
        print(f"go_test_timings: could not journal this run's slow packages: {failed}", file=sys.stderr)
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
