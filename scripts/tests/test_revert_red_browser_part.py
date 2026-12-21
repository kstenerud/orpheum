# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests that revert-red's code part takes no browser run, leaving a file its cheap runs did not
# ABOUTME: notice to the browser part, which then takes only that run (the owner, 2026-10-17).
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_revert_red as rr  # noqa: E402
import revert_red_report as report  # noqa: E402
import revert_red_reruns as reruns  # noqa: E402
from gitrepo import Repo  # noqa: E402

CODE = "web/apps/web/src/a.ts"
# A run the probe takes for the browser tier's, by the word in its command, and one it does not. A run
# that notices fails only while the file is reverted: one that fails on HEAD too says nothing (A45).
CHEAP_PASSES = rr.Attempt(["true"], "")
NOTICES = f"! grep -q 'a = 1' {CODE}"
BROWSER_FAILS = rr.Attempt(["sh", "-c", NOTICES, "browser-tier"], ", found by the browser tier")
CHEAP_FAILS = rr.Attempt(["sh", "-c", NOTICES], "")


class BrowserPart(unittest.TestCase):
    def setUp(self):
        self.repo = Repo({CODE: "export const a = 1;\n"})
        self.base = self.repo.commit("chore: base")
        self.repo.commit("fix(web): a is two\n\nIt was one.", {CODE: "export const a = 2;\n"})

    def outcome(self, browser: str, attempts: list[rr.Attempt]) -> rr.Outcome:
        with self.repo.cwd(), mock.patch.object(rr, "attempts_for", return_value=attempts):
            return rr.probe(str(self.repo.root), self.base, "HEAD", rr.Change(CODE, "M"), 60, browser)

    def test_the_code_part_leaves_the_browser_run_owed_and_fails_nothing(self):
        outcome = self.outcome(rr.BROWSER_DEFERRED, [CHEAP_PASSES, BROWSER_FAILS])
        self.assertEqual(outcome.verdict, "BROWSER_OWED")
        self.assertFalse(outcome.is_failure)
        self.assertIn("Left to the browser tier", rr.report([outcome]))

    def test_a_cheap_red_settles_it_in_the_code_part(self):
        self.assertEqual(self.outcome(rr.BROWSER_DEFERRED, [CHEAP_FAILS, BROWSER_FAILS]).verdict, "RED_TEST")

    def test_the_browser_part_takes_the_browser_run_alone(self):
        outcome = self.outcome(rr.BROWSER_ONLY, [CHEAP_FAILS, BROWSER_FAILS])
        self.assertEqual((outcome.verdict, outcome.detail),
                         ("RED_TEST", "a test fails when it is reverted, found by the browser tier"))

    def test_a_run_by_hand_takes_every_run_in_turn(self):
        self.assertEqual(self.outcome(rr.BROWSER_INLINE, [CHEAP_PASSES, BROWSER_FAILS]).verdict, "RED_TEST")

    def test_a_change_of_types_alone_takes_no_browser_run_as_the_browser_runs_the_same_javascript(self):
        self.repo.commit("fix(web): a is typed\n\nIt was not.", {CODE: "export const a: number = 2;\n"})
        with self.repo.cwd(), mock.patch.object(rr, "attempts_for", return_value=[CHEAP_PASSES, BROWSER_FAILS]):
            outcome = rr.probe(str(self.repo.root), "HEAD~1", "HEAD", rr.Change(CODE, "M"), 60, rr.BROWSER_DEFERRED)
        self.assertEqual(outcome.verdict, "GREEN")



