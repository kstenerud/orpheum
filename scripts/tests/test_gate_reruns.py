# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the targeted re-runs of the slow branch gates: revert-red's --only and
# ABOUTME: --rerun-failed with its record of failures, and check-pr-failed re-running only the steps
# ABOUTME: that failed; each shown failing on a case built to fail (D190).
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_pr_steps as steps  # noqa: E402
import check_revert_red as rr  # noqa: E402
import last_run  # noqa: E402
import revert_red_reruns as reruns  # noqa: E402
import revert_red_untested as untested  # noqa: E402
from gitrepo import Repo, mock_argv  # noqa: E402

SCRIPTS = Path(__file__).resolve().parent.parent
REPO = SCRIPTS.parent

COVERED, UNCOVERED, EXEMPT = "scripts/a.py", "scripts/b.py", "scripts/c.py"
TEST = "scripts/tests/test_ab.py"
TEST_HEAD = ("import sys\nimport unittest\nsys.path.insert(0, 'scripts')\nimport a\nimport b\n\n\n"
             "class T(unittest.TestCase):\n    def test_ab(self):\n        a.f()\n        b.g()\n")


class RevertRedTargeted(unittest.TestCase):
    """A branch whose fix changed a covered file, an uncovered one, and a refactor another."""

    MAIN = (SCRIPTS / "check_revert_red.py").read_text()

    def setUp(self):
        self.repo = Repo({COVERED: "def f():\n    return 1\n", UNCOVERED: "def g():\n    return 1\n",
                          EXEMPT: "def h():\n    return 1\n", TEST: TEST_HEAD})
        self.base = self.repo.commit("chore: base")
        self.repo.commit("fix(ab): answer two\n\nThey answered one.", {
            # Each a different size from its base: a probe tree's Python caches bytecode by size and
            # time, and a same-sized restore within the second would run the stale copy.
            COVERED: "def f():\n    return 20\n", UNCOVERED: "def g():\n    return 200\n",
            TEST: TEST_HEAD + "        assert a.f() == 20\n"})
        self.repo.commit("refactor(c): tidy\n\nIt was untidy.", {EXEMPT: "def h():\n    return 1 + 0\n"})

    def gate(self, *args: str, base: str | None = None) -> tuple[int, str]:
        argv = ["check_revert_red.py", "--base", base or self.base, "--jobs", "1", *args]
        with self.repo.cwd() as out, mock_argv(argv):
            status = rr.main()
        return status, out.getvalue()

    def recorded(self) -> list[str]:
        with self.repo.cwd():
            return reruns.recorded_failures(self.repo.git("rev-parse", self.base))[0]

    def test_only_probes_the_paths_it_names_and_says_why_it_skips_one(self):
        status, out = self.gate("--only", COVERED, EXEMPT)
        self.assertEqual(status, 0, out)
        self.assertIn(f"{COVERED}  — a test fails", out)
        self.assertIn("Reverted 1 of the 2 file(s) named.", out)
        self.assertNotIn("exempt by commit type", out, "the branch's count, not the named files'")
        self.assertNotIn(UNCOVERED, out)
        self.assertIn(f"Not probed: {EXEMPT}  — exempt: only refactor commits touched it", out)
        self.assertIn("still required before the branch is done", out)
        status, out = self.gate("--only", UNCOVERED)
        self.assertEqual(status, 1, out)
        self.assertIn(f"{UNCOVERED}  — every test still passes", out)

    def test_only_a_path_the_branch_did_not_change_fails_rather_than_passing_unprobed(self):
        status, out = self.gate("--only", "scripts/nope.py")
        self.assertEqual(status, 1, out)
        self.assertIn("Not probed: scripts/nope.py  — not changed in", out)

    def test_every_run_records_its_failures_and_a_rerun_probes_exactly_those(self):
        status, out = self.gate()
        self.assertEqual(status, 1, out)
        self.assertEqual(self.recorded(), [UNCOVERED])
        status, out = self.gate("--only", COVERED)
        self.assertEqual(status, 0, out)
        self.assertEqual(self.recorded(), [UNCOVERED], "a targeted run forgot a failure it did not probe")

        status, out = self.gate("--rerun-failed")
        self.assertEqual(status, 1, out)
        self.assertIn("Re-running the 1 file(s)", out)
        self.assertIn(UNCOVERED, out)
        self.assertNotIn(COVERED, out)

        # The fix is a new commit: the head moved, the base did not.
        self.repo.commit("test(b): cover g", {TEST: TEST_HEAD + "        assert a.f() == 20\n"
                                                             "        assert b.g() == 200\n"})
        status, out = self.gate("--rerun-failed")
        self.assertEqual(status, 0, out)
        self.assertEqual(self.recorded(), [])
        status, out = self.gate("--rerun-failed")
        self.assertEqual((status, "failed on nothing" in out), (0, True), out)

    def untested_standing(self) -> tuple[list[str], list[str]]:
        """The files the probes' record holds as untested, and those of them that stand at HEAD."""
        with self.repo.cwd():
            base, head = self.repo.git("rev-parse", self.base), self.repo.git("rev-parse", "HEAD")
            return sorted(reruns.untested(base)), sorted(untested.standing(base, head))

    def test_a_probe_keeps_the_file_it_found_untested_which_stands_until_something_its_runs_read_changes(self):
        """D717 §1: what a probe found is read at check-pr's start, and can fail a file, never pass one."""
        self.gate("--only", UNCOVERED)
        self.assertEqual(self.untested_standing(), ([UNCOVERED], [UNCOVERED]))
        with self.repo.cwd() as out, mock_argv(["revert_red_untested.py", "--base", self.base]):
            status = untested.main()
        self.assertEqual(status, 1, out.getvalue())
        self.assertIn(f"  {UNCOVERED}  — every test still passes", out.getvalue())
        self.gate("--only", COVERED)
        self.assertEqual(self.untested_standing()[0], [UNCOVERED], "a file probed red forgot another's find")

        self.repo.commit("docs: a note", {"docs/note.md": "A note.\n"})
        self.assertEqual(self.untested_standing()[1], [UNCOVERED], "nothing its runs read changed")
        self.repo.commit("test(b): cover g", {TEST: TEST_HEAD + "        assert a.f() == 20\n"
                                                             "        assert b.g() == 200\n"})
        self.assertEqual(self.untested_standing(), ([UNCOVERED], []), "its tests changed: revert-red's to say")
        with self.repo.cwd() as out, mock_argv(["revert_red_untested.py", "--base", self.base]):
            self.assertEqual(untested.main(), 0, out.getvalue())
        self.gate("--only", UNCOVERED)
        self.assertEqual(self.untested_standing(), ([], []), "probed red, it is forgotten")

    def test_a_file_a_trailer_claims_since_its_probe_no_longer_stands(self):
        self.gate("--only", UNCOVERED)
        self.repo.commit(f"docs: a claim\n\nRefactor-Only: {UNCOVERED} — it only moved", {"docs/note.md": "A note.\n"})
        with self.repo.cwd():
            self.assertIsNotNone(rr.claimed(".", self.repo.git("rev-parse", self.base), "HEAD", UNCOVERED))
        self.assertEqual(self.untested_standing(), ([UNCOVERED], []))

    def test_a_check_of_one_commit_leaves_the_batchs_untested_files_and_the_background_probe_keeps_them(self):
        base = self.repo.git("rev-parse", self.base)
        found = mock.Mock(path=UNCOVERED, verdict="GREEN", detail="every test still passes")
        kept = {name: getattr(reruns, name) for name in ("begin", "finish", "owe_browser", "noted")}
        with self.repo.cwd(), mock.patch.multiple(reruns, **kept):
            reruns.leave_unrecorded(is_untested_kept=False)
            self.assertIs(reruns.noted(base, "h", found), found)
            self.assertEqual(reruns.untested(base), {})
        with self.repo.cwd(), mock.patch.multiple(reruns, **kept):
            reruns.leave_unrecorded(is_untested_kept=True)
            self.assertIs(reruns.noted(base, "h", found), found)
            reruns.finish(base, "h", [UNCOVERED], [UNCOVERED], targeted=False)
            self.assertEqual(reruns.untested(base), {UNCOVERED: {"detail": "every test still passes", "head": "h"}})
            self.assertIsNone(last_run.read(reruns.GATE, reruns.NAME), "its failures are check-pr's to record")
        self.assertEqual(self.MAIN.count("reruns.leave_unrecorded(is_untested_kept=os.environ.get("
                                         "background_probe.IN_BACKGROUND) == \"1\")"), 1)

    def test_a_rerun_against_another_base_or_after_an_unfinished_run_is_refused(self):
        self.gate()
        other = self.repo.git("rev-parse", "HEAD~1")
        status, out = self.gate("--rerun-failed", base=other)
        self.assertEqual(status, 1, out)
        self.assertIn("answer a different question", out)
        with self.repo.cwd():
            reruns.begin(self.repo.git("rev-parse", self.base))
        status, out = self.gate("--rerun-failed")
        self.assertEqual(status, 1, out)
        self.assertIn("did not finish", out)


