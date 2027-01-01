# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Revert-red's record of the reverts it has seen turn a test red, by the file's two versions and
# ABOUTME: what the red run read, so a later probe of the same revert over the same code takes the red.
"""Reverts known red, or known green (check_revert_red.probe_unclaimed).

check-commit-red probes each commit's files as it is made, and check-pr probed them all again: a
batch of 24 commits took 754 s, most of it repeating reds already found (2026-10-21). A probe
that goes red records, at `<git-common-dir>/revert-red/known-red`, the file's path and the blobs
its revert went between, those of the files undone with it, and the git tree of every directory
the red run read. A later probe of the same revert, the same blobs, where every one of those
trees is still the same at its head, takes the red without running: the code that turned red
and the tests that saw it are unchanged. A tree changed only in Go files' comments counts as the
same (same_code): no test compiles a comment, and only internal/archtest's read the source as text,
so a verdict whose runs compiled it still asks for the same trees.

**A green is kept too** (the caching audit's finding 1, 2026-10-28), keyed by every run the probe
made and what each read, and for the part it was probed in (code, browser, all): a check-pr-failed
re-probed 9 files for 602 s and found all 9 green again. A green is a failure, or a claim once a
`Verified-By:` is checked, which happens after the probe as ever; so a kept green can never pass a
file a fresh probe would fail.

**What a Go run read** is every package of the module it compiled, its tests' imports included
(`go list -deps -test`), and go.mod and go.sum: the named packages alone missed a changed package
they import (finding 3). A web red is kept by the modules of the tests it failed, read from its
output, and what they import, relative and through the workspace packages, with the runs'
configurations (revert_red_web.modules_read; the owner, 2026-10-30: the whole web client's tree,
which every web commit changed, re-ran 140 related runs, half a 75-minute check-pr). A key missing an
import would take a stale red, and a red passes a file: a test whose module reads files no literal
names (node:fs, import.meta.glob; revert_red_web.named_reads) keeps the whole tree, and the nightly run
trusts no record. A red of the web's type check is kept by the reverted files, every web file using
them, what those import, and the type check's configurations (revert_red_web.type_check_reads): kept
by the whole tree, 122 went stale at any web commit (the gate audit of 2027-01-01). A web green, and
a red whose output names no test, still keeps the whole tree: a green's runs end in the whole suite,
whose tests read sources by paths no literal names (client-keys.test.ts lists every package's), so
a change anywhere in it may be one that notices the revert.

**The test that caught it before.** A red also records which test failed, by the file's path alone,
at any base: a Go test's name and package, a vitest file. A later probe of the same file, whose
revert the record cannot answer, runs those first (finding 2: 88 of a check-pr's 145 reds had an
earlier red for the same file). It decides nothing: a red there is a red as any run's, a green goes
on to the usual runs.

**A stylesheet settled with others** (check_revert_red.stylesheets_together), and a web module the
browser part owed and settled with others (revert_red_browser_owed), are kept too, under a part of
their own. A background probe that settled the stylesheets left check-pr to settle them again, about
1000 s of its revert-red (2026-11-03). Their runs, the browser tier among them, run the server as
well as the web client, but such a verdict is kept by the web client's tree alone
(web_file_browser_runs_read): a stylesheet's green went stale for Go commits alone and its re-probe
spent 283 s (the gate audit of 2026-12-30; the owner accepted it, D889 §3).

`make check-everything`, the nightly run, reads no record (`--trust-no-record`).
"""

from __future__ import annotations

import functools
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

import background_probe
import browser_map
import last_run
import revert_red_commands as commands
import revert_red_web
from revert_red_cosmetic import same_go_code
from revert_red_attempts import Attempt, browser_tier_command
from revert_red_tags import TYPECHECK

GATE = "revert-red"
NAME = "known-red"
# Enough reverts for a batch and the commits after it; the oldest kept go first (remember).
KEPT = 2000


