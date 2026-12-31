# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: A probe's red counts only if the same kind of run passes in that worktree with nothing
# ABOUTME: reverted: a run that fails on a clean tree too says nothing of the revert (A45).
"""Whether a kind of probe can pass in a worktree, asked once per worktree and kind.

Vite refused every file under a `.git` directory, where revert-red's worktrees live, so every
browser-mode probe failed before a test ran, and each came back red whatever was reverted: web files
passed as covered with no test having noticed (A45, 2026-10-26). A red now stands only once the same
command, run with the file and its companions restored, has passed there. The first red of each kind
in each worktree pays for that run; the rest reuse its answer, so the check costs a run per kind, not
per file. It catches a broken environment, not a test that fails at HEAD, which make check refuses.

A pass is also kept on disk, by the worktree, the commit its tree holds, the kind and the toolchain
(Go's and Node's versions), so check-pr-failed and a full re-run at the same commit do not pay for
it again: these runs were most of 1670 s of a check-pr's probing that no timing named (the caching
audit's finding 5, 2026-10-28). Each is timed as a run of its own kind, "<kind>, nothing reverted".
A failure is never kept on disk: a later run asks again.

**A pass serves every worktree** (the test-regime audit of 2026-10-31, R5): the trees are made alike,
from the same commit, so a kind's clean pass in one is kept for all, in memory and on disk, by the
commit, the kind and the toolchain; four trees each paid for the same run. A failure stays its tree's
own, and the per-red rerun of the failed tests (below) still runs in the red's own tree.

**The tests that failed, again** (the owner, 2026-10-28, "go with your recommendations"): that run
once per worktree and kind proved only that the environment works; a red from a test that fails
under load, or at HEAD, still counted for every file after the first. So a red whose failed tests
its output names (Go's, vitest's, the gate scripts', the browser tier's specs) now has just those run
again with nothing reverted, a few seconds: they must pass for it to count. That catches a broken
environment too, A45's, since those tests then fail as well. Only a red whose tests cannot be named
(a build that fails, a compile, output it cannot read) still takes the run once per kind above. The
browser tier's red took the whole tier again until its failed specs were read (197 s for one file,
research/check-pr-time-2026-12-31.md §2.2; the owner, 2026-12-31).

**A build red, by a clean build** (the owner's 11-24 batch, item 4, 2026-11-12): a Go package that
fails to compile with a file reverted names no test, so the clean run was the whole package's tests,
155 s for the core's API at the release's check-pr, on the run's busiest tree, to learn only that the
clean tree compiles. Such a red is now settled by compiling the clean tree's test binaries and running
none (`clean_run`), its own kind, "<kind>, compiled": seconds.

**A red of many web tests, by a few of them** (the owner, 2026-11-21, "yes" to the B1 batch's Q21): a
file nearly everything imports (`input-commands.ts`) failed most of the web suite when reverted, and
the run of its failed tests with nothing reverted was most of the suite again: 487 s for that file
alone. When the suite's own record (web_tests.py) says it passed on the probed commit's tree, no test
in it fails at HEAD, so what is left to show is that this worktree runs them: `sampled` keeps the
first SAMPLED of each suite's failed files. One that passes with nothing reverted and failed with the
file reverted is a red that stands, whatever the rest did; a red of a few tests, where a test failing
under load would be the whole of it, has them all run again as before.
"""

from __future__ import annotations

import functools
import json
import subprocess
import threading
from collections.abc import Callable
from pathlib import Path

from area_stamp import stamp_path
from revert_red_commands import compiled
from revert_red_timings import kind_of
from web_tests import BROWSER, UNIT, passed_trees

_CLEAN: dict[tuple[str, str], bool] = {}
# What a clean run that failed printed, its end: the failing test had to be found by reproducing the
# load by hand when it was not kept (2026-10-26, process review F8).
_FAILED_OUTPUT: dict[tuple[str, str], str] = {}
KEPT_LINES = 20
_LOCK = threading.Lock()


