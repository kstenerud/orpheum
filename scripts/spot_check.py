#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: `make spot`: the tests of what the working tree changed, and a type check of what imports
# ABOUTME: it, in about 30 seconds, for checking a small change while working (D279, principles §23).
"""The spot check: run only what a change can affect, within 30 seconds (D279).

A small change is checked in seconds; `make check` waits for the commit and `make check-pr` for an
accumulated batch (testing.md §10). This finds what changed since `--base` (by default HEAD, with
the working tree's uncommitted and untracked files), and runs, at once:

* **Go:** `go test` of each package a changed Go file is in, and `go vet` of every package that
  imports one of them directly (its tests included), which type-checks them: their tests, and what
  imports those in turn, are `make check`'s. Their tests made a spot run of 35 to 53 packages for a
  change to one, past its 30 s (the owner, 2026-11-24: "a-d: yes. e, f, h: yes"). And
  golangci-lint of each changed package alone, with make check's integration build tag: a long line
  or an unchecked error was found only by the turn's-end gate, four whole runs in one session (the
  owner, 2026-10-31: "lint the one package first" was a habit, not a check).
* **Web:** the unit tests make check would run for the change, chosen as it chooses them
  (web_tests.command_for): the changed tests, those using a changed declaration at any distance by
  name or loading a module whose loading changed (web_test_reach.cjs), those reading the sources by
  path, and `vitest related` when the reach cannot tell. When the change calls for the whole suite
  (a deleted file, one every test reads), the spot check names it as make check's. And the type
  check, `tsc -b`, which is incremental (about 3 s), under make check's own record (area_stamp.py),
  so a pass here spares make check's; and eslint of the changed files, about 6 s. Depth 1 ran only
  the tests using a changed name themselves: a gallery test reading a changed component's markup
  through the page that draws it ran first in check-pr, and a needless `!` failed check-pr's lint,
  each a round of it (the owner, 2026-11-24, agreeing to the test-time stock-take's item 2: "lint
  issues are the most likely outcome of any code change an LLM makes"). The cost is the reach's:
  about 25 s for a component the pages draw, a minute for a file the player's every test loads.
  A stylesheet only a browser renders: the browser-mode tests are make check's.
* **Python:** the gates' test modules that import a changed script or hook, directly or not, or
  name it (revert_red_dependents.py), and every module when ./dev, the Makefile or a git hook
  changed, which no import follows: every module for any script took 20 s, the spot check's floor (the
  owner, 2026-11-20: test duration "sets the minimum duration of a dev cycle").
* **Go tests that read other files:** a package whose tests climb out of it to read a file by path
  (`filepath.Join("..", "..", "web", ...)`), when a changed path is under the one they name. A web
  file's change ran no Go test, and a test reading the SDK's limits from its source failed only at
  the turn's end (the owner, 2026-11-21: "yes that sounds good"). Go's test cache keys a result on
  the files the test opened, so a package that read none of the changed files is served from it.
* **Documentation:** the docs gate (`scripts/check_docs.py`), when Markdown changed.
* **The owner's domains:** the test that only suggested.go names them, when a shipped source changed
  and its package is not already run whole.
* **The planner's statistics:** `TestReferenceScale`, of the integration tier, when a migration or the
  committed statistics changed, the only changes that make it fail: D769's stale statistics were met
  only at check-pr (the gate audit of make check-pr, 2026-12-21; the owner agreed).

What it cannot run in the time (the dev build's Go lint, generated code, the integration and browser
tiers) it names, so a green is never read as `make check`'s.

A run that already passed on this tree is not run again, and when every run chosen has, the spot
check says so and ends: 27 runs a day, a commit's spot after the one run while working, ran their
tests again (the gate audit of make spot, 2026-12-22; the owner's "agreed" the same day). Each run's
pass is keyed by the tree and its own command, so the same tree against a new HEAD runs only what it
now chooses that no pass on it ran (the gate audit of make spot, 2026-12-27; the owner: "yes").

A run that failed on this tree, nothing changed since, is not run again either: its failure is printed
and the spot check fails at once, for 8 runs of 302 s on 2026-12-28 ran an unchanged failed tree again
for the same red (the gate audit of make spot, 2026-12-28; the owner: "agreed on the gate change").
A flake is run again with `make spot AGAIN=1`, once it is recorded in docs/contributors/flakes.md.
"""