def blob(root: str, rev: str, path: str) -> str:
    """The blob path has at rev, or "" when it has none there."""
    return subprocess.run(["git", "rev-parse", "--verify", "--quiet", f"{rev}:{path}"], cwd=root,
                          capture_output=True, text=True, check=False).stdout.strip()


def tree(root: str, rev: str, directory: str) -> str:
    """The git tree of a directory at rev, or "" when it has none there."""
    return blob(root, rev, directory.removeprefix("./").rstrip("/") or ".")


def files_digest(root: str, rev: str, paths: list[str]) -> str:
    """One digest of the blobs paths have at rev, read in one git run: a red's web key names
    hundreds of files, a git run each too slow for every probe's lookup."""
    listed = subprocess.run(["git", "ls-tree", "-r", "--full-tree", rev, "--", *paths], cwd=root,
                            capture_output=True, text=True, check=False).stdout
    return hashlib.sha256(listed.encode()).hexdigest()


def revert_key(root: str, base: str, head: str, paths: list[str]) -> str:
    """The revert of paths, the probed file first and its companions after, by their blobs."""
    return "|".join(f"{path}:{blob(root, base, path)}>{blob(root, head, path)}" for path in paths)


GO_PACKAGE = re.compile(r"^\./(.+?)(/\.\.\.)?$")


# Files every Go run reads besides its packages' directories.
GO_MODULE_FILES = ("go.mod", "go.sum")


@functools.cache
def _go_dirs(root: str, packages: tuple[str, ...]) -> tuple[str, ...]:
    """The module's directories packages compile, their tests' imports included, relative to root;
    () when `go list` cannot say."""
    done = subprocess.run(["go", "list", "-e", "-deps", "-test", "-f", "{{if not .Standard}}{{.Dir}}{{end}}",
                           *packages], cwd=root, capture_output=True, text=True, check=False)
    if done.returncode != 0:
        return ()
    top = Path(root).resolve()
    found = set()
    for line in done.stdout.splitlines():
        directory = Path(line.strip()).resolve() if line.strip() else None
        if directory is not None and directory.is_relative_to(top):
            found.add(str(directory.relative_to(top)) or ".")
    return tuple(sorted(found))


def dirs_read(command: list[str], root: str = "") -> list[str]:
    """The directories (and files) a run read: for Go, every module package the packages it names
    compile, and go.mod and go.sum, or the packages it names where root is not given; the web client
    for a vitest or npm run; the scripts for the Python tests. Another run's are unknown, and its
    result is not kept."""
    go = [match.group(1) for argument in command if (match := GO_PACKAGE.match(argument))]
    if commands.is_go_test(command) and go:
        if root:
            compiled = _go_dirs(root, tuple(argument for argument in command if GO_PACKAGE.match(argument)))
            if compiled:
                return [*compiled, *GO_MODULE_FILES]
        return go
    if command and command[0] in ("npx", "npm"):
        return ["web"]
    if any(argument.endswith("py_tests.py") for argument in command):
        return ["scripts", ".claude/hooks"]
    return []


def web_modules_read(root: str, command: list[str], output: str) -> list[str] | None:
    """The files a red vitest run read that a test it failed rests on: the failed tests' modules
    and the runs' configurations (revert_red_web.modules_read), or None when the run is not
    vitest's, its output names no failed test, or what those read cannot be known."""
    if not command or command[0] not in ("npx", "npm") or not output:
        return None
    # Read as a hint is (failed_tests), its colour taken out: read raw, a run vitest printed in colour
    # named no test, and its red was kept by the whole client, stale at the next web commit (212 of
    # 221 stale lookups, check-pr of 2026-12-20).
    failed = failed_tests(output, "", command).get("vitest") or []
    return revert_red_web.modules_read(root, failed) if failed else None


def type_check_red_read(root: str, command: list[str], verdict: str, reverted: list[str]) -> list[str] | None:
    """The files a type check's red over the reverted web files rests on (revert_red_web.type_check_reads),
    or None when the run is not the web's type check, or the verdict no build red."""
    if command != TYPECHECK or verdict != "RED_BUILD" or not all(path.startswith("web/") for path in reverted):
        return None
    return revert_red_web.type_check_reads(root, reverted)


