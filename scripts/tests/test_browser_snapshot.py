# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the background browser steps' own tree: it holds exactly the tree the quick part
# ABOUTME: passed on, uncommitted changes too, and an edit in the working tree since leaves it as it is.
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import browser_snapshot  # noqa: E402
from gitrepo import Repo  # noqa: E402


def tree_id(repo: Repo) -> str:
    """The tree `git add -A` would record, as check_stamp.working_tree_id builds it."""
    with tempfile.TemporaryDirectory() as scratch:
        env = {**os.environ, "GIT_INDEX_FILE": str(Path(scratch) / "index")}
        subprocess.run(["git", "add", "-A"], cwd=repo.root, env=env, check=True)
        return subprocess.run(["git", "write-tree"], cwd=repo.root, env=env, capture_output=True, text=True,
                              check=True).stdout.strip()


def files(root: Path) -> dict[str, str]:
    return {str(p.relative_to(root)): p.read_text() for p in sorted(root.rglob("*"))
            if p.is_file() and ".git" not in p.relative_to(root).parts and p.name != ".git"}


class ItsOwnTree(unittest.TestCase):
    def test_it_holds_the_tree_the_quick_part_passed_on_and_an_edit_since_leaves_it_be(self):
        # An edit made while the browser steps ran voided them, and the next turn's end ran the whole
        # of make check, 23 minutes once (the owner, 2027-01-01, D916).
        repo = Repo({"a.txt": "committed\n", "b.txt": "committed\n"})
        head = repo.commit("first")
        repo.write({"a.txt": "edited\n", "new.txt": "untracked\n", "b.txt": None})
        passed_on = tree_id(repo)
        own = browser_snapshot.set_up(repo.root, passed_on)
        self.assertEqual(files(own), {"a.txt": "edited\n", "new.txt": "untracked\n"})
        self.assertEqual(subprocess.run(["git", "rev-parse", "HEAD"], cwd=own, capture_output=True, text=True,
                                        check=True).stdout.strip(), head, "HEAD stays HEAD")
        begun = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-path", "orpheum-check-begun"],
                               cwd=own, capture_output=True, text=True, check=True).stdout.strip()
        self.assertEqual(Path(begun).read_text().strip(), passed_on, "its closing stamp records its own pass")
        repo.write({"a.txt": "the next turn's edit\n"})
        self.assertEqual(files(own)["a.txt"], "edited\n")
        self.assertEqual(repo.git("status", "--porcelain"), "M a.txt\n D b.txt\n?? new.txt", "the working tree is left as it was")

        again = browser_snapshot.set_up(repo.root, tree_id(repo))
        self.assertEqual(again, own, "kept, so its caches are found again")
        self.assertEqual(files(own), {"a.txt": "the next turn's edit\n", "new.txt": "untracked\n"})

    def test_a_tree_git_does_not_hold_is_no_snapshot(self):
        repo = Repo({"a.txt": "committed\n"})
        repo.commit("first")
        with self.assertRaises(browser_snapshot.NoSnapshot):
            browser_snapshot.set_up(repo.root, "0" * 40)


if __name__ == "__main__":
    unittest.main()