from __future__ import annotations

import argparse
import fnmatch
import hashlib
import json
import os
import re
import shlex
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import asdict, dataclass, field
from pathlib import Path
from collections.abc import Callable

import gate_audit
import gate_runs
import slow_tests
from check_stamp import working_tree_id
from revert_red_dependents import python_tests_reaching_any
from web_tests import TIMINGS_SUITE, UNIT, Why, command_for, reached_tests

BUDGET_S = gate_runs.BUDGET_S["spot"]
# How many of its runs go at once, by default: two, so a spot check beside staging or another
# agent's gate does not take the machine (the owner's staging at a load of 46, 2026-10-11).
DEFAULT_JOBS = 2
HERMETIC = {"TZ": "UTC", "LC_ALL": "C.UTF-8", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1"}

WEB_SOURCE = re.compile(r"^web/(packages|apps)/[^/]+/(src|e2e)/.*\.tsx?$")
WEB_STYLE = re.compile(r"^web/(packages|apps)/[^/]+/src/.*\.css$")
# What the web's type check and lint read: its TypeScript and JavaScript, and the TypeScript configuration.
WEB_TYPED = re.compile(r"^web/(?!.*node_modules/).*(\.(ts|tsx|mts|cts|js|mjs|cjs)|/tsconfig[^/]*\.json)$")
WEB_LINTED = re.compile(r"\.(ts|tsx|mts|cts|js|mjs|cjs)$")
WEB_TYPECHECK = [sys.executable, "scripts/area_stamp.py", "web-typecheck", "web", "--",
                 "npm", "--prefix", "web", "run", "--silent", "typecheck"]
# make check's web-lint, on the files given: its cache, shared with make check's, keyed by content.
WEB_LINT = ["npx", "--no-install", "eslint", "--max-warnings", "0", "--no-warn-ignored", "--cache",
            "--cache-strategy", "content", "--cache-location", "node_modules/.cache/eslint/"]
PYTHON_GATES = re.compile(r"^(scripts/.*\.py|\.claude/hooks/.*\.py|dev|Makefile|mk/.*\.mk|\.githooks/.*)$")
GENERATED_FROM = re.compile(r"^(internal/store/(cache/)?queries/.*\.sql|internal/core/api/.*\.go)$")


# The media-name gate and its registry: a change to either is checked against every file.
MEDIA_NAMES_GATE = {"scripts/check_media_names.py", "scripts/media_names.allow"}

# The test that only suggested.go of the shipped sources names the owner's domains: it reads every
# file, so a change to any shipped source runs it, about a second. It was met only at the turn's end
# twice in a day, a comment quoting the owner (the owner, 2026-11-20: "make it run the domain test").
# SHIPPED_SOURCE is the test's own isShippedSource, by extension, a test file excepted.
DOMAIN_TEST = "TestSuggested_IsTheOnlyShippedSourceThatNamesTheOwnersDomains"
DOMAIN_TEST_PACKAGE = "internal/core/discovery"
SHIPPED_SOURCE = re.compile(r"\.(go|ts|tsx|mts|js|mjs|sh|html|yaml|toml)$")
UNSHIPPED_TEST = re.compile(r"(_test\.go|\.test\.|\.spec\.)")
GO_TEST_ONE = ["go", "test", "-run"]

# The test that the planner's committed statistics still fit the migrated schema: about 30 s, so only
# when a migration or the statistics changed (the gate audit of make check-pr, 2026-12-21).
REFERENCE_SCALE_READS = re.compile(r"^internal/store/(migrations|statistics)/")
REFERENCE_SCALE = ["go", "test", "-tags", "integration", "-run", "^TestReferenceScale$", "./internal/store"]

# A Go test naming a path out of its package: filepath.Join, its leading string literals, the first "..".
CLIMBING_JOIN = re.compile(r'filepath\.Join\(\s*((?:"[^"\n]*"\s*,\s*)*"[^"\n]*")')
STRING_LITERAL = re.compile(r'"([^"\n]*)"')
# Or a literal that climbs by itself: "../../deploy/omv/compose.yaml".
CLIMBING_LITERAL = re.compile(r'"(\.\./[^"\n]*)"')


@dataclass
class Plan:
    """What the spot check runs, and what it names as left to `make check`."""

    # The Go packages whose tests run: the changed ones and those whose tests read a changed file.
    go_packages: list[str] = field(default_factory=list)
    # The packages importing a changed one, type-checked alone (go vet): their tests are make check's.
    go_checked: list[str] = field(default_factory=list)
    lint_packages: list[str] = field(default_factory=list)
    web_files: list[str] = field(default_factory=list)
    # Every changed path under web/, which make check's choice of web tests reads (web_tests.command_for).
    web_changes: list[str] = field(default_factory=list)
    # The changed files the web's type check and lint read.
    web_typed: list[str] = field(default_factory=list)
    python: bool = False
    # The gate test modules to run, when python: None for every one.
    python_tests: list[str] | None = None
    docs: bool = False
    # The changed files the media-name gate reads, and whether it reads every file instead: when the
    # gate or its registry changed.
    named: list[str] = field(default_factory=list)
    named_all: bool = False
    # Whether a shipped source changed, so the domain test runs (DOMAIN_TEST).
    shipped: bool = False
    # Whether a migration or the planner's statistics changed, so TestReferenceScale runs.
    reference_scale: bool = False
    not_run: list[str] = field(default_factory=list)


def changed_paths(base: str) -> list[str]:
    """The paths changed since base, the working tree's uncommitted and untracked ones included."""
    def git(*args: str) -> list[str]:
        out = subprocess.run(["git", *args], capture_output=True, text=True, check=False).stdout
        return [line for line in out.splitlines() if line]
    paths = git("diff", "--name-only", base) + git("ls-files", "--others", "--exclude-standard")
    return sorted(set(paths))


def without_removed_packages(paths: list[str], is_dir=os.path.isdir) -> list[str]:
    """`paths` but a Go file whose directory is gone: a package the change removed, which has nothing
    left to test or lint (its importers changed too, and are in `paths` themselves)."""
    return [path for path in paths if not path.endswith(".go") or is_dir(str(Path(path).parent))]


def plan(paths: list[str], module: str, importers: dict[str, set[str]],
         python_reach: Callable[[list[str]], list[str] | None] | None = None,
         readers: dict[str, set[str]] | None = None) -> Plan:
    """What to run for `paths`: `module` is go.mod's module path, and `importers` maps each Go package
    to the packages that import it directly, their tests included. python_reach gives the gate test
    modules that changed Python paths reach, None for every one; by default, by their imports.
    `readers` maps a path to the Go packages whose tests read it or the files under it (go_test_readers)."""
    result = Plan()
    read_by = {package for path in paths for read, packages in (readers or {}).items()
               if path == read or path.startswith(read + "/") or fnmatch.fnmatchcase(path, read)
               for package in packages}
    python_paths = []
    result.named, result.named_all = list(paths), bool(MEDIA_NAMES_GATE & set(paths))
    result.shipped = any(SHIPPED_SOURCE.search(path) and not UNSHIPPED_TEST.search(Path(path).name) for path in paths)
    result.reference_scale = any(REFERENCE_SCALE_READS.match(path) for path in paths)
    changed_packages: set[str] = set()
    styles = []
    result.web_changes = [path for path in paths if path.startswith("web/") and "node_modules/" not in path]
    result.web_typed = [path for path in result.web_changes if WEB_TYPED.match(path)]
    for path in paths:
        if path.endswith(".go"):
            directory = str(Path(path).parent)
            changed_packages.add(module if directory == "." else f"{module}/{directory}")
            if GENERATED_FROM.match(path) and "/api/" in path:
                result.not_run.append("the API document and SDK types `make generate` writes from the handlers")
        elif GENERATED_FROM.match(path):
            result.not_run.append(f"{path}: sqlc's code from it (`make generate`)")
        elif WEB_SOURCE.match(path):
            result.web_files.append(path)
        elif WEB_STYLE.match(path):
            styles.append(path)
        elif PYTHON_GATES.match(path):
            result.python = True
            python_paths.append(path)
        elif path.endswith(".md"):
            result.docs = True
        elif path in ("go.mod", "go.sum") or path.startswith("web/package"):
            result.not_run.append(f"{path}: a dependency change is `make check`'s")
    if result.python:
        reach = python_reach or (lambda changed: python_tests_reaching_any(".", changed))
        result.python_tests = reach(python_paths)
        if result.python_tests == []:
            result.python = False
            result.not_run.append("the gates' Python tests: none reaches " + ", ".join(python_paths))
    tested = changed_packages | read_by
    result.go_packages = sorted(tested)
    result.go_checked = sorted({importer for package in changed_packages for importer in importers.get(package, set())}
                               - tested)
    # Lint takes the changed packages alone: an importer's lint does not change with them.
    result.lint_packages = sorted(changed_packages)
    if styles:
        result.not_run.append("stylesheets, which only the browser tier renders: " + ", ".join(styles))
    if any(is_browser_test(path) for path in result.web_files):
        result.not_run.append("browser-mode tests, which run in a browser (`make check`)")
    if result.go_checked:
        result.not_run.append("the tests of the packages importing the change, type-checked here, and what imports "
                              "the importers, the dev build's tests and its Go lint (`make check`)")
    elif result.go_packages:
        result.not_run.append("what imports the importers, the dev build's tests and its Go lint (`make check`)")
    result.not_run = list(dict.fromkeys(result.not_run))
    return result


def go_module() -> str:
    """go.mod's module path."""
    for line in Path("go.mod").read_text().splitlines():
        if line.startswith("module "):
            return line.split()[1]
    return ""


def go_test_readers(module: str, test_files: list[str]) -> dict[str, set[str]]:
    """Each path a Go package's tests climb out of the package to read, to those packages: the
    leading literals of a filepath.Join that starts with "..", or a literal starting "../", resolved
    from the test's directory, a glob kept as one (`*.sql.go`). A literal that names no file the
    repository has (test data such as "../etc/passwd") maps a path no change touches. A path that ends in a directory stands for the files under it, which the test names at run time
    (`filepath.Join("..", "..", "web", "src", file)`). A path inside the package, or one that
    resolves to the repository's root or above it, is left out: the root would run the package on
    every change, and the root's walkers have runs of their own (DOMAIN_TEST)."""
    readers: dict[str, set[str]] = {}
    for test in test_files:
        directory = os.path.dirname(test) or "."
        try:
            source = Path(test).read_text(encoding="utf-8")
        except OSError:
            continue
        climbs = [STRING_LITERAL.findall(joined.group(1)) for joined in CLIMBING_JOIN.finditer(source)]
        climbs += [[literal] for literal in CLIMBING_LITERAL.findall(source)]
        for parts in climbs:
            if not parts[0].startswith(".."):
                continue
            read = os.path.normpath(os.path.join(directory, *parts))
            if read == "." or read.startswith("..") or read == directory or read.startswith(directory + "/"):
                continue
            readers.setdefault(read, set()).add(module if directory == "." else f"{module}/{directory}")
    return readers


def go_tests() -> list[str]:
    """The repository's Go test files, tracked or new."""
    listed = subprocess.run(["git", "ls-files", "--cached", "--others", "--exclude-standard", "--", "*_test.go"],
                            capture_output=True, text=True, check=False).stdout
    return [line for line in listed.splitlines() if line]


def go_importers() -> tuple[str, dict[str, set[str]]]:
    """go.mod's module, and each package's direct importers, tests included, by `go list`."""
    module = go_module()
    listed = subprocess.run(
        ["go", "list", "-e", "-f",
         "{{.ImportPath}}{{range .Imports}} {{.}}{{end}}{{range .TestImports}} {{.}}{{end}}"
         "{{range .XTestImports}} {{.}}{{end}}", "./..."],
        capture_output=True, text=True, check=False, env={**os.environ, **HERMETIC}).stdout
    importers: dict[str, set[str]] = {}
    for line in listed.splitlines():
        package, *imports = line.split()
        for imported in imports:
            if imported != package:
                importers.setdefault(imported, set()).add(package)
    return module, importers


@dataclass
class Run:
    label: str
    command: list[str]
    # Where it runs, when not the repository's root: eslint finds its configuration from there.
    cwd: str | None = None
    # Why a web test run runs what it does, for the slow-test journal (slow_tests.py).
    why: Why | None = None
    # A run over files or packages each checked apart from the others: its tool, the items, and how
    # the run over some of them is made. A pass then vouches for each item on its tree, and a later run
    # over other items runs only those not passed: a run's list changes with the commit compared
    # against while the tree stays, and the whole command's key missed (the gate audits of make spot,
    # 2026-12-30 and 2027-01-01; the owner: "go with your recommendations").
    tool: str = ""
    items: list[str] = field(default_factory=list)
    over: Callable[[list[str]], Run] | None = None


def listed(label: str, tool: str, items: list[str], command: Callable[[list[str]], list[str]],
           cwd: str | None = None, why: Why | None = None) -> Run:
    """The run of tool over items, which checks each apart from the others; label takes their count."""
    return Run(label.format(len(items)), command(items), cwd=cwd, why=why, tool=tool, items=list(items),
               over=lambda some: listed(label, tool, some, command, cwd, why))


def runs(spot: Plan, module: str, base: str = "HEAD") -> list[Run]:
    out = []
    if spot.go_packages:
        relative = [relative_package(p, module) for p in spot.go_packages]
        out.append(listed("go test, {} package(s)", "go test", relative,
                          lambda some: go_test_as_make_check(some, base)))
    if spot.go_checked:
        checked = [relative_package(p, module) for p in spot.go_checked]
        out.append(listed("go vet, {} importing package(s)", "go vet", checked, go_vet_as_make_check))
    tested = web_test_run(spot.web_changes, base)
    if isinstance(tested, Run):
        out.append(tested)
    elif tested is not None:
        spot.not_run.append(tested)
    if spot.web_typed:
        out.append(Run("the web type check", WEB_TYPECHECK))
    linted_web = [path.removeprefix("web/") for path in spot.web_typed
                  if WEB_LINTED.search(path) and Path(path).is_file()]
    if linted_web:
        out.append(listed("the web lint, {} file(s)", "eslint", linted_web, lambda some: [*WEB_LINT, *some],
                          cwd="web"))
    if spot.python:
        some = spot.python_tests or []
        label = f"the gates' Python tests, {len(some)} module(s)" if some else "the gates' Python tests"
        out.append(Run(label, [sys.executable, "scripts/py_tests.py", *some]))
    if spot.docs:
        out.append(Run("the docs gate", [sys.executable, "scripts/check_docs.py"]))
    linted = [relative_package(p, module) for p in spot.lint_packages]
    linted = [p for p in linted if any(Path(p).glob("*.go"))]  # a package the change deleted has nothing to lint
    if linted:
        out.append(listed("golangci-lint, {} package(s)", "golangci-lint", linted, go_lint_as_make_check))
    if spot.named or spot.named_all:
        named = [] if spot.named_all else spot.named
        out.append(Run("the media-name gate", [sys.executable, "scripts/check_media_names.py", *named]))
    # The whole package's run, when it is planned, runs the domain test with the rest.
    if spot.shipped and f"{module}/{DOMAIN_TEST_PACKAGE}" not in spot.go_packages:
        out.append(Run("the owner's-domains test", [*GO_TEST_ONE, f"^{DOMAIN_TEST}$", f"./{DOMAIN_TEST_PACKAGE}"]))
    if spot.reference_scale:
        out.append(Run("the reference-scale test", REFERENCE_SCALE))
    return out


def relative_package(package: str, module: str) -> str:
    return "./" + package.removeprefix(module).lstrip("/") if package != module else "."


def go_lint_as_make_check(packages: list[str]) -> list[str]:
    """golangci-lint of packages as make check's go-lint runs it (Makefile), waiting for the machine's
    lint lock rather than failing beside another run, so its cache serves both."""
    return ["golangci-lint", "run", "--allow-serial-runners", "--build-tags", "integration", *packages]


def go_vet_as_make_check(packages: list[str]) -> list[str]:
    """go vet of packages, their tests included, as make check's first go-vet line runs it (Makefile),
    so Go's build cache serves each from the other: what a change broke in a package importing it, a
    signature or a type, without running that package's tests."""
    return ["go", "vet", *packages]


def go_test_as_make_check(packages: list[str], base: str = "HEAD") -> list[str]:
    """Go's tests of packages run as make check's go-test runs them, `-json` through its timings, so
    each serves the other from Go's test cache: the flags are part of a result's key, and a plain
    `go test` here left make check to run again every package it had just passed (the caching
    audit's finding 4, 2026-10-28). The timings go to a suite of their own, apart from make check's, and
    a slow package's line in the slow-test journal names the files changed since base it builds from."""
    listed = " ".join(shlex.quote(package) for package in packages)
    return ["bash", "-o", "pipefail", "-c",
            f"go test -json {listed} | {shlex.quote(sys.executable)} scripts/go_test_timings.py go-spot "
            f"--since {shlex.quote(base)}"]


# What the spot check says when the change calls for make check's whole web suite.
WHOLE_WEB_SUITE = ("the whole web unit suite, which a deleted web file neither a source nor a stylesheet, "
                   "or one every web test reads, calls for (`make check`)")


def web_test_run(paths: list[str], base: str = "HEAD", reach=reached_tests) -> Run | str | None:
    """The unit test run make check would make for the web paths changed since base (web_tests.py's
    command_for), every failure listed rather than the first alone: None when they call for none, and
    WHOLE_WEB_SUITE when they call for the whole suite, make check's to run."""
    changes = [("M" if Path(path).exists() else "D", path) for path in paths]
    why = Why(since=base)
    # The root absolute: the reach reads TypeScript from under it, run in web/.
    command = command_for(changes, str(Path.cwd()), UNIT, base, reach, why) if changes else None
    if command == UNIT.whole:
        return WHOLE_WEB_SUITE
    if not command:
        return None
    if command[:len(UNIT.named)] == UNIT.named:
        return listed("vitest, {} test file(s)", "vitest", command[len(UNIT.named):],
                      lambda some: [*UNIT.named, *some], why=why)
    return Run(f"vitest related, {len(command) - len(UNIT.related)} file(s)", command, why=why)


def journal_web_run(planned: list[Run], started: str) -> None:
    """Journals the slow test files of the planned web test run, which ran from started (slow_tests.py)."""
    for run in planned:
        if run.why is not None:
            try:
                tree = working_tree_id()
            except subprocess.SubprocessError:
                return
            slow_tests.web("make spot", TIMINGS_SUITE[UNIT.step], started, asdict(run.why), tree)


def say_choices(planned: list[Run], not_run: list[str]) -> None:
    """Says why the web tests run what they do, and what is left to make check, through the gate
    audit's record of decisions (gate_audit.decided), so an audit reads them without the output."""
    for run in planned:
        if run.why is not None and run.why.reason:
            gate_audit.decided(f"spot {run.label}", run.why.reason)
    for gap in not_run:
        gate_audit.decided("spot", f"not run here: {gap}")


# How many passes are kept, newest last: a commit's spot follows the one run while working within
# minutes, so the last few hundred hold every repeat worth sparing.
# A listed run keeps a pass for each of its items, and vitest's reach 500 files in one run.
PASSES_KEPT = 5000


def passes_path() -> Path:
    """Where the passes are kept: in the git common directory, so a pass holds in every worktree, as
    area_stamp.py keeps make check's."""
    common = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], capture_output=True,
                            text=True, check=True).stdout.strip()
    return Path(common) / "orpheum-spot-passes"