def remember(root: str, head: str, key: str, ran: list[str] | list[list[str]], verdict: str, detail: str,
             part: str = "", output: str = "", reads: list[str] | None = None,
             reverted: list[str] | None = None) -> None:
    """Records a revert's verdict, with the trees at head of what its runs read: a red's one run, or a
    green's every run (ran, a list of commands), the part it was probed in. A red vitest run whose
    output names the tests it failed is kept by those tests' modules alone (output), so a later web
    commit elsewhere keeps it. Nothing is kept when a run read something unknown. A caller that knows
    what its runs read better than their commands say gives it as reads, which replaces them. A red of
    the web's type check over the reverted files is kept by the files it rests on alone
    (type_check_red_read)."""
    runs = ran if ran and isinstance(ran[0], list) else [ran]
    files = None
    if len(runs) == 1 and verdict != "GREEN" and reads is None:
        files = type_check_red_read(root, runs[0], verdict, reverted or []) or web_modules_read(root, runs[0], output)
    dirs: list[str] = list(reads or [])
    for command in ([] if files or reads else runs):
        read = dirs_read(command, root)
        if not read:
            return
        dirs += read
    trees = {directory: tree(root, head, directory) for directory in dict.fromkeys(dirs)}
    kept_files = {"paths": files, "digest": files_digest(root, head, files)} if files else None

    def change(old: dict[str, Any] | None) -> dict[str, Any]:
        reverts = dict((old or {}).get("reverts", {}))
        stored = verdict_key(key, verdict, part)
        reverts.pop(stored, None)
        entry: dict[str, Any] = {"trees": trees, "verdict": verdict, "detail": detail, "head": head,
                                 "byBackground": os.environ.get(background_probe.IN_BACKGROUND) == "1"}
        if kept_files:
            entry["files"] = kept_files
        entry["kept"] = max((was.get("kept", 0) for was in reverts.values()), default=0) + 1
        reverts[stored] = entry
        # The oldest go by when each was kept, not by the record's order: last_run writes its keys
        # sorted, so `[-KEPT:]` of it dropped the paths first in the alphabet, and every Go, Python
        # and cast receiver verdict went at the next write, probed again by every check-pr (1999 of
        # the 2000 kept were the web client's, check-pr of 2026-12-20).
        newest = sorted(reverts.items(), key=lambda item: item[1].get("kept", 0))[-KEPT:]
        return {**(old or {}), "reverts": dict(newest)}
    last_run.update(GATE, NAME, change)


# The part a stylesheet's verdict from the stylesheets settled together is kept under: a green there
# was a run with others reverted too, which says nothing of its own probe's runs.
STYLESHEETS_TOGETHER = "stylesheets-together"
def web_file_browser_runs_read() -> list[str]:
    """What a web file's verdict from the browser tier is kept by: the web client's tree alone. The tier
    runs the server too, but a change to the server alone made such a verdict stale for nothing (D889 §3);
    a red the server's change would undo is found by the server's own probe."""
    return ["web"]


def verdict_key(key: str, verdict: str, part: str) -> str:
    """Where a verdict is kept: a red by its revert, whatever part found it; a green by its revert
    and its part, as a green in one part says nothing of another's runs."""
    return key if verdict != "GREEN" else f"{key}#green:{part}"


# What reads the Go source as text, so a comment there is something a test sees: a verdict whose runs
# compiled it is held to its trees exactly.
READS_GO_SOURCE = "internal/archtest"


@functools.cache
def _same_blob_code(root: str, was: str, now: str) -> bool:
    shown = [subprocess.run(["git", "cat-file", "blob", blob_id], cwd=root, capture_output=True, text=True,
                            check=False) for blob_id in (was, now)]
    return all(done.returncode == 0 for done in shown) and same_go_code(shown[0].stdout, shown[1].stdout)