FAKE_MAKEFILE = f"""\
MAKEFLAGS += --no-print-directory
fast slow check-revert-red check-revert-red-failed:
\t@echo $@ >> ran.log
\t@test ! -f fail-$@
pr-step-%:
\t@python3 {SCRIPTS}/check_pr_steps.py record $* -- $(MAKE) $*
check-revert-red-code check-revert-red-browser check-revert-red-browser-failed:
\t@echo "$@ $(ONLY)" >> parts.log
\t@test ! -f fail-$@
\t@if [ $@ = check-revert-red-code ]; then python3 code_part.py $(BASE) $(ONLY); fi
"""
# The code part's runs, faked: each file named and not listed in proven.txt still owes the browser part.
CODE_PART = f"""import sys
sys.path.insert(0, {str(SCRIPTS)!r})
import revert_red_reruns
proven = open("proven.txt").read().split()
revert_red_reruns.owe_browser(sys.argv[1], sys.argv[2:], [p for p in sys.argv[2:] if p not in proven])
"""


class CheckPrFailed(unittest.TestCase):
    """check-pr's steps in a project of their own: `fast` and `slow` in parallel, then revert-red."""

    def setUp(self):
        self.repo = Repo({"Makefile": FAKE_MAKEFILE, "code_part.py": CODE_PART,
                          ".gitignore": "ran.log\nparts.log\nproven.txt\nfail-*\n"})
        self.base = self.repo.commit("chore: base")
        self.repo.commit("feat: one\n\nIt was missing.", {"one.txt": "1\n"})

    def make(self, *targets: str) -> int:
        return subprocess.run(["make", *targets], cwd=self.repo.root, capture_output=True, check=False).returncode

    def check_pr(self) -> None:
        """What `make check-pr` does, with the fake project's steps."""
        with self.repo.cwd():
            steps.start(self.base)
        if self.make("-k", "pr-step-fast", "pr-step-slow") == 0:
            self.make("pr-step-check-revert-red")
        (self.repo.root / "ran.log").unlink()

    def rerun(self, *always: str) -> tuple[int, str, list[str]]:
        # In a process of its own, so the makes it runs print into what the test reads, not the
        # suite's output, where their expected failures would read as the suite's.
        done = subprocess.run([sys.executable, str(SCRIPTS / "check_pr_steps.py"), "rerun", "--base", self.base,
                               *[f"--always={step}" for step in always],
                               "--last", "check-revert-red", "--jobs", "2", "fast", "slow"],
                              cwd=self.repo.root, capture_output=True, text=True, check=False)
        log = self.repo.root / "ran.log"
        ran = log.read_text().split() if log.exists() else []
        log.unlink(missing_ok=True)
        return done.returncode, done.stdout + done.stderr, ran

    def test_only_what_failed_runs_again_and_the_rest_is_named_as_passed_on_an_older_commit(self):
        (self.repo.root / "fail-slow").write_text("")
        self.check_pr()
        self.repo.commit("fix: slow\n\nIt was slow.", {"two.txt": "2\n"})
        status, out, ran = self.rerun()
        self.assertEqual((status != 0, ran), (True, ["slow"]), out)
        self.assertIn("  fast  — passed on", out)
        self.assertIn("an older commit", out)
        self.assertIn("check-revert-red did not run", out)
        self.assertIn("the full `make check-pr` is still required", out)

        (self.repo.root / "fail-slow").unlink()
        status, out, ran = self.rerun()
        self.assertEqual((status, ran), (0, ["slow", "check-revert-red"]), out)
        status, out, ran = self.rerun()
        self.assertEqual((status, ran), (0, []), out)
        self.assertIn("the full `make check-pr` is still required", out)
        self.assertFalse((self.repo.root / ".git" / "orpheum-check-passed").exists(), "a re-run wrote the stamp")

    def test_a_quick_step_runs_again_once_head_moved_since_it_passed_and_not_before(self):
        # A fix to the slow step's failure broke the quick one, found only by the full check-pr after
        # (the owner, 2026-11-24: "a lint issue shouldn't cause check-pr to fail after an hour").
        (self.repo.root / "fail-slow").write_text("")
        self.check_pr()
        status, out, ran = self.rerun("fast")
        self.assertEqual(ran, ["slow"], "HEAD has not moved: fast's pass is this commit's")
        self.repo.commit("fix: slow\n\nIt was slow.", {"two.txt": "2\n"})
        (self.repo.root / "fail-slow").unlink()
        (self.repo.root / "fail-fast").write_text("")
        status, out, ran = self.rerun("fast")
        self.assertEqual((status != 0, sorted(ran)), (True, ["fast", "slow"]), out)
        self.assertIn("HEAD moved since", out)
        self.assertIn("check-revert-red did not run", out)

    def test_revert_red_that_ran_and_failed_reruns_only_its_failed_files(self):
        (self.repo.root / "fail-check-revert-red").write_text("")
        self.check_pr()
        with self.repo.cwd():
            head = self.repo.git("rev-parse", "HEAD")
            reruns.begin(self.base)
            reruns.finish(self.base, head, [], ["x.go"], targeted=False)
        status, out, ran = self.rerun()
        self.assertEqual((status, ran), (0, ["check-revert-red-failed"]), out)
        self.check_pr()  # revert-red fails again
        with self.repo.cwd():
            reruns.begin(self.base)  # a revert-red run that never finished: its list is not whole
        status, out, ran = self.rerun()
        self.assertEqual((status != 0, ran), (True, ["check-revert-red"]), out)
        self.assertIn("So all of it runs again", out)

    def browser_part_failed(self, proven: str) -> tuple[int, str, list[str]]:
        """A check-pr whose browser part failed on two files, then check-pr-failed after a unit test
        was added for those in `proven`."""
        browser = self.repo.root / "fail-check-revert-red-browser"
        browser.write_text("")
        (self.repo.root / "proven.txt").write_text("")
        with self.repo.cwd():
            steps.start(self.base)
        self.make("-k", f"BASE={self.base}", "pr-step-check-revert-red-code", "pr-step-check-revert-red-browser")
        browser.unlink()
        files = ["web/x.tsx", "web/y.tsx"]
        with self.repo.cwd():
            reruns.begin(self.base)
            reruns.finish(self.base, self.repo.git("rev-parse", "HEAD"), [], files, targeted=False)
            reruns.owe_browser(self.base, files, files)
        (self.repo.root / "proven.txt").write_text(proven)
        parts = self.repo.root / "parts.log"
        parts.unlink()
        done = subprocess.run([sys.executable, str(SCRIPTS / "check_pr_steps.py"), "rerun", "--base", self.base,
                               "--last", "check-revert-red-code", "--last", "check-revert-red-browser", "fast"],
                              cwd=self.repo.root, capture_output=True, text=True, check=False)
        return done.returncode, done.stdout + done.stderr, parts.read_text().splitlines() if parts.exists() else []

    def test_the_browser_parts_failed_files_go_through_the_code_parts_runs_first(self):
        # A unit test added for a file the browser part failed on is seen by the code part's runs
        # alone (2026-12-26: D865's Esc test, which check-pr-failed could not confirm).
        status, out, ran = self.browser_part_failed(proven="web/x.tsx\n")
        self.assertEqual((status, ran), (0, ["check-revert-red-code web/x.tsx web/y.tsx",
                                             "check-revert-red-browser web/y.tsx"]), out)

    def test_the_browser_part_does_not_run_when_the_code_parts_runs_prove_every_file(self):
        status, out, ran = self.browser_part_failed(proven="web/x.tsx web/y.tsx\n")
        self.assertEqual((status, ran), (0, ["check-revert-red-code web/x.tsx web/y.tsx"]), out)
        self.assertIn("now proven by the code part's runs", out)

    def test_each_step_is_timed_and_the_longest_named_first(self):
        (self.repo.root / "fail-slow").write_text("")
        self.check_pr()
        with self.repo.cwd():
            listed = steps.durations(["fast", "slow", "check-revert-red"])
        clock = r"\(\d\d:\d\d:\d\d–\d\d:\d\d:\d\d UTC\)"
        self.assertRegex(listed, rf"(?m)^\s+\d+ s  fast  {clock}$")
        self.assertRegex(listed, rf"(?m)^\s+\d+ s  slow  {clock}  \(failed\)$")
        self.assertIn("did not run: check-revert-red", listed)
        with self.repo.cwd():
            record_ = last_run.read(steps.GATE, steps.NAME)
        self.assertIsInstance(record_["results"]["fast"]["seconds"], int)
        self.assertLessEqual(record_["results"]["fast"]["started"], record_["results"]["fast"]["ended"])

    def test_a_step_says_by_the_clock_when_it_started_and_ended(self):
        # The owner, 2026-11-03: "make the testing process more observable"; an overrun's timeline
        # had been pieced together from the record files' modification times.
        times = iter([1762167045.0, 1762168528.0])  # 10:50:45 and 11:15:28 UTC
        with self.repo.cwd() as out, mock.patch.object(steps, "clock", side_effect=lambda: next(times)):
            steps.start(self.base)
            status = steps.record("fast", ["false"])
            record_ = last_run.read(steps.GATE, steps.NAME)
        self.assertEqual(status, 1)
        self.assertIn("check-pr step fast: started at 10:50:45 UTC", out.getvalue())
        self.assertRegex(out.getvalue(), r"check-pr step fast: failed at 11:15:28 UTC, after \d+ s")
        self.assertEqual((record_["results"]["fast"]["started"], record_["results"]["fast"]["ended"]),
                         (1762167045, 1762168528))
        self.assertIn("(10:50:45–11:15:28 UTC)", steps.span(record_["results"]["fast"]))
        self.assertEqual(steps.span({"seconds": 3}), "", "a record from before the clock times shows none")

    def test_a_rerun_against_another_base_or_with_no_record_is_refused(self):
        with self.repo.cwd() as out:
            self.assertEqual(steps.rerun(self.base, ["fast"], ["check-revert-red"], jobs=1), 1)
        self.assertIn("No check-pr run is recorded", out.getvalue())
        self.check_pr()
        with self.repo.cwd() as out:
            self.assertEqual(steps.rerun(self.repo.git("rev-parse", "HEAD"), ["fast"], ["check-revert-red"], 1), 1)
        self.assertIn("answer a different question", out.getvalue())


