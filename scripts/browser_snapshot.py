#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The background browser steps' own tree: the tree make check's quick part passed on, checked
# ABOUTME: out in a worktree kept in the git directory, so an edit made while they run cannot void them.
"""Sets the tree the Stop hook's background `make check-browser` runs in (D916).

The browser steps ran on the working tree, and counted only while it stayed the tree the quick part
passed on: an edit made while they ran, as the next turn's work is, voided them, and the next turn's
end ran the whole of make check in the foreground, 23 minutes once (the owner, 2027-01-01: "having an
llm remember not to commit while browser tests are running will eventually fail"). So they run on a
copy, as check-pr does (check_pr_snapshot.py):

1. The worktree `<git-common-dir>/check-browser/tree` is set to HEAD (revert_red_trees.set_kept_tree:
   kept, so its caches are found again), then its index and files to the tree the quick part passed
   on (`git read-tree --reset -u`), uncommitted changes and new files alike: git holds that tree's
   objects, as working_tree_id wrote them. HEAD stays HEAD, so a tree with uncommitted changes is one
   here too, and the end-to-end step records its map as of a tree, not of a commit (e2e_reached.py).
2. What a fresh checkout lacks is linked in as for check-pr's tree (check_pr_snapshot.SHARED).
3. Its own mark of the tree the gate began on is that tree, so the browser steps' closing
   `check_stamp.py write` records their pass in it; the Stop hook records the pass for the working
   tree (`check_stamp.py passed`).

The area stamps by which the browser steps choose what to run are kept in the git common directory
and name a tree by its content, so a pass here counts in the working tree and the other way round.
"""

from __future__ import annotations

import contextlib
import subprocess
from pathlib import Path

import check_pr_snapshot
import revert_red_trees


class NoSnapshot(RuntimeError):
    """The tree could not be set."""


def _git(*args: str, cwd: Path) -> str:
    done = subprocess.run(["git", *args], capture_output=True, text=True, check=False, cwd=cwd)
    if done.returncode != 0:
        raise NoSnapshot(f"git {' '.join(args)}: {done.stderr.strip()}")
    return done.stdout.strip()


def tree_of(source: Path) -> Path:
    """`<git-common-dir>/check-browser/tree` of source's repository."""
    return Path(_git("rev-parse", "--path-format=absolute", "--git-common-dir", cwd=source)) / "check-browser" / "tree"


def set_up(source: Path, tree_id: str) -> Path:
    """The kept worktree, holding exactly tree_id, the working tree source's HEAD its own; NoSnapshot
    when git cannot set it."""
    tree = tree_of(source)
    tree.parent.mkdir(parents=True, exist_ok=True)
    head = _git("rev-parse", "HEAD", cwd=source)
    try:
        with contextlib.chdir(source):  # it makes the worktree from the repository it runs in
            revert_red_trees.set_kept_tree(source, tree, head)
    except RuntimeError as failed:
        raise NoSnapshot(str(failed)) from failed
    _git("read-tree", "--reset", "-u", tree_id, cwd=tree)
    check_pr_snapshot.link_shared(source, tree)
    begun = Path(_git("rev-parse", "--path-format=absolute", "--git-path", "orpheum-check-begun", cwd=tree))
    begun.write_text(tree_id + "\n")
    return tree