def pass_key(tree: str | None, run: Run) -> str | None:
    """What one run's pass vouches for: the tree and that run's command, which reads nothing else.
    Not the commit compared against nor the other runs chosen: after a commit, the same tree against
    the new HEAD chose other runs as a whole, and ran again the ones that had passed on it, 153 s on
    one day (the gate audit of make spot, 2026-12-27; the owner: "yes"). None when the tree cannot
    be read, and the run runs."""
    if tree is None:
        return None
    return hashlib.sha256(json.dumps([tree, run.command, run.cwd]).encode()).hexdigest()


def item_key(tree: str | None, run: Run, item: str) -> str | None:
    """What a listed run's pass vouches for of one of its items: the tree, the tool and the item."""
    if tree is None or run.over is None:
        return None
    return hashlib.sha256(json.dumps([tree, run.tool, item, run.cwd]).encode()).hexdigest()


def passed_keys() -> set[str]:
    path = passes_path()
    return set(path.read_text().split()) if path.is_file() else set()


def keep_passes(keys: list[str]) -> None:
    if not keys:
        return
    path = passes_path()
    kept = path.read_text().split() if path.is_file() else []
    path.write_text("\n".join([*kept, *keys][-PASSES_KEPT:]) + "\n")


# How many failures are kept, newest last, each with the end of its output.
FAILURES_KEPT = 20


