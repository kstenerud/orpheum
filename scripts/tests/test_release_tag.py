# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for release_tag.py: a release's tag is refused until check-pr closed the batch at
# ABOUTME: the commit and the cross-release test passed on its tree, and says what it passed against.
import json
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

    def release_with_cache(self, version: str, schema: str) -> str:
        """Commits the cache's schema, tags the commit as a release and returns the tag's message."""
        self.head = self.repo.commit(version, {release_tag.CACHE_SCHEMA: schema})
        self.pin_connect()
        self.close_the_batch()
        self.pass_cross_release()
        with self.repo.cwd():
            release_tag.tag(version, "The batch.\n")
        return self.repo.git("tag", "--list", "--format=%(contents)", version)

    def test_a_release_says_which_parts_of_the_cache_it_discards(self):
        parts = ("-- cache part work version 1\n-- cache part chunks version 1, discarded with it: work\n"
                 "-- cache part pictures version 1\n")
        first = self.release_with_cache("v1.2.3", parts)
        self.assertNotIn("Cache:", first, "no release before it to compare with")
        kept = self.release_with_cache("v1.2.4", parts + "-- a comment\n")
        self.assertIn("\n\nCache: kept\nCross-release:", kept)
        pictures = self.release_with_cache("v1.2.5", parts.replace("pictures version 1", "pictures version 2"))
        self.assertIn("\nCache: discards pictures\n", pictures)
        chunks = self.release_with_cache(
            "v1.2.6", parts.replace("pictures version 1", "pictures version 2").replace(
                "chunks version 1", "chunks version 2"))
        self.assertIn("\nCache: discards chunks, work\n", chunks, "work goes with chunks")

    def release_with_raises(self, version: str, kinds: dict) -> str:
        """Commits the raises, tags the commit as a release and returns the tag's message."""
        self.head = self.repo.commit(version, {release_tag.RAISES: json.dumps({"kinds": kinds})})
        self.pin_connect()
        self.close_the_batch()
        self.pass_cross_release()
        with self.repo.cwd():
            release_tag.tag(version, "The batch.\n")
        return self.repo.git("tag", "--list", "--format=%(contents)", version)

    def test_a_release_says_what_each_raise_redoes_and_for_which_files(self):
        first = {"version": 1, "why": "the first"}
        pictures = {"what": "the scrub bar's pictures", "of": "file", "raises": [first]}
        self.assertNotIn("Redoes:", self.release_with_raises("v1.2.3", {"trickplay": pictures}),
                         "no release before it to compare with")
        stills = {"what": "a film's still", "of": "file", "raises": [first, {"version": 2, "why": "new"}]}
        counted = self.release_with_raises("v1.2.4", {"trickplay": pictures, "frameStill": stills})
        self.assertIn("\n\nRedoes: nothing\nCross-release:", counted,
                      "work a release first counts is not made again")
        interlaced = {"version": 2, "why": "interlaced pictures are drawn whole", "concerns": [
            {"facts": {"picture.video.fieldOrder": ["tt", "bb"], "format.formatNames": ["mpegts"]}},
            {"facts": {"picture.codec": ["vc1"]}}]}
        every = {"version": 3, "why": "the pictures are sharper"}
        raised = self.release_with_raises("v1.2.5", {
            "trickplay": {**pictures, "raises": [first, interlaced, every]}, "frameStill": stills})
        self.assertIn(
            "\nRedoes: the scrub bar's pictures (to version 2), for files whose format.formatNames is "
            "mpegts and whose picture.video.fieldOrder is tt or bb; or files whose picture.codec is "
            "vc1: interlaced pictures are drawn whole\n"
            "Redoes: the scrub bar's pictures (to version 3), for every file: the pictures are "
            "sharper\nCross-release:", raised)
        self.assertNotIn("a film's still", raised, "a kind no raise was added to is not named")

    def test_a_release_after_the_last_schema_kept_whole_adopts_it_and_any_other_discards_all(self):
        parts = "-- cache part work version 1\n-- cache part pictures version 2\n"
        self.release_with_cache("v1.2.3", "-- cache schema version 62\n")
        self.assertIn("\nCache: discards pictures\n", self.release_with_cache("v1.2.4", parts))
        self.release_with_cache("v1.2.5", "-- cache schema version 61\n")
        self.assertIn("\nCache: discards all of it\n", self.release_with_cache("v1.2.6", parts))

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