def probe_kind(command: list[str], label: str, env: dict[str, str] | None) -> str:
    """The kind of run a probe is, as the report names it, and the browser-mode tests apart from
    vitest's others: they run in a browser of their own, where an environment breaks on its own."""
    kind = kind_of(command, label, env)
    return f"{kind} (browser mode)" if "vitest.browser.config.ts" in command else kind


@functools.cache
def toolchain() -> str:
    """Go's and Node's versions here, which a kept pass holds for."""
    found = []
    for command in (["go", "env", "GOVERSION"], ["node", "--version"]):
        try:
            found.append(subprocess.run(command, capture_output=True, text=True, check=False).stdout.strip())
        except OSError:
            found.append("")
    return " ".join(found)


def kept_path(tree: str) -> Path | None:
    """Where the passes are kept: beside revert-red's other records, in the git common directory."""
    done = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], cwd=tree,
                          capture_output=True, text=True, check=False)
    return Path(done.stdout.strip()) / "revert-red" / "clean-runs.json" if done.returncode == 0 else None


# Where a pass is kept in place of a tree: it serves every tree.
EVERY_TREE = ""


def _key(head: str, kind: str) -> str:
    return "\0".join((EVERY_TREE, head, kind, toolchain()))


def _kept(path: Path | None) -> dict[str, bool]:
    try:
        return json.loads(path.read_text(encoding="utf-8")) if path is not None else {}
    except (OSError, ValueError):
        return {}


def runs_clean(tree: str, kind: str, run: Callable[[], subprocess.CompletedProcess[str]], head: str = "") -> bool:
    """Whether a run of kind passes in tree with nothing reverted: run asks it, the first time for
    this kind, with the probe's files already restored, unless a pass at head is kept, from any
    tree; a failure is asked again in each tree. A run past its timeout has not passed."""
    with _LOCK:
        known = True if _CLEAN.get((EVERY_TREE, kind)) else _CLEAN.get((tree, kind))
    if known is not None:
        return known
    path = kept_path(tree) if head else None
    if head and _kept(path).get(_key(head, kind)):
        with _LOCK:
            _CLEAN[(EVERY_TREE, kind)] = True
        return True
    output = ""
    try:
        done = run()
        passed = done.returncode == 0
        output = (done.stdout or "") + (done.stderr or "")
    except subprocess.TimeoutExpired:
        passed = False
        output = "it ran past its timeout"
    with _LOCK:
        _CLEAN[(EVERY_TREE if passed else tree, kind)] = passed
        if not passed:
            _FAILED_OUTPUT[(tree, kind)] = "\n".join(output.strip().splitlines()[-KEPT_LINES:])
        elif head and path is not None:
            _keep(path, head, kind)
    return passed


def _keep(path: Path, head: str, kind: str) -> None:
    """Keeps on disk a pass of kind at head, with the lock held."""
    kept = _kept(path)
    # Only this commit's: an older one's passes can serve no later run.
    kept = {key: value for key, value in kept.items() if f"\0{head}\0" in key}
    kept[_key(head, kind)] = True
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(kept, indent=1, sort_keys=True), encoding="utf-8")


def clean_failure(tree: str, kind: str) -> str:
    """The end of what the clean run of kind in tree printed when it failed, or "" when it passed."""
    with _LOCK:
        return _FAILED_OUTPUT.get((tree, kind), "")


def clean_run(command: list[str], kind: str, build_failed: bool) -> tuple[list[str], str]:
    """The run, and its kind, that a red whose failed tests cannot be named must pass with nothing
    reverted: for a Go build that failed, the same packages' test binaries built and none run; else
    the probe's own run."""
    if build_failed and (built := compiled(command)) is not None:
        return built, f"{kind}, compiled"
    return command, kind


