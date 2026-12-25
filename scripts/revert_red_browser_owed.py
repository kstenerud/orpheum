# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Settles the files browser revert-red owes by halves: every one reverted in one browser-tier
# ABOUTME: run, and when it fails, each half in its own; a file alone is left to its own probe.
"""The files the browser part of revert-red owes, reverted together in one run of the browser tier.

Each owed file took a browser tier of its own, about 160 s, one at a time: five files cost 1600 s of
probe-tree time at one check-pr, three of them the same two-line change (the gate audit of
2026-12-23, Proposal F, built at the owner's go of 2026-12-24). The stylesheets were settled this way
already (revert_red_stylesheets.settle): a run with every one reverted that passes settles them all,
and a failing one is halved. Here a group of one is not run: its file's own probe runs it, which checks
a red as every probe does (its failed tests again, a run with nothing reverted), so a red is never this
module's to give. Only a pass is.

A file goes into the run only when its own probe would run the whole browser tier and nothing it
already knows (`groupable`): a modified TypeScript file, with no companion, no claim, no earlier red
and no kept verdict, whose emitted JavaScript differs.
"""

from __future__ import annotations

import functools
import os
import subprocess
import threading
from typing import Protocol

import revert_red_known as known_red
from emitted_js import emits_the_same_between
from revert_red_attempts import TS_SOURCE, browser_tier_command
from revert_red_claims import claim_of
from revert_red_cosmetic import is_cosmetic
from revert_red_dependents import git_run
from revert_red_run import run_whole_group
from revert_red_stylesheets import settle
from revert_red_timings import Timings, timed
from revert_red_unreachable import is_unreachable_removal
from revert_red_units import companions, restore

# The part a green from the run together is kept under, as the stylesheets' is
# (revert_red_known.STYLESHEETS_TOGETHER): a run with others reverted beside it says nothing of a
# file's own probe, so its own probe never takes it; the next run together does.
OWED_TOGETHER = "browser-owed-together"
GREEN_TOGETHER = ("every test still passes with this change reverted, in one browser-tier run with the "
                  "other owed files reverted beside it")


class Changed(Protocol):
    path: str
    status: str


def groupable(tree: str, base: str, head: str, change: Changed, part: str, trusted: bool = True) -> bool:
    """Whether change's own probe would run the browser tier and nothing else that decides it."""
    path = change.path
    if change.status != "M" or not TS_SOURCE.search(path) or companions(path):
        return False
    if is_cosmetic(tree, base, head, path) or is_unreachable_removal(tree, base, head, path):
        return False
    if claim_of(tree, base, head, path) or known_red.caught_before(path, tree):
        return False
    if trusted and known_red.known(tree, head, known_red.revert_key(tree, base, head, [path]), part, path):
        return False
    return not emits_the_same_between(tree, base, head, path)


def passed_together(tree: str, base: str, head: str, changes: list[Changed], part: str, timeout: int,
                    timings: Timings, lock: threading.Lock, trusted: bool = True,
                    command: list[str] | None = None) -> list[str]:
    """The groupable files a browser-tier run with them reverted passed, each kept as a green under
    OWED_TOGETHER: a file kept so already is taken without a run, and the rest run when two or more."""
    paths = [change.path for change in changes if groupable(tree, base, head, change, part, trusted)]
    keys = {path: known_red.revert_key(tree, base, head, [path]) for path in paths}
    kept = [path for path in paths if trusted and known_red.known(tree, head, keys[path], OWED_TOGETHER, path)]
    paths = [path for path in paths if path not in kept]
    if len(paths) < 2:
        return kept
    tier = command or browser_tier_command()

    def run_reverted(group: list[str]) -> subprocess.CompletedProcess[str] | None:
        if len(group) < 2:
            return None  # its own probe runs it, and checks its red
        try:
            for path in group:
                if git_run("checkout", base, "--", path, cwd=tree).returncode != 0:
                    return None
            return timed(timings, f"({len(group)} owed files at once)", "browser tier", lock,
                         functools.partial(run_whole_group, tier, tree, timeout,
                                           {**os.environ, "PYTHONDONTWRITEBYTECODE": "1"}))
        except subprocess.TimeoutExpired:
            return None
        finally:
            for path in group:
                restore(tree, head, path)

    halving = settle(paths, run_reverted)
    for failure in halving.failures:
        print(f"A browser run failed {failure}\n")
    # The tier runs the server and the client alike, so its green is kept by every tree a run reads.
    reads = known_red.stylesheet_runs_read(tree, head)
    for path in halving.passed:
        known_red.remember(tree, head, keys[path], [tier], "GREEN", GREEN_TOGETHER, OWED_TOGETHER, reads=reads)
    return [*kept, *halving.passed]
