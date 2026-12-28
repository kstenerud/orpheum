# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Refuses a merge commit inside a yoloAI sandbox (A154): `yoloai apply` replays commits one
# ABOUTME: by one and leaves a merge out, so its resolution's edits would be lost without a word.
"""Refuse a merge commit inside a yoloAI sandbox.

`yoloai apply` takes a sandbox's commits out by replaying them one by one; a merge commit is left
out, and with it whatever its resolution edited (agent-failures A154). In a sandbox an agent's branch
is joined by cherry-picking its commits, or by rebasing it onto main and fast-forwarding.

  sandbox_merge.py merge   the pre-merge-commit hook: refuse the merge git is about to record
  sandbox_merge.py commit  the commit-msg hook: refuse a commit that concludes a conflicted merge
"""
import os
import subprocess
import sys
from collections.abc import Mapping
from pathlib import Path

# yoloAI mounts its own folder at the root of every sandbox and names it in the environment; either
# says this is one. The environment alone is not enough: a sandbox restarted can lose it.
SANDBOX_FOLDER = Path("/yoloai")
SANDBOX_ENV = "YOLOAI_DIR"

REFUSAL = (
    "refused: a merge commit inside a yoloAI sandbox (agent-failures A154). `yoloai apply` replays the\n"
    "commits one by one and leaves a merge out, with every edit its resolution made. Join a branch by\n"
    "cherry-picking its commits (`git cherry-pick main..<branch>`), or rebase it onto main and\n"
    "fast-forward (`git merge --ff-only <branch>`). Abort this one with `git merge --abort`."
)


def in_sandbox(env: Mapping[str, str], folder: Path = SANDBOX_FOLDER) -> bool:
    return bool(env.get(SANDBOX_ENV)) or folder.is_dir()


def merging(merge_head_path: Path) -> bool:
    """Whether the commit being written concludes a merge: git leaves MERGE_HEAD until it does."""
    return merge_head_path.exists()


def merge_head() -> Path:
    out = subprocess.run(["git", "rev-parse", "--git-path", "MERGE_HEAD"],
                         capture_output=True, text=True, check=True).stdout.strip()
    return Path(out)


def main(argv: list[str]) -> int:
    if len(argv) != 2 or argv[1] not in ("merge", "commit"):
        print(__doc__, file=sys.stderr)
        return 2
    if not in_sandbox(os.environ):
        return 0
    if argv[1] == "commit" and not merging(merge_head()):
        return 0
    print(REFUSAL, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