def same_code(root: str, was: str, now: str) -> bool:
    """Whether a tree kept for a verdict and the tree at head hold the same code: the same tree, or one
    whose only changes are Go files' comments (same_go_code). Two doc.go files reworded made two
    verdicts of about 355 s each stale (the gate audit of 2026-12-28; the owner agreed, 2026-12-28)."""
    if was == now:
        return True
    if not was or not now:
        return False
    listed = subprocess.run(["git", "diff-tree", "-r", "--raw", "--no-renames", was, now], cwd=root,
                            capture_output=True, text=True, check=False)
    rows = [line.split(maxsplit=5) for line in listed.stdout.splitlines()]
    if listed.returncode != 0 or not rows or any(len(row) != 6 or row[4] != "M" or not row[5].endswith(".go")
                                                 for row in rows):
        return False
    return all(_same_blob_code(root, row[2], row[3]) for row in rows)


def _kept_trees_hold(root: str, head: str, trees: dict[str, str]) -> bool:
    """Whether each tree a verdict's runs read holds the same code at head; exactly the same where one
    of them read the Go source as text."""
    exact = any(directory.startswith(READS_GO_SOURCE) for directory in trees)
    return all(tree(root, head, directory) == was if exact else same_code(root, was, tree(root, head, directory))
               for directory, was in trees.items())


def known(root: str, head: str, key: str, part: str = "", path: str = "") -> dict[str, Any] | None:
    """The red recorded for this revert, else the green recorded for it in this part, if everything
    its runs read holds the same code at head (_kept_trees_hold). Given the file's path, notes in LOOKED_UP what was found."""
    reverts = (last_run.read(GATE, NAME) or {}).get("reverts", {})
    stale: dict[str, Any] | None = None
    for stored in (key, verdict_key(key, "GREEN", part)):
        entry = reverts.get(stored)
        if entry and _kept_trees_hold(root, head, entry["trees"]) and (
                "files" not in entry or files_digest(root, head, entry["files"]["paths"]) == entry["files"]["digest"]):
            if path:
                LOOKED_UP[path] = {"found": "kept", "at": entry["head"], "byBackground": entry.get("byBackground")}
            return entry
        stale = stale or entry
    if path:
        LOOKED_UP[path] = ({"found": "stale", "at": stale["head"], "byBackground": stale.get("byBackground"),
                            "was": stale["verdict"], "changed": changed_since(root, head, stale)}
                           if stale else {"found": "unprobed", **earlier_probe(reverts, key)})
    return None


# How many of the paths that made a verdict stale a journal line names; the rest are counted.
CHANGED_NAMED = 20


def changed_since(root: str, head: str, entry: dict[str, Any]) -> list[str]:
    """What its runs read that changed since a verdict was kept, which made it stale: the paths in each
    directory whose tree differs, and the files read whose content differs; the first CHANGED_NAMED of
    them, and a count of the rest."""
    changed: list[str] = []
    for directory, was in entry["trees"].items():
        now = tree(root, head, directory)
        if now == was:
            continue
        listed = subprocess.run(["git", "diff", "--name-only", was, now], cwd=root, capture_output=True,
                                text=True, check=False) if was and now else None
        prefix = directory.removeprefix("./").rstrip("/")
        changed += ([f"{prefix}/{name}" if prefix not in ("", ".") else name for name in listed.stdout.split()]
                    if listed and listed.returncode == 0 else [f"{prefix}/ (the whole directory)"])
    if "files" in entry and files_digest(root, head, entry["files"]["paths"]) != entry["files"]["digest"]:
        listed = subprocess.run(["git", "diff", "--name-only", entry["head"], head, "--", *entry["files"]["paths"]],
                                cwd=root, capture_output=True, text=True, check=False)
        changed += (listed.stdout.split() if listed.returncode == 0
                    else [f"(one of the {len(entry['files']['paths'])} files its tests read)"])
    shown = sorted(set(changed))
    return shown[:CHANGED_NAMED] + ([f"... and {len(shown) - CHANGED_NAMED} more"] if len(shown) > CHANGED_NAMED else [])


