# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests that a red a probe keeps is told the files its revert undid, so the web's type check
# ABOUTME: red is kept by what uses them (revert_red_known.type_check_red_read), not the whole client.
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_revert_red as rr  # noqa: E402
from gitrepo import Repo  # noqa: E402


class KeptRed(unittest.TestCase):
    CODE = "internal/a/a.go"

    def test_a_kept_red_names_the_files_its_revert_undid(self):
        repo = Repo({self.CODE: "package a\n\nconst wait = true\n"})
        base = repo.commit("chore: base")
        repo.commit("fix(a): stop waiting\n\nIt waited.", {self.CODE: "package a\n\nconst wait = false\n"})
        red = [rr.Attempt(["sh", "-c", "exit 1"], "", compile_only=True)]
        with repo.cwd(), mock.patch.object(rr, "attempts_for", return_value=red), \
                mock.patch.object(rr, "runs_clean", return_value=True), \
                mock.patch.object(rr, "red_is_kept", return_value=True), \
                mock.patch.object(rr.known_red, "remember") as remember, \
                mock.patch.object(rr.known_red, "remember_failed"):
            outcome = rr.probe_unclaimed(str(repo.root), base, "HEAD", rr.Change(self.CODE, "M"), timeout=60)
        self.assertEqual(outcome.verdict, "RED_BUILD")
        remember.assert_called_once()
        self.assertEqual(remember.call_args.kwargs["reverted"], [self.CODE])


if __name__ == "__main__":
    unittest.main()