def failures_path() -> Path:
    """Where the failures are kept, beside the passes."""
    return passes_path().with_name("orpheum-spot-failures")


def kept_failures() -> dict[str, str]:
    path = failures_path()
    return json.loads(path.read_text()) if path.is_file() else {}


def keep_failures(results: list[tuple[Run, int, float, str]], tree: str | None) -> None:
    """Keeps each failed run's output by its key, and forgets the failure of each run that passed."""
    failures = kept_failures()
    for run, status, _, output in results:
        if (key := pass_key(tree, run)) is None:
            continue
        failures.pop(key, None)
        if status != 0:
            failures[key] = output[-OUTPUT_SHOWN:]
    if failures or failures_path().is_file():
        failures_path().write_text(json.dumps(dict(list(failures.items())[-FAILURES_KEPT:])))


def failed_already(tree: str | None, planned: list[Run]) -> list[tuple[Run, str]]:
    """The planned runs that failed on this tree, nothing changed since, each with its output."""
    failures = kept_failures()
    return [(run, failures[key]) for run in planned if (key := pass_key(tree, run)) in failures]


def not_yet_passed(tree: str | None, planned: list[Run]) -> tuple[list[Run], list[Run]]:
    """The planned runs split into those to run and those that passed on this tree already; a listed
    run with some of its items passed runs over the others alone."""
    passed = passed_keys()
    to_run, done = [], []
    for run in planned:
        left = [item for item in run.items if item_key(tree, run, item) not in passed]
        if pass_key(tree, run) in passed or (run.over is not None and tree is not None and not left):
            done.append(run)
        elif run.over is not None and tree is not None and len(left) < len(run.items):
            to_run.append(run.over(left))
        else:
            to_run.append(run)
    return to_run, done