def earlier_probe(reverts: dict[str, Any], key: str) -> dict[str, Any]:
    """For a file with no verdict for this revert, the latest verdict kept for another revert of it,
    as `lastAt` and `lastWas`: probed at other versions, it changed since; with none, never probed."""
    own = key.split(">", 1)[0].rsplit(":", 1)[0] + ":"
    others = [entry for stored, entry in reverts.items() if stored.startswith(own)]
    if not others:
        return {"why": "never probed"}
    last = others[-1]
    return {"why": "its own change has no verdict yet", "lastAt": last["head"], "lastWas": last["verdict"]}


# What each file's lookup in the record found this run, by path (known): "kept", its verdict taken;
# "stale", a verdict for the same revert kept at `at` but code its runs read changed since; "unprobed",
# none kept for this revert (never probed at these versions, or probed with nothing keepable). A gate
# run's end logs them with each file's seconds (revert_red_timings.keep), to tell whether check-pr
# probes what the background probe had not reached or what changed after it (revert-red-cost-2026-12-19.md).
LOOKED_UP: dict[str, dict[str, Any]] = {}


# A failed Go test's line, and the line ending its package's output.
GO_FAILED_TEST = re.compile(r"^\s*--- FAIL: (Test\w+)", re.MULTILINE)
GO_FAILED_PACKAGE = re.compile(r"^FAIL\s+(\S+)", re.MULTILINE)
# A failed vitest file, with its project where the suite has several ("|fast|", or " fast " where it
# prints in colour), or its browser in browser mode (" FAIL   chromium  apps/…browser.test.tsx"):
# named, a browser-mode red's confirming run is its failed files alone, seconds, not every
# browser-mode test that imports the file (the test-regime audit of 2026-10-31, R5: 224 s for one file).
VITEST_FAILED = re.compile(r"FAIL\s+(?:\|[\w-]+\|\s+|[\w-]+\s+)?(\S+\.test\.tsx?)")
# A terminal colour, which vitest may print about a project's or browser's name.
COLOUR = re.compile(r"\x1b\[[0-9;]*m")
# A failed browser-tier spec, as Playwright's list reporter sums it up at the end
# ("  1) [chromium] › x.spec.ts:28:1 › its title"): named, a browser-tier red's run with nothing
# reverted is its failed specs alone, not the whole tier again, 197 s for en.ts's red
# (research/check-pr-time-2026-12-31.md §2.2). A spec directly under web/e2e, which ORPHEUM_E2E_ONLY
# takes by its bare name (web/e2e/only-these-tests.ts).
PLAYWRIGHT_FAILED = re.compile(r"^\s*\d+\) \[[\w-]+\] › (?:web/e2e/)?([\w-]+\.spec\.ts):\d+:\d+ › ", re.MULTILINE)
# A failed module of the gate scripts' tests, as py_tests.py names it.
PYTHON_FAILED = re.compile(r"^--- (test_\w+\.py) failed ---$", re.MULTILINE)
PYTHON_TESTS = "scripts/tests"
HINTS = "hints"


def runner_of(command: list[str]) -> str | None:
    """Which runner a run is, "go", "vitest" or "python", or None for one that runs several (the
    browser tier, a whole suite)."""
    if any(part.endswith("py_tests.py") for part in command):
        return "python"
    if commands.is_vitest(command):
        return "vitest"
    if commands.is_go_test(command):
        return "go"
    return None