class Wiring(unittest.TestCase):
    MAKEFILE = (REPO / "Makefile").read_text()

    def test_the_real_check_pr_records_every_step_and_the_loop_targets_are_listed(self):
        help_text = subprocess.run(["make", "-f", str(REPO / "Makefile"), "help"], capture_output=True,
                                   text=True, check=True, cwd=REPO).stdout
        for target in ("check-pr-failed", "check-revert-red-failed", "check-revert-red"):
            self.assertIn(f"  {target} ", help_text)
        # The tiers, quickest first, each step recorded, revert-red after every other (the owner,
        # 2026-11-24); PR_STEPS, which check-pr-failed re-runs, is every tier's (the owner, 2026-10-15).
        tiers = ("PR_FAST_STEPS", "PR_MEDIUM_STEPS", "PR_SERIAL_STEP", "PR_SLOW_STEPS", "PR_CODE_RED_STEP",
                 "PR_LAST_STEP")
        places = []
        for tier in tiers:
            found = re.search(rf"(?m)^\t.*\$\({tier}:%=pr-step-%\)", self.MAKEFILE)
            self.assertIsNotNone(found, tier)
            places.append(found.start())
        self.assertEqual(places, sorted(places), "check-pr runs its tiers out of order")
        # A tier that fails fails check-pr: a pass reported over a failed revert-red, the chain's
        # `|| echo` having swallowed it, was the first run of the tiers (2026-10-15).
        self.assertRegex(self.MAKEFILE, r"\|\| \{ \\\n(?:\t.*\\\n)*\t.*make check-pr: FAILED.*exit 1; \}")
        # The last run of a block runs every tier to its end, a failed one too, and fails at the end
        # (the owner, 2026-10-17): no tier is chained behind another's pass.
        for tier in tiers:
            self.assertRegex(self.MAKEFILE, rf"(?m)^\t.*\$\({tier}:%=pr-step-%\) \|\| failed=1; \\$")
        self.assertRegex(self.MAKEFILE, r'(?m)^\t +\[ "\$\$failed" -eq 0 \]; \} \|\| \{ \\$')
        self.assertRegex(self.MAKEFILE,
                         r"(?m)^PR_STEPS := \$\(PR_FAST_STEPS\) \$\(PR_MEDIUM_STEPS\) \$\(PR_SLOW_STEPS\)$")
        self.assertRegex(self.MAKEFILE, r"(?m)^\t.*\$\(PR_LAST_STEP:%=pr-step-%\)")
        # check-pr-failed runs the quick and medium tiers again once HEAD moved (the owner, 2026-11-24).
        self.assertRegex(self.MAKEFILE, r"check_pr_steps\.py rerun .*\\\n\t +\$\(PR_FAST_STEPS:%=--always %\) "
                         r"\$\(PR_MEDIUM_STEPS:%=--always %\)")
        self.assertRegex(self.MAKEFILE, r"(?m)^pr-step-%:\n\t.*check_pr_steps\.py record \$\*")
        self.assertRegex(self.MAKEFILE, r"(?m)^\t.*check_pr_steps\.py durations \$\(PR_STEPS\) "
                         r"\$\(PR_CODE_RED_STEP\) \$\(PR_SERIAL_STEP\) \$\(PR_LAST_STEP\)")
        # Revert-red in two parts, the code's cheap runs and then every browser run, after every other
        # tier, each re-run on its own failed files (the owner, 2026-10-15, 2026-10-17).
        # A file's licence line and length are the branch's too: a new stylesheet without its SPDX line
        # passed check-pr (the owner, 2026-11-08: "make it run the check").
        self.assertRegex(self.MAKEFILE, r"(?m)^PR_FAST_STEPS := .*\bcheck-source\b")
        self.assertRegex(self.MAKEFILE, r"(?m)^PR_CODE_RED_STEP := check-revert-red-code$")
        self.assertRegex(self.MAKEFILE, r"(?m)^PR_LAST_STEP := check-revert-red-browser$")
        self.assertRegex(self.MAKEFILE, r"--last \$\(PR_CODE_RED_STEP\) --last \$\(PR_LAST_STEP\)")
        for part in ("code", "browser"):
            self.assertRegex(self.MAKEFILE, rf"(?m)^\t.*check_revert_red\.py .*--rerun-failed --part {part}$")
        self.assertRegex(self.MAKEFILE, r"(?m)^\t.*check_revert_red\.py --base HEAD~1 --part code --unrecorded$")
        self.assertRegex(self.MAKEFILE, r"(?m)^\t.*check_revert_red\.py .*\$\(if \$\(ONLY\),--only \$\(ONLY\)\)")

    def test_the_nightly_run_checks_everything_trusting_no_stamp_and_ci_runs_it_each_night(self):
        # The backstop to check-pr's narrowing (the owner, 2026-10-17): the stamps cleared, each tier
        # run whole and to its end, revert-red with its browser runs in turn; CI runs it on a schedule.
        recipe = re.search(r"(?ms)^check-everything:.*?\n\n", self.MAKEFILE)
        self.assertIsNotNone(recipe)
        body = recipe.group(0)
        # The area stamps are the repository's, shared by every worktree (area_stamp.stamp_path).
        self.assertIn('rm -rf "$$(git rev-parse --path-format=absolute --git-common-dir)/orpheum-area-stamps" '
                      '"$$(git rev-parse --git-path orpheum-check-passed)"', body)
        for step in ("check-verbose", "go test -race -count=1", "test-integration-run", "lint:full",
                     "test-browser BASE=", "test-acceptance-home BASE=", "check_revert_red.py"):
            self.assertRegex(body, rf"{re.escape(step)}.* \|\| failed=1", f"{step} does not run to its end")
        self.assertIn("--part all", body)
        # The race detector's packages, all at once on every core, ran identify past go test's
        # ten-minute default and a backup test past its deadline (test-weight.md §15).
        self.assertIn('go test -race -count=1 -p "$$(( ($$(nproc) + 1) / 2 ))" -timeout 30m ./...', body)
        ci = (REPO / ".github" / "workflows" / "ci.yml").read_text()
        self.assertRegex(ci, r'(?m)^  schedule:\n    - cron: "\d+ \d+ \* \* \*"$')
        # The nightly run is a job of its own (D680), run on the schedule and by hand alone.
        self.assertRegex(ci, r"(?ms)^  everything:\n    needs: image\n    if: github\.event_name == 'schedule' \|\| "
                             r"github\.event_name == 'workflow_dispatch'\n(?:    .*\n)*?"
                             r"        run: \./dev make check-everything")
        self.assertIn("group: ci-${{ github.event_name }}-${{ github.ref }}", ci)

    def test_ci_keeps_what_a_failed_browser_test_left(self):
        # The end-to-end tier failed once on main on a cast take-back and kept nothing but the
        # test's name (2026-12-14): every job that runs a browser test keeps its screenshots and
        # the test servers' logs when it fails, and a failed test takes the screenshots.
        ci = (REPO / ".github" / "workflows" / "ci.yml").read_text()
        for job in ("browser-mode", "end-to-end", "branch-gates", "everything"):
            body = re.search(rf"(?ms)^  {job}:\n(.*?)(?=^  [a-z-]+:\n|\Z)", ci)
            self.assertIsNotNone(body, job)
            self.assertIn("      - name: Keep what the failed browser tests left\n        if: failure()\n"
                          "        uses: ./.github/actions/keep-failures\n", body.group(1), job)
        kept = (REPO / ".github" / "actions" / "keep-failures" / "action.yml").read_text()
        # check-pr runs in a tree of its own, and every path is under a dot directory.
        for tree in ("", ".git/check-pr/tree/"):
            for left in ("browser-mode-results/", "browser-results/", "browser-results-timed/", "acceptance-results/",
                         "browser-server-*.log"):
                self.assertIn(f"          {tree}.dev/{left}\n", kept)
        self.assertIn("        include-hidden-files: true\n", kept)
        self.assertIn("name: failed-browser-tests-${{ github.job }}\n", kept)
        for config in ("playwright.config.ts", "acceptance.config.ts"):
            self.assertIn('  use: { screenshot: "only-on-failure" },\n', (REPO / "web" / "e2e" / config).read_text(), config)
        # A run empties its folder as it starts, so the timed pass, which runs whatever the first's
        # result, has a folder of its own.
        self.assertIn('  outputDir: isTimingPass ? "../../.dev/browser-results-timed" : "../../.dev/browser-results",\n',
                      (REPO / "web" / "e2e" / "playwright.config.ts").read_text())

    def test_ci_runs_each_part_as_a_job_of_its_own_and_nothing_on_a_tag(self):
        # As one job of steps, a push showed its first failure alone: v0.8.41's three cost three runs
        # of 36 minutes (D680 §1). Each part is a job that waits for the image's and for no other, so
        # each runs to its end whatever another found.
        ci = (REPO / ".github" / "workflows" / "ci.yml").read_text()
        tested = "github.event_name == 'push' || github.event_name == 'pull_request'"
        on_main = "github.event_name == 'push' && github.ref == 'refs/heads/main'"
        for job, when, target in (("quick", tested, "check-quick"), ("web", tested, "check-web-parallel"),
                                  ("browser-mode", tested, "web-test-browser"),
                                  ("integration", tested, "test-integration"),
                                  ("end-to-end", on_main, "test-browser")):
            body = re.search(rf"(?ms)^  {job}:\n(.*?)(?=^  [a-z-]+:\n|\Z)", ci)
            self.assertIsNotNone(body, job)
            self.assertIn(f"    needs: image\n    if: {when}\n", body.group(1), job)
            self.assertRegex(body.group(1), rf"(?m)^        run: \./dev make {target}$", job)
        self.assertEqual(re.findall(r"(?m)^    needs: (.*)$", ci).count("image"), len(re.findall(r"(?m)^    needs:", ci)))
        # The parts are make check's own: its quick steps and the web client's, and nothing else.
        self.assertRegex(self.MAKEFILE, r"(?m)^check-parallel: check-quick-steps check-web-parallel$")
        # A tag's commit ran as main's; run again for the tag, it compared the commit with itself and
        # played the browser tier a second time, 414 s, which failed (v0.8.41; D680 §3).
        self.assertRegex(ci, r'(?m)^on:\n  push:\n    branches: \["\*\*"\]\n  pull_request:$')
        self.assertNotIn("run: ./dev make check VERBOSE=1", ci)

    def test_the_branch_gate_installs_its_trees_web_packages_once_before_its_steps_fork(self):
        # check-pr-failed's re-run started test-browser and web-lint-full at once in a fresh tree,
        # each running npm ci there, and one failed on the other's symlink (F19; the owner,
        # 2026-12-22): the tree's install is in the recipe, before any step, in both.
        for target, first_step in (("check-pr-verbose", "check_pr_steps.py start"),
                                   ("check-pr-failed", "check_pr_steps.py rerun")):
            recipe = re.search(rf"(?ms)^{target}:.*?\n\n", self.MAKEFILE)
            self.assertIsNotNone(recipe, target)
            body = recipe.group(0)
            install = body.find("$(MAKE) --no-print-directory web-deps")
            self.assertGreater(install, body.index("$(CHECK_PR_IN_ITS_TREE)"), f"{target} installs outside its tree")
            self.assertLess(install, body.index(first_step), f"{target} forks its steps before it installs")

    def test_a_branch_of_documentation_alone_takes_the_documentation_gate_instead(self):
        # check-pr and its re-run hand a branch of documentation alone to check-pr-documentation,
        # before any tier starts (the owner, 2026-10-17); it runs what reads the documents and the
        # commits' quick checks, and marks HEAD checked as check-pr does.
        dispatch = (r'if \$\(PYTHON\) scripts/documentation_only\.py --base "\$\$base"; then \\\n'
                    r'\t +exec \$\(MAKE\) --no-print-directory check-pr-documentation BASE="\$\$base"; fi; \\\n')
        for target, first_after in (("check-pr-verbose", "tree_state.py --save"), ("check-pr-failed", "rerun")):
            recipe = re.search(rf"(?ms)^{target}:.*?\n\n", self.MAKEFILE)
            self.assertIsNotNone(recipe, target)
            body = recipe.group(0)
            found = re.search(dispatch, body)
            self.assertIsNotNone(found, f"{target} does not hand documentation alone on")
            self.assertLess(found.start(), body.index(first_after), f"{target} starts its own steps first")
        self.assertRegex(self.MAKEFILE, r"(?m)^PR_DOCUMENTATION_STEPS := check-documentation \$\(PR_FAST_STEPS\)$")
        recipe = re.search(r"(?ms)^check-pr-documentation:.*?\n\n", self.MAKEFILE)
        self.assertIsNotNone(recipe)
        self.assertIn("$(PR_DOCUMENTATION_STEPS:%=pr-step-%)", recipe.group(0))
        self.assertIn('branch_base.py --checked "$$head"', recipe.group(0))
        # Called by hand on a branch with code in it, it refuses before it marks anything checked.
        refusal = recipe.group(0).find('if ! $(PYTHON) scripts/documentation_only.py --base "$$base"; then')
        self.assertGreater(refusal, -1, "check-pr-documentation takes a branch with code in it")
        self.assertLess(refusal, recipe.group(0).index("branch_base.py --checked"))
        for heavy in ("PR_MEDIUM_STEPS", "PR_SLOW_STEPS", "PR_CODE_RED_STEP", "PR_LAST_STEP", "PR_SERIAL_STEP"):
            self.assertNotIn(heavy, recipe.group(0))