def failed_pass_clean(failed: list,
                      run: Callable[[list[str], dict[str, str] | None], subprocess.CompletedProcess[str]],
                      tree: str = "", head: str = "", context: str = "") -> tuple[bool | None, str]:
    """Whether the runs of a red's failed tests (failed, revert_red_known.runs_of's) all pass with
    nothing reverted, run by run, and the end of what a failing one printed (F8); None when there are
    none to run, and the kind's clean run decides. run is given each run's command and what its
    environment adds (a browser-tier run's specs, ORPHEUM_E2E_ONLY).

    A run that passed is kept as runs_clean keeps a kind's, given head (and the tree, to find where on
    disk):
    by the commit, the run's command and context (what else its environment sets) and the toolchain,
    on disk for every tree, in memory for this one. One check-pr ran a red's tests again 191 times, 2,252 s, and 189 passed: most were
    the same few tests a red of each file that uses them failed (dependency-graph-audit-2026-12-20.md,
    step 4). A pass at head shows the test does not fail there, which is what the run asks; what it
    no longer asks again for each red is whether the test fails under this moment's load, which one
    run seldom showed.

    A failure is kept in memory alone, for its tree at head (the gate audit's Proposal G, the owner,
    2026-12-24): five web files' reds each ran the same failing tests again with nothing reverted, all
    failing on one broken import, about 250 s of 370 (gate-audit-log.md, 2026-12-23). The next red
    failing the same tests in that tree is broken at once, by what the first run printed; it is the
    answer the run would have given. Another tree, a later check-pr, asks again."""
    if not failed:
        return None, ""
    path = kept_path(tree) if tree and head else None
    for attempt in failed:
        kind = f"the tests named, {context}: " + " ".join(attempt.command) + \
            (f" {json.dumps(attempt.env, sort_keys=True)}" if attempt.env else "")
        with _LOCK:
            known = head and _CLEAN.get((f"{tree}@{head}", kind))
            said = _FAILED_OUTPUT.get((f"{tree}@{head}", kind), "") if known is False else ""
        if known is False:
            return False, said
        if known or (path is not None and _kept(path).get(_key(head, kind))):
            continue
        try:
            done = run(attempt.command, attempt.env)
        except subprocess.TimeoutExpired:
            _remember_failure(tree, head, kind, "it ran past its timeout")
            return False, "it ran past its timeout"
        if done.returncode != 0:
            output = (done.stdout or "") + (done.stderr or "")
            said = "\n".join(output.strip().splitlines()[-KEPT_LINES:])
            _remember_failure(tree, head, kind, said)
            return False, said
        with _LOCK:
            if head:
                _CLEAN[(f"{tree}@{head}", kind)] = True
            if path is not None:
                _keep(path, head, kind)
    return True, ""


def _remember_failure(tree: str, head: str, kind: str, said: str) -> None:
    """Keeps in memory, for tree at head, that the run of kind failed with nothing reverted, and what
    it said: the next red failing the same tests there is broken by it, without the run again."""
    if not head:
        return
    with _LOCK:
        _CLEAN[(f"{tree}@{head}", kind)] = False
        _FAILED_OUTPUT[(f"{tree}@{head}", kind)] = said


# How many of a suite's failed web test files a red runs again with nothing reverted, when the suite
# passed on the probed commit's tree (`sampled`).
SAMPLED = 3


def tree_of(head: str) -> str:
    """The tree head's commit holds, or "" when git cannot say."""
    done = subprocess.run(["git", "rev-parse", f"{head}^{{tree}}"], capture_output=True, text=True, check=False)
    return done.stdout.strip() if done.returncode == 0 else ""


def sampled(failed: dict, head: str) -> dict:
    """failed (revert_red_known.failed_tests' answer) with each web suite's failed files cut to the
    first SAMPLED, for a suite whose record holds a pass on head's tree; the rest as they were."""
    files = failed.get("vitest") or []
    tree = tree_of(head) if head and len(files) > SAMPLED else ""
    if not tree:
        return failed
    kept = []
    for suite in (UNIT, BROWSER):
        own = [file for file in files if suite.holds(file)]
        kept += own[:SAMPLED] if tree in passed_trees(stamp_path(suite.step)) else own
    return {**failed, "vitest": kept}