class ClaimedBrowserRun(unittest.TestCase):
    def setUp(self):
        self.repo = Repo({CODE: "export const a = 1;\n"})
        self.base = self.repo.commit("chore: base")

    def outcome(self) -> rr.Outcome:
        with self.repo.cwd(), mock.patch.object(rr, "attempts_for", return_value=[CHEAP_PASSES, BROWSER_FAILS]):
            return rr.probe(str(self.repo.root), self.base, "HEAD", rr.Change(CODE, "M"), 60, rr.BROWSER_DEFERRED)

    def test_a_claimed_file_owes_no_browser_run_since_none_could_change_its_verdict(self):
        self.repo.commit(f"refactor(web): a is two\n\nOne name for it.\n\nRefactor-Only: {CODE} — renamed",
                         {CODE: "export const a = 2;\n"})
        self.assertEqual(self.outcome().verdict, "CLAIMED")

    def test_an_unclaimed_file_still_owes_it(self):
        self.repo.commit("fix(web): a is two\n\nIt was one.", {CODE: "export const a = 2;\n"})
        self.assertEqual(self.outcome().verdict, "BROWSER_OWED")


    def test_a_claimed_file_takes_its_cheap_runs_alone_whose_red_still_shows_it_covered(self):
        # The test-regime audit of 2026-10-31, R1: a claimed file's wide and browser runs, which
        # decide nothing for it, took 1640 s of one check-pr's probing.
        self.repo.commit(f"refactor(web): a is two\n\nOne name for it.\n\nRefactor-Only: {CODE} — renamed",
                         {CODE: "export const a = 2;\n"})
        wide = rr.Attempt(["sh", "-c", NOTICES], rr.WIDE_LABEL)
        for browser in (rr.BROWSER_INLINE, rr.BROWSER_DEFERRED):
            with self.repo.cwd(), mock.patch.object(rr, "attempts_for", return_value=[CHEAP_PASSES, wide, BROWSER_FAILS]):
                outcome = rr.probe(str(self.repo.root), self.base, "HEAD", rr.Change(CODE, "M"), 60, browser)
            self.assertEqual(outcome.verdict, "CLAIMED", browser)
        with self.repo.cwd(), mock.patch.object(rr, "attempts_for", return_value=[CHEAP_FAILS, BROWSER_FAILS]):
            outcome = rr.probe(str(self.repo.root), self.base, "HEAD", rr.Change(CODE, "M"), 60, rr.BROWSER_INLINE)
        self.assertEqual(outcome.verdict, "RED_TEST", "a cheap red still shows it covered")
        with self.repo.cwd(), mock.patch.object(rr, "attempts_for", return_value=[CHEAP_PASSES, wide]), \
                mock.patch.object(rr, "TRUST_RECORD", False):
            outcome = rr.probe(str(self.repo.root), self.base, "HEAD", rr.Change(CODE, "M"), 60, rr.BROWSER_INLINE)
        self.assertEqual(outcome.verdict, "RED_TEST", "the nightly run probes it whole")

    def test_a_claimed_files_cheap_green_is_kept_and_a_whole_probe_never_takes_it(self):
        # check-pr, 2026-12-20: seven claimed files' cheap runs, green on code that had not changed,
        # took 262 s of a run (the owner, 2026-12-21, agreed to the audit's proposal D).
        self.repo.commit(f"refactor(web): a is two\n\nOne name for it.\n\nRefactor-Only: {CODE} — renamed",
                         {CODE: "export const a = 2;\n"})
        ran = self.repo.root.parent / f"{self.repo.root.name}-ran"
        self.addCleanup(ran.unlink, missing_ok=True)
        noting = rr.Attempt(["sh", "-c", f"echo x >> {ran}"], "")

        def probe(cheap: bool) -> tuple[str, bool]:
            ran.unlink(missing_ok=True)
            with self.repo.cwd(), mock.patch.object(rr, "attempts_for", return_value=[noting]), \
                    mock.patch.object(rr.known_red, "dirs_read", return_value=["web"]):
                outcome = (rr.probe(str(self.repo.root), self.base, "HEAD", rr.Change(CODE, "M"), 60,
                                    rr.BROWSER_DEFERRED) if cheap else
                           rr.probe_unclaimed(str(self.repo.root), self.base, "HEAD", rr.Change(CODE, "M"), 60,
                                              rr.BROWSER_DEFERRED))
            return outcome.verdict, ran.exists()

        self.assertEqual(probe(cheap=True), ("CLAIMED", True))
        self.assertEqual(probe(cheap=True), ("CLAIMED", False), "the same code: its cheap green is kept")
        self.assertEqual(probe(cheap=False), ("GREEN", True), "a whole probe takes no cheap green")

    def test_a_claimed_file_takes_no_run_of_every_test_that_reaches_it(self):
        # check-pr, 2026-12-06: a loader's file, claimed Refactor-Only, took `vitest related` in jsdom
        # (142 s) and in the browsers (218 s), and was the whole step's critical path (378 s of 380).
        self.repo.commit(f"refactor(web): a is two\n\nOne name for it.\n\nRefactor-Only: {CODE} — renamed",
                         {CODE: "export const a = 2;\n"})
        related = rr.Attempt(["sh", "-c", NOTICES, "related"], "")
        in_browsers = rr.Attempt(["sh", "-c", NOTICES, "related"], ", found by the browser-mode tests")
        with self.repo.cwd(), mock.patch.object(rr, "attempts_for", return_value=[CHEAP_PASSES, related, in_browsers]):
            outcome = rr.probe(str(self.repo.root), self.base, "HEAD", rr.Change(CODE, "M"), 60, rr.BROWSER_INLINE)
        self.assertEqual(outcome.verdict, "CLAIMED")
        self.assertTrue(rr.follows_every_import(rr.Attempt([*rr.BROWSER_MODE_RELATED, "a.ts"], "")))
        self.assertFalse(rr.follows_every_import(rr.Attempt([*rr.VITEST_RUN, "a.test.ts"], "")))


class OwedRecord(unittest.TestCase):
    def test_a_targeted_code_run_replaces_only_the_rows_it_probed(self):
        repo = Repo({"a": "1\n"})
        repo.commit("chore: a")
        with repo.cwd():
            reruns.owe_browser("b1", ["x.ts", "y.ts"], ["x.ts", "y.ts"])
            reruns.owe_browser("b1", ["y.ts", "z.ts"], ["z.ts"])
            self.assertEqual(reruns.owed_browser("b1"), frozenset({"x.ts", "z.ts"}))
            self.assertEqual(reruns.owed_browser("another base"), frozenset())
            reruns.owe_browser("b2", ["w.ts"], ["w.ts"])
            self.assertEqual(reruns.owed_browser("b2"), frozenset({"w.ts"}))



class OwedReport(unittest.TestCase):
    # The browser tier's halving adds what its run found after a claimed detail, past its owed list;
    # the report names the VQ items alone (a check-pr-failed crashed on "201 (a browser run ...)").
    def test_the_owed_items_are_read_past_what_the_browser_tier_adds(self):
        detail = (f"Verified-By: VQ201{report.OWED}VQ199, VQ201 (a browser run with it and others reverted "
                  "turned nothing red)")
        lines = report.owed_report([rr.Outcome("web/a.css", "CLAIMED", detail)])
        self.assertEqual(lines[1:], ["  VQ199: web/a.css", "  VQ201: web/a.css"])

if __name__ == "__main__":
    unittest.main()
