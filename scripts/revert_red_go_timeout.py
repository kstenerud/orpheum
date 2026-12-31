# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: A probe's Go test run gets a -timeout drawn from how long its packages took unreverted, so a
# ABOUTME: revert that hangs a test is red in a minute or two, not at go test's own ten.
"""How long a probe's `go test` may run, from the packages' own times with nothing reverted.

A revert that makes a test hang ran to go test's default timeout, ten minutes, before its package
failed: two probes of check-pr's on 2026-12-31 spent 602 s each in "go test, its dependents", where
the same packages pass in seconds (gate-audit.md, the owner agreeing, 2026-12-31). A hang is a red as
before, go test's own timeout failing the package, only sooner.

The bound is TIMES_UNREVERTED times the slowest package the run names, as it last ran with Go's cache
not holding it in a passing run of its suite (go_test_timings.py's records), and never under
FLOOR_SECONDS: a probe shares the machine's CPUs with others, and its packages may run far slower than
a whole suite's run. A run naming a package no record times, or a pattern none matches, keeps go
test's default, since no time says what is slow for it; so does a run that sets its own timeout.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

from revert_red_commands import GO_TEST, is_go_test

# go_test_timings.TIMINGS_ROOT, named here: importing that module brings check_stamp into the reach
# of every revert-red test, which a narrow probe of check_stamp must not take (test_revert_red_gate).
TIMINGS_ROOT = Path(__file__).resolve().parent.parent / ".dev" / "test-timings"
TIMES_UNREVERTED = 10
FLOOR_SECONDS = 60
MODULE = "github.com/kstenerud/orpheum"
TIMEOUT_FLAG = "-timeout"
# The suites whose runs time a probe's packages: an integration build's own, else the unit runs'.
UNIT_SUITES = ("go", "go-spot")
INTEGRATION_SUITES = ("go-integration",)


def package_seconds(suites: tuple[str, ...], root: Path = TIMINGS_ROOT) -> dict[str, float]:
    """Each package's seconds in its newest passing run, among suites' records, that Go's cache did not
    hold; a record that cannot be read is passed over."""
    newest: dict[str, tuple[str, float]] = {}
    for suite in suites:
        for path in (root / suite).glob("*.json"):
            try:
                record = json.loads(path.read_text())
            except (OSError, ValueError):
                continue
            if not isinstance(record, dict) or record.get("status") != "passed":
                continue
            started = str(record.get("startedAt", ""))
            for each in record.get("files", []):
                if not isinstance(each, dict) or each.get("cached") or not isinstance(each.get("ms"), (int, float)):
                    continue
                package = str(each.get("file", ""))
                if package not in newest or newest[package][0] < started:
                    newest[package] = (started, each["ms"] / 1000)
    return {package: seconds for package, (_, seconds) in newest.items()}


def _named(pattern: str, seconds: dict[str, float]) -> list[float] | None:
    """The times of the packages a go test pattern ("./internal/x", "./internal/x/...", ".") names; None
    when it names one no record times, or none at all."""
    path = pattern.removeprefix(".").lstrip("/").rstrip("/")
    if path == "..." or path.endswith("/..."):
        prefix = f"{MODULE}/{path[:-4]}".rstrip("/")
        found = [time for package, time in seconds.items() if package == prefix or package.startswith(prefix + "/")]
        return found or None
    package = f"{MODULE}/{path}".rstrip("/")
    return [seconds[package]] if package in seconds else None


def bound_seconds(command: list[str], seconds: dict[str, float]) -> int | None:
    """The -timeout the run may take, in seconds; None where it keeps go test's default."""
    if not is_go_test(command) or TIMEOUT_FLAG in command:
        return None
    patterns = [part for part in command[len(GO_TEST):] if part == "." or part.startswith("./")]
    if not patterns:
        return None
    times: list[float] = []
    for pattern in patterns:
        named = _named(pattern, seconds)
        if named is None:
            return None
        times.extend(named)
    return max(FLOOR_SECONDS, math.ceil(TIMES_UNREVERTED * max(times)))


def bounded(command: list[str], root: Path = TIMINGS_ROOT) -> list[str]:
    """The command with its -timeout, as bound_seconds draws it; any other command unchanged."""
    if not is_go_test(command):
        return command
    tags = command[command.index("-tags") + 1] if "-tags" in command[:-1] else ""
    suites = INTEGRATION_SUITES if "integration" in tags.split(",") else UNIT_SUITES
    limit = bound_seconds(command, package_seconds(suites, root))
    if limit is None:
        return command
    return [*GO_TEST, TIMEOUT_FLAG, f"{limit}s", *command[len(GO_TEST):]]
