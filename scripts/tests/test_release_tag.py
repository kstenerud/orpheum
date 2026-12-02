# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for release_tag.py: a release's tag is refused until check-pr closed the batch at
# ABOUTME: the commit and the cross-release test passed on its tree, and says what it passed against.
import os
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import branch_base  # noqa: E402
import release_tag  # noqa: E402

from gitrepo import GIT_ENV, Repo  # noqa: E402


class ReleaseTag(unittest.TestCase):
    def setUp(self):
        self.repo = Repo({"a.txt": "one\n", "discovery/doc.go": "package discovery\n"})
        self.head = self.repo.commit("first")
        self.connect = Repo({})
        self.pin_connect()
        identity = mock.patch.dict(
            os.environ, {**GIT_ENV, release_tag.CONNECT_DIR_VARIABLE: str(self.connect.root)})
        identity.start()
        self.addCleanup(identity.stop)

    def pin_connect(self) -> None:
        """orpheum-connect commits a pin of the repository's discovery/ as it stands at HEAD."""
        tree = self.repo.git("rev-parse", "HEAD:discovery")
        self.connect.commit("pin", {"ORPHEUM_PIN": f"commit {self.head}\ndiscovery {tree}\n"})

    def refusal(self, version: str = "v1.2.3", message: str = "The batch.\n") -> str:
        with self.repo.cwd(), self.assertRaises(release_tag.Refused) as refused:
            release_tag.tag(version, message)
        self.assertEqual(self.repo.git("tag", "--list"), "", "a refused tag was made")
        return str(refused.exception)

    def close_the_batch(self) -> None:
        with self.repo.cwd():
            branch_base.mark_checked("HEAD")

    def pass_cross_release(self) -> None:
        with self.repo.cwd():
            release_tag.record_pass(["v1.2.2", "v1.2.1"])

    def test_a_commit_that_passed_both_is_tagged_saying_what_it_passed_against(self):
        self.close_the_batch()
        self.pass_cross_release()
        with self.repo.cwd():
            release_tag.tag("v1.2.3", "The batch.\n")
        self.assertEqual(self.repo.git("rev-parse", "v1.2.3^{commit}"), self.head)
        self.assertEqual(self.repo.git("cat-file", "-t", "v1.2.3"), "tag", "the tag is annotated")
        message = self.repo.git("tag", "--list", "--format=%(contents)", "v1.2.3")
        beside = self.connect.git("rev-parse", "HEAD^{tree}")
        self.assertEqual(message, "The batch.\n\nCross-release: passed against v1.2.2 v1.2.1\n"
                                  f"Connect: tree {beside}")

    def test_a_commit_check_pr_did_not_pass_is_refused(self):
        self.pass_cross_release()
        self.assertIn("make check-pr", self.refusal())

    def test_a_commit_made_after_check_pr_passed_is_refused(self):
        self.close_the_batch()
        self.repo.commit("second", {"a.txt": "two\n"})
        self.pass_cross_release()
        self.assertIn("make check-pr", self.refusal())

    def test_a_commit_the_cross_release_test_did_not_pass_is_refused(self):
        self.close_the_batch()
        self.assertIn("make test-cross-release", self.refusal())

    def test_a_pass_on_another_tree_is_refused(self):
        self.pass_cross_release()
        self.repo.commit("second", {"a.txt": "two\n"})
        self.close_the_batch()
        self.assertIn("another tree", self.refusal())

    def test_a_pass_holds_for_the_same_tree_under_another_commit(self):
        self.pass_cross_release()
        with self.repo.cwd(), mock.patch.dict(os.environ, GIT_ENV):
            self.repo.git("commit", "-q", "--amend", "-m", "first, as another clone names it")
        self.close_the_batch()
        with self.repo.cwd():
            release_tag.tag("v1.2.3", "The batch.\n")
        self.assertEqual(self.repo.git("tag", "--list"), "v1.2.3")

    def test_a_working_tree_with_changes_is_refused_and_records_no_pass(self):
        self.close_the_batch()
        self.pass_cross_release()
        self.repo.write({"a.txt": "changed\n"})
        self.assertIn("a.txt", self.refusal())
        with self.repo.cwd(), self.assertRaises(release_tag.Refused):
            release_tag.record_pass(["v1.2.2"])

    def test_a_name_that_is_no_version_an_existing_tag_and_an_empty_message_are_refused(self):
        self.close_the_batch()
        self.pass_cross_release()
        self.assertIn("not a release's version", self.refusal(version="staging"))
        self.assertIn("empty", self.refusal(message=" \n"))
        with self.repo.cwd():
            release_tag.tag("v1.2.3", "The batch.\n")
            with self.assertRaises(release_tag.Refused) as refused:
                release_tag.tag("v1.2.3", "Again.\n")
        self.assertIn("already a tag", str(refused.exception))

    def test_a_discovery_orpheum_connect_does_not_pin_is_refused_until_the_pin_is_committed(self):
        self.repo.commit("second", {"discovery/doc.go": "package discovery // more\n"})
        self.close_the_batch()
        self.pass_cross_release()
        self.assertIn("orpheum-connect pins another discovery/ tree", self.refusal())
        tree = self.repo.git("rev-parse", "HEAD:discovery")
        self.connect.write({"ORPHEUM_PIN": f"commit x\ndiscovery {tree}\n"})
        self.assertIn("make pin", self.refusal(), "a pin not committed is not the owner's to take")
        self.pin_connect()
        with self.repo.cwd():
            release_tag.tag("v1.2.3", "The batch.\n")

    def test_no_orpheum_connect_checkout_is_refused(self):
        self.close_the_batch()
        self.pass_cross_release()
        with mock.patch.dict(os.environ, {release_tag.CONNECT_DIR_VARIABLE: str(self.repo.root / "none")}):
            self.assertIn("orpheum-connect's pin cannot be read", self.refusal())

    def test_a_pass_against_no_release_is_not_recorded(self):
        with self.repo.cwd(), self.assertRaises(release_tag.Refused):
            release_tag.record_pass([])
        self.close_the_batch()
        self.assertIn("make test-cross-release", self.refusal())


if __name__ == "__main__":
    unittest.main()