def passes_of(tree: str | None, run: Run) -> list[str]:
    """The keys a run's pass keeps: its own, and each of its items' when it is listed."""
    keys = [pass_key(tree, run), *(item_key(tree, run, item) for item in run.items)]
    return [key for key in keys if key is not None]


def is_browser_test(path: str) -> bool:
    """Whether path is a browser-mode test, which spot leaves to make check."""
    return ".browser.test." in path


def execute(run: Run) -> tuple[Run, int, float, str]:
    started = time.monotonic()
    done = subprocess.run(run.command, capture_output=True, text=True, check=False, cwd=run.cwd,
                          env={**os.environ, **HERMETIC})
    return run, done.returncode, time.monotonic() - started, done.stdout + done.stderr


def execute_all(planned: list[Run], jobs: int) -> list[tuple[Run, int, float, str]]:
    """Runs each of planned, jobs at a time, saying each as it ends, a failure with its output: a
    quick step's failure (a lint's) is read while the slow ones (vitest's) still run, not after
    them (the owner, 2026-12-31). The results come back in planned's order."""
    done: dict[int, tuple[Run, int, float, str]] = {}
    with ThreadPoolExecutor(max_workers=max(1, min(jobs, len(planned)))) as pool:
        running = {pool.submit(execute, run): place for place, run in enumerate(planned)}
        for ended in as_completed(running):
            run, status, seconds, output = done[running[ended]] = ended.result()
            print(f"spot: {run.label}: {'passed' if status == 0 else 'FAILED'} in {seconds:.0f} s", flush=True)
            if status != 0:
                print(output[-OUTPUT_SHOWN:], flush=True)
    return [done[place] for place in range(len(planned))]