class Records(unittest.TestCase):
    def test_a_record_lives_in_the_common_directory_every_worktree_shares(self):
        repo = Repo({"a": "1\n"})
        repo.commit("chore: a")
        other = repo.root.parent / (repo.root.name + "-wt")
        repo.git("worktree", "add", "-q", "--detach", str(other))
        with repo.cwd():
            last_run.update("g", "n", lambda _old: {"x": 1})
        saved = os.getcwd()
        os.chdir(other)
        try:
            self.assertEqual(last_run.read("g", "n"), {"x": 1})
        finally:
            os.chdir(saved)


if __name__ == "__main__":
    unittest.main()


class Parts(unittest.TestCase):
    def test_every_file_is_the_code_parts_a_stylesheet_too_and_only_what_it_owes_the_browser_parts(self):
        for path, code, browser in (("web/apps/web/src/browse.css", True, False),
                                    ("web/apps/web/src/browse.tsx", True, False),
                                    ("internal/core/api/browse.go", True, False)):
            self.assertEqual(rr.is_in_part(path, "code"), code, path)
            self.assertEqual(rr.is_in_part(path, "browser"), browser, path)
            self.assertTrue(rr.is_in_part(path, "all"), path)

    def test_a_file_the_code_part_left_owing_its_browser_runs_is_the_browser_parts_too(self):
        owed = frozenset({"web/apps/web/src/sw.ts"})
        self.assertTrue(rr.is_in_part("web/apps/web/src/sw.ts", "browser", owed))
        self.assertTrue(rr.is_in_part("web/apps/web/src/sw.ts", "code", owed))
        self.assertFalse(rr.is_in_part("web/apps/web/src/browse.tsx", "browser", owed))
        self.assertTrue(rr.is_in_part("web/apps/web/src/browse.css", "browser", frozenset({"web/apps/web/src/browse.css"})))
        self.assertEqual([rr.browser_mode(part) for part in ("code", "browser", "all")],
                         [rr.BROWSER_DEFERRED, rr.BROWSER_ONLY, rr.BROWSER_INLINE])
