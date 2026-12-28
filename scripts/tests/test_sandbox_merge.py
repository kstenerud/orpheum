# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the sandbox's merge refusal: git's own hooks refuse a merge commit, clean or
# ABOUTME: concluded after a conflict, where yoloAI runs, and let a fast-forward and a plain commit by.
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import sandbox_merge  # noqa: E402

# Git reads only what a test names: the clone's hooks folder, no one's own config.
HERMETIC = {"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1", "LC_ALL": "C.UTF-8",
            "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.invalid",
            "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.invalid"}


class InSandbox(unittest.TestCase):
    def test_the_environment_or_the_folder_says_a_sandbox(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            absent = Path(tmp) / "none"
            self.assertFalse(sandbox_merge.in_sandbox({}, absent))
            self.assertTrue(sandbox_merge.in_sandbox({"YOLOAI_DIR": "/yoloai"}, absent))
            # A sandbox restarted can lose its environment; its folder stays.
            self.assertTrue(sandbox_merge.in_sandbox({}, Path(tmp)))
            self.assertFalse(sandbox_merge.in_sandbox({"YOLOAI_DIR": ""}, absent))


class TheHooks(unittest.TestCase):
    """The real hooks, in a repository of the test's own, told it is a sandbox by the environment."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name)
        hooks = self.repo / ".hooks"
        hooks.mkdir()
        # pre-merge-commit alone, and the sandbox line of commit-msg alone: the message lint is not
        # what these tests are about, and a merge's own subject would fail it.
        (hooks / "pre-merge-commit").symlink_to(ROOT / ".githooks" / "pre-merge-commit")
        line = next(x for x in (ROOT / ".githooks" / "commit-msg").read_text().splitlines()
                    if "sandbox_merge.py" in x)
        msg = hooks / "commit-msg"
        msg.write_text(f"#!/usr/bin/env bash\nset -euo pipefail\n{line}\n")
        msg.chmod(0o755)
        (self.repo / "scripts").symlink_to(ROOT / "scripts")
        self.env = {**os.environ, **HERMETIC, "YOLOAI_DIR": "/yoloai"}
        self.git("init", "-q", "-b", "main")
        self.git("config", "core.hooksPath", ".hooks")
        self.commit_file("a", "one")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def git(self, *args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
        return subprocess.run(["git", *args], cwd=self.repo, env=self.env, capture_output=True,
                              text=True, check=check)

    def commit_file(self, name: str, text: str) -> None:
        (self.repo / name).write_text(text)
        self.git("add", name)
        self.git("commit", "-q", "-m", f"add {name}")

    def branch_beside_main(self, name: str, text: str) -> None:
        self.git("checkout", "-q", "-b", "side")
        self.commit_file(name, text)
        self.git("checkout", "-q", "main")

    def parents_of_head(self) -> int:
        return len(self.git("rev-list", "--parents", "-n", "1", "HEAD").stdout.split()) - 1

    def test_a_clean_merge_commit_is_refused(self) -> None:
        self.branch_beside_main("b", "side")
        self.commit_file("c", "main")
        run = self.git("merge", "--no-edit", "side", check=False)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("A154", run.stderr)
        self.assertEqual(self.parents_of_head(), 1)

    def test_a_merge_concluded_after_a_conflict_is_refused(self) -> None:
        self.branch_beside_main("a", "side")
        self.commit_file("a", "main")
        self.assertNotEqual(self.git("merge", "--no-edit", "side", check=False).returncode, 0)
        (self.repo / "a").write_text("resolved")
        self.git("add", "a")
        run = self.git("commit", "--no-edit", check=False)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("A154", run.stderr)
        self.assertEqual(self.parents_of_head(), 1)

    def test_a_fast_forward_and_a_plain_commit_pass(self) -> None:
        self.branch_beside_main("b", "side")
        self.git("merge", "--ff-only", "side")
        self.commit_file("c", "main")
        self.assertEqual(self.parents_of_head(), 1)
        self.assertEqual(self.git("log", "--format=%s", "-n", "1").stdout.strip(), "add c")


if __name__ == "__main__":
    unittest.main()