def what_failed(results: list[tuple[Run, int, float, str]]) -> dict[str, list[str]]:
    """For the run's record: the runs that failed and the first tests their output says failed;
    nothing when every run passed."""
    red = [(run, output) for run, status, _, output in results if status != 0]
    if not red:
        return {}
    return {"failedSteps": [run.label for run, _ in red],
            "failedTests": gate_runs.failing_tests("\n".join(output for _, output in red))}


# How much of a failed run's output is printed, and kept.
OUTPUT_SHOWN = 4000


def say_failed_already(failed: list[tuple[Run, str]]) -> None:
    for run, output in failed:
        print(f"spot: {run.label}: FAILED on this tree already, not run again")
        print(output)
    print("spot: nothing changed since these failed. Fix them; for a flake, record it in "
          "docs/contributors/flakes.md and run `make spot AGAIN=1`.")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", default="HEAD", help="compare against this commit (default: HEAD, so the "
                    "uncommitted changes)")
    ap.add_argument("--jobs", type=int, default=DEFAULT_JOBS, help=f"runs at once (default {DEFAULT_JOBS})")
    ap.add_argument("--again", action="store_true", help="run again what failed on this tree (a flake, "
                    "recorded in docs/contributors/flakes.md first)")
    args = ap.parse_args()
    started, began, load_before, cpu_before = time.monotonic(), time.time(), gate_runs.load(), gate_runs.cpu_now()
    paths = changed_paths(args.base)
    if not paths:
        print(f"spot: nothing changed since {args.base}; give --base to check commits (e.g. --base HEAD~1)")
        return 0
    module, importers = go_importers() if any(p.endswith(".go") for p in paths) else (go_module(), {})
    spot = plan(without_removed_packages(paths), module, importers, readers=go_test_readers(module, go_tests()))
    tree = gate_runs.tree()
    planned, skipped = not_yet_passed(tree, runs(spot, module, args.base))
    if skipped:
        print(f"spot: passed on this tree already, not run again: {', '.join(run.label for run in skipped)}")
    if not planned:
        gate_audit.decided("spot", "the tree passed every run chosen; not run again")
        gate_runs.record({"start": gate_runs.started_at(began), "target": "spot",
                          "seconds": round(time.monotonic() - started), "exit": 0, "worktree": gate_runs.worktree(),
                          "loadBefore": load_before, "loadAfter": gate_runs.load(), "cpu": gate_runs.cpu_used(cpu_before),
                          "paths": len(paths), "tree": tree, "steps": []})
        return 0
    if not args.again and (failed_before := failed_already(tree, planned)):
        say_failed_already(failed_before)
        gate_audit.decided("spot", "the tree failed already, nothing changed; its failure printed, not run again")
        gate_runs.record({"start": gate_runs.started_at(began), "target": "spot",
                          "seconds": round(time.monotonic() - started), "exit": 1, "worktree": gate_runs.worktree(),
                          "loadBefore": load_before, "loadAfter": gate_runs.load(), "cpu": gate_runs.cpu_used(cpu_before),
                          "paths": len(paths), "tree": tree, "steps": [], "keptFailure": True,
                          "failedSteps": [run.label for run, _ in failed_before]})
        return 1
    tested_from = slow_tests.now()
    results = execute_all(planned, args.jobs)
    journal_web_run(planned, tested_from)
    failed = any(status != 0 for _, status, _, _ in results)
    say_choices(planned, spot.not_run)
    took = time.monotonic() - started
    gate_runs.record({"start": gate_runs.started_at(began), "target": "spot", "seconds": round(took),
                      "exit": 1 if failed else 0, "worktree": gate_runs.worktree(), "loadBefore": load_before,
                      "loadAfter": gate_runs.load(), "cpu": gate_runs.cpu_used(cpu_before), "paths": len(paths), "tree": tree,
                      "steps": [[run.label, round(seconds, 1)] for run, _, seconds, _ in
                                sorted(results, key=lambda done: -done[2])][:gate_runs.STEPS_KEPT],
                      **what_failed(results)})
    keep_passes([key for run, status, _, _ in results if status == 0 for key in passes_of(tree, run)])
    keep_failures(results, tree)
    over = f", over its {BUDGET_S} s budget (D279)" if took > BUDGET_S else ""
    print(f"spot: {len(paths)} changed path(s), {'FAILED' if failed else 'passed'} in {took:.0f} s{over}. "
          "Not make check: run it before the commit.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