def failed_tests(output: str, module: str, command: list[str] | None = None) -> dict[str, Any]:
    """The tests a red run's output says failed: Go's top-level tests by package (`./dir`),
    vitest's files, the gate scripts' test modules and the browser tier's specs; of command's own runner alone where it has
    one. A gate script's tests print vitest's and Go's failures as fixtures, and their probe, taking
    those for its own red, ran vitest on a file no tree has (check-pr, 2026-10-30)."""
    runner = runner_of(command) if command is not None else None
    output = COLOUR.sub("", output)
    go: dict[str, list[str]] = {}
    tests: list[str] = []
    for line in output.splitlines():
        if (test := GO_FAILED_TEST.match(line)) and "/" not in test.group(1):
            tests.append(test.group(1))
        elif (package := GO_FAILED_PACKAGE.match(line)) and package.group(1).startswith(module):
            directory = "./" + package.group(1).removeprefix(module).lstrip("/") if package.group(1) != module else "."
            if tests:
                go[directory] = sorted(set(go.get(directory, []) + tests))
            tests = []
    vitest = sorted({match.group(1) for match in VITEST_FAILED.finditer(output)})
    python = sorted({match.group(1) for match in PYTHON_FAILED.finditer(output)})
    # The browser tier's runner is make, which runs several (runner None): no other runner names a spec.
    playwright = sorted({match.group(1) for match in PLAYWRIGHT_FAILED.finditer(output)})
    return {key: value for key, value in (("go", go), ("vitest", vitest), ("python", python),
                                          ("playwright", playwright))
            if value and runner in (None, key)}


def runs_of(failed: dict[str, Any], label: str = "") -> list[Attempt]:
    """The runs of failed tests (failed_tests' answer), each kind's own: Go's by package, vitest's
    in jsdom and in browser mode, the gate scripts' by module, the browser tier's by spec."""
    runs = [Attempt(commands.go_test(directory, tests=tests), label)
            for directory, tests in sorted((failed.get("go") or {}).items())]
    files = failed.get("vitest") or []
    plain = [file for file in files if ".browser.test." not in file]
    browser = [file for file in files if ".browser.test." in file]
    if plain:
        runs.append(Attempt(commands.vitest("run", *plain), label))
    if browser:
        runs.append(Attempt(commands.vitest("run", *browser, browser=True), label))
    if failed.get("playwright"):
        # The browser tier as the probe runs it, narrowed to the specs that failed.
        runs.append(Attempt(browser_tier_command(), label,
                            {browser_map.ONLY_THESE_TESTS: json.dumps(failed["playwright"])}))
    if failed.get("python"):
        # The gate's own runner, as the probe's (check_revert_red.PY_TESTS_COMMAND), against the tree's tests.
        runs.append(Attempt([sys.executable, str(Path(__file__).resolve().parent / "py_tests.py"),
                             *(f"{PYTHON_TESTS}/{name}" for name in failed["python"])], label))
    return runs


def remember_failed(path: str, output: str, module: str, command: list[str] | None = None) -> None:
    """Records, by path alone, the tests a red run of its revert, command, failed."""
    failed = failed_tests(output, module, command)
    if not failed:
        return

    def change(old: dict[str, Any] | None) -> dict[str, Any]:
        hints = dict((old or {}).get(HINTS, {}))
        hints.pop(path, None)
        hints[path] = failed
        return {**(old or {}), HINTS: dict(list(hints.items())[-KEPT:])}
    last_run.update(GATE, NAME, change)


def caught_before(path: str, tree: str) -> list[Attempt]:
    """The runs of the tests an earlier red of path's revert failed, to try first, of those still in
    tree."""
    hint = ((last_run.read(GATE, NAME) or {}).get(HINTS) or {}).get(path)
    hint = still_in(hint, tree) if hint else None
    return runs_of(hint, ", found by the test that caught its revert before") if hint else []


def still_in(failed: dict[str, Any], tree: str) -> dict[str, Any]:
    """failed (failed_tests' answer) without the packages and files tree no longer has. A hint naming
    a deleted test file made vitest fail on the tree with nothing reverted too, and the probe took its
    own stale hint for a broken environment (PROBE_BROKEN) until the hint was removed by hand
    (the 11-01 deploy)."""
    root = Path(tree)
    kept = {
        "go": {directory: tests for directory, tests in (failed.get("go") or {}).items()
               if (root / directory).is_dir()},
        "vitest": [file for file in failed.get("vitest") or [] if (root / "web" / file).is_file()],
        "python": [name for name in failed.get("python") or [] if (root / PYTHON_TESTS / name).is_file()],
    }
    return {key: value for key, value in kept.items() if value}
