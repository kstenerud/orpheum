# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for in_dev_image.py: a target runs at once in the development image, and otherwise
# ABOUTME: through the main checkout's ./dev in the same directory, a worktree inside it included.
import os
import signal
import subprocess
import sys
import threading
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import in_dev_image  # noqa: E402
from gitrepo import Repo  # noqa: E402

MAIN = Path("/home/karl/orpheum")


class Command(unittest.TestCase):
    def test_in_the_image_make_runs_at_once(self):
        self.assertEqual(
            in_dev_image.command(["test-acceptance-home-here", "BASE=abc"], MAIN, {"ORPHEUM_IN_DEV_IMAGE": "1"}, MAIN),
            ["make", "--no-print-directory", "test-acceptance-home-here", "BASE=abc"])

    # check-pr ran the acceptance on the host, where it failed asking to be run through ./dev by hand
    # (2026-10-23); its tree is a worktree inside the main checkout, which the main ./dev mounts.
    def test_outside_it_the_main_checkouts_dev_runs_it_in_this_directory(self):
        tree = MAIN / ".git" / "check-pr" / "tree"
        self.assertEqual(
            in_dev_image.command(["test-acceptance-here"], tree, {}, MAIN),
            [str(MAIN / "dev"), "--gate", "sh", "-c", in_dev_image.IN_DIRECTORY, "sh", str(tree), "test-acceptance-here"])

    def test_a_directory_outside_the_main_checkout_is_refused(self):
        with self.assertRaises(SystemExit):
            in_dev_image.command(["test-acceptance-here"], Path("/tmp/elsewhere"), {}, MAIN)

    def test_the_main_checkout_is_found_from_it_and_from_a_worktree_of_it(self):
        # It once compared against this file's own checkout, which failed in every agent's worktree
        # under .claude/worktrees/ (2026-10-26): a worktree's main checkout is the repository's.
        repo = Repo({"a.txt": "a\n"})
        repo.commit("chore: base")
        worktree = Path(tempfile.mkdtemp()) / "tree"
        subprocess.run(["git", "worktree", "add", "-q", "--detach", str(worktree)], cwd=repo.root, check=True)
        (repo.root / "sub").mkdir()
        self.assertEqual(in_dev_image.main_checkout(repo.root / "sub").resolve(), repo.root.resolve())
        self.assertEqual(in_dev_image.main_checkout(worktree).resolve(), repo.root.resolve())


class RunForwarding(unittest.TestCase):
    # It became the run (execvp) until gate_carry had to keep the records after it: its status is
    # still the run's, a signal's as a shell gives it.
    def test_the_status_is_the_runs(self):
        self.assertEqual(in_dev_image.run_forwarding(["sh", "-c", "exit 3"]), 3)
        self.assertEqual(in_dev_image.run_forwarding(["sh", "-c", "kill -TERM $$"]), 143)

    def test_a_terminate_sent_to_it_is_passed_on(self):
        started = Path(tempfile.mkdtemp()) / "started"
        run = ["sh", "-c", f"trap 'exit 7' TERM; touch {started}; while :; do sleep 0.05; done"]
        # A daemon, giving up after 10 s: where the run never starts (run_forwarding gone), a thread
        # that waited on forever kept the tests from ending, and revert-red's probe ran out its 900 s
        # unable to tell (check-pr, 2026-12-23).
        def terminate():
            for _ in range(1000):
                if started.exists():
                    os.kill(os.getpid(), signal.SIGTERM)
                    return
                threading.Event().wait(0.01)
        threading.Thread(target=terminate, daemon=True).start()
        self.assertEqual(in_dev_image.run_forwarding(run), 7)


if __name__ == "__main__":
    unittest.main()
