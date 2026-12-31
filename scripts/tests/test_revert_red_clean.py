# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for revert_red_clean.py: a clean run is asked once per tree and kind, a pass is kept on
# ABOUTME: disk for the same commit and toolchain, and a failure is kept in memory for its tree alone.
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPTS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SCRIPTS))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import revert_red_clean as clean  # noqa: E402
import revert_red_known as known  # noqa: E402
from area_stamp import stamp_path  # noqa: E402
from gitrepo import Repo  # noqa: E402

HERMETIC = {"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1"}


def done(code: int) -> subprocess.CompletedProcess[str]:
    return subprocess.CompletedProcess([], code, "out", "")


class CleanRuns(unittest.TestCase):
    def setUp(self):
        self.tree = tempfile.mkdtemp(prefix="revert-red-clean-")
        self.addCleanup(shutil.rmtree, self.tree, ignore_errors=True)
        subprocess.run(["git", "init", "-q", self.tree], check=True, env=os.environ | HERMETIC)
        clean._CLEAN.clear()
        clean._FAILED_OUTPUT.clear()
        self.addCleanup(clean._CLEAN.clear)
        patched = mock.patch.object(clean, "toolchain", return_value="go1.26 v22")
        patched.start()
        self.addCleanup(patched.stop)

    def test_a_pass_is_asked_once_and_kept_for_the_next_run_at_the_same_commit(self):
        run = mock.Mock(return_value=done(0))
        self.assertTrue(clean.runs_clean(self.tree, "go package", run, "abc123"))
        self.assertTrue(clean.runs_clean(self.tree, "go package", run, "abc123"))
        self.assertEqual(run.call_count, 1, "once per tree and kind in a run")
        clean._CLEAN.clear()  # the next check-pr-failed, a new process
        self.assertTrue(clean.runs_clean(self.tree, "go package", run, "abc123"))
        self.assertEqual(run.call_count, 1, "served from the kept pass")

    def test_a_kept_pass_holds_only_for_its_commit_kind_and_toolchain(self):
        clean.runs_clean(self.tree, "go package", mock.Mock(return_value=done(0)), "abc123")
        for tree_kind_head in (("vitest related", "abc123"), ("go package", "def456")):
            clean._CLEAN.clear()
            run = mock.Mock(return_value=done(0))
            clean.runs_clean(self.tree, tree_kind_head[0], run, tree_kind_head[1])
            self.assertEqual(run.call_count, 1, tree_kind_head)
        clean._CLEAN.clear()
        run = mock.Mock(return_value=done(0))
        with mock.patch.object(clean, "toolchain", return_value="go1.27 v24"):
            clean.runs_clean(self.tree, "go package", run, "def456")
        self.assertEqual(run.call_count, 1, "another toolchain asks again")

    def test_a_pass_in_one_tree_serves_every_tree_and_a_failure_stays_its_own(self):
        # The test-regime audit of 2026-10-31, R5: four trees each paid for the same clean run.
        other = self.tree + "/other"
        os.makedirs(other)  # a directory inside the same repository, as a second tree is
        run = mock.Mock(return_value=done(0))
        self.assertTrue(clean.runs_clean(self.tree, "go package", run, "abc123"))
        self.assertTrue(clean.runs_clean(other, "go package", run, "abc123"))
        self.assertEqual(run.call_count, 1, "the second tree takes the first's pass")
        clean._CLEAN.clear()  # a new process: the kept pass serves another tree too
        self.assertTrue(clean.runs_clean(other, "go package", run, "abc123"))
        self.assertEqual(run.call_count, 1)
        failing = mock.Mock(return_value=done(1))
        self.assertFalse(clean.runs_clean(self.tree, "vitest related", failing, "abc123"))
        self.assertTrue(clean.runs_clean(other, "vitest related", mock.Mock(return_value=done(0)), "abc123"))

    def test_a_failure_is_never_kept(self):
        self.assertFalse(clean.runs_clean(self.tree, "go package", mock.Mock(return_value=done(1)), "abc123"))
        self.assertIn("out", clean.clean_failure(self.tree, "go package"))
        clean._CLEAN.clear()
        run = mock.Mock(return_value=done(0))
        self.assertTrue(clean.runs_clean(self.tree, "go package", run, "abc123"))
        self.assertEqual(run.call_count, 1, "asked again")

    def test_with_no_commit_named_nothing_is_kept(self):
        self.assertTrue(clean.runs_clean(self.tree, "go package", mock.Mock(return_value=done(0))))
        self.assertFalse(clean.kept_path(self.tree).exists())


class FailedAgain(unittest.TestCase):
    """A red's failed tests, run again with nothing reverted, must pass for it to count (2026-10-28)."""

    def runs(self):
        return known.runs_of({"go": {"./internal/a": ["TestA"]}, "python": ["test_b.py"]})

    def test_a_red_counts_when_its_failed_tests_pass_with_nothing_reverted(self):
        run = mock.Mock(return_value=done(0))
        self.assertEqual(clean.failed_pass_clean(self.runs(), run), (True, ""))
        self.assertEqual(run.call_args_list[0].args[0][-3:], ["-run", "^(TestA)$", "./internal/a"])
        self.assertEqual(run.call_args_list[1].args[0][-1], "scripts/tests/test_b.py")

    def test_a_red_whose_failed_tests_fail_anyway_says_nothing_and_shows_why(self):
        run = mock.Mock(side_effect=[done(0), subprocess.CompletedProcess([], 1, "", "flaky under load")])
        passed, said = clean.failed_pass_clean(self.runs(), run)
        self.assertFalse(passed)
        self.assertIn("flaky under load", said)

    def test_a_browser_tier_reds_specs_run_with_their_names_in_the_environment_and_are_kept_apart(self):
        # research/check-pr-time-2026-12-31.md §2.2: the specs, not the whole tier again.
        def spec(name):
            return known.Attempt(["make", "browser-tier"], "", {"ORPHEUM_E2E_ONLY": f'["{name}"]'})
        clean._CLEAN.clear()
        self.addCleanup(clean._CLEAN.clear)
        run = mock.Mock(return_value=done(0))
        self.assertEqual(clean.failed_pass_clean([spec("a.spec.ts")], run, head="abc123"), (True, ""))
        self.assertEqual(run.call_args.args, (["make", "browser-tier"], {"ORPHEUM_E2E_ONLY": '["a.spec.ts"]'}))
        clean.failed_pass_clean([spec("b.spec.ts")], run, head="abc123")
        self.assertEqual(run.call_count, 2, "another spec's pass is not this one's")

    def test_a_run_past_its_timeout_has_not_passed(self):
        run = mock.Mock(side_effect=subprocess.TimeoutExpired(["go"], 1))
        self.assertEqual(clean.failed_pass_clean(self.runs(), run), (False, "it ran past its timeout"))

    def test_a_failed_test_that_passed_at_the_same_commit_is_not_run_again_from_any_tree(self):
        # dependency-graph-audit-2026-12-20.md, step 4: 191 such runs, 2,252 s, 189 passing.
        tree = tempfile.mkdtemp(prefix="revert-red-clean-again-")
        self.addCleanup(shutil.rmtree, tree, ignore_errors=True)
        subprocess.run(["git", "init", "-q", tree], check=True, env=os.environ | HERMETIC)
        clean._CLEAN.clear()
        self.addCleanup(clean._CLEAN.clear)
        run = mock.Mock(return_value=done(0))
        self.assertEqual(clean.failed_pass_clean(self.runs(), run, tree, "abc123", "{}"), (True, ""))
        self.assertEqual(clean.failed_pass_clean(self.runs(), run, tree, "abc123", "{}"), (True, ""))
        self.assertEqual(run.call_count, 2, "kept in memory")
        clean._CLEAN.clear()
        self.assertEqual(clean.failed_pass_clean(self.runs(), run, tree, "abc123", "{}"), (True, ""))
        self.assertEqual(run.call_count, 2, "kept on disk")
        # Another commit, or another environment, asks again.
        clean.failed_pass_clean(self.runs(), run, tree, "def456", "{}")
        clean.failed_pass_clean(self.runs(), run, tree, "def456", '{"FOO": "1"}')
        self.assertEqual(run.call_count, 6)

    def test_a_failed_test_that_failed_is_broken_at_once_in_its_tree_and_asked_again_elsewhere(self):
        # The gate audit's Proposal G (gate-audit-log.md, 2026-12-23): five reds ran the same failing
        # tests again with nothing reverted, each failing on one broken import.
        trees = []
        for _ in range(2):
            tree = tempfile.mkdtemp(prefix="revert-red-clean-fails-")
            self.addCleanup(shutil.rmtree, tree, ignore_errors=True)
            subprocess.run(["git", "init", "-q", tree], check=True, env=os.environ | HERMETIC)
            trees.append(tree)
        clean._CLEAN.clear()
        clean._FAILED_OUTPUT.clear()
        self.addCleanup(clean._CLEAN.clear)
        self.addCleanup(clean._FAILED_OUTPUT.clear)
        failing = mock.Mock(return_value=subprocess.CompletedProcess([], 1, "", "Denied ID"))
        self.assertEqual(clean.failed_pass_clean(self.runs(), failing, trees[0], "abc123", "{}"),
                         (False, "Denied ID"))
        self.assertEqual(clean.failed_pass_clean(self.runs(), failing, trees[0], "abc123", "{}"),
                         (False, "Denied ID"), "the first run's words, without the run")
        self.assertEqual(failing.call_count, 1)
        # Another tree, another commit, another environment: each asks again.
        clean.failed_pass_clean(self.runs(), failing, trees[1], "abc123", "{}")
        clean.failed_pass_clean(self.runs(), failing, trees[0], "def456", "{}")
        clean.failed_pass_clean(self.runs(), failing, trees[0], "abc123", '{"FOO": "1"}')
        self.assertEqual(failing.call_count, 4)
        # Never on disk: a later check-pr asks again.
        clean._CLEAN.clear()
        clean.failed_pass_clean(self.runs(), failing, trees[0], "abc123", "{}")
        self.assertEqual(failing.call_count, 5)

    def test_a_timeout_is_kept_as_a_failure_in_its_tree(self):
        tree = tempfile.mkdtemp(prefix="revert-red-clean-slow-")
        self.addCleanup(shutil.rmtree, tree, ignore_errors=True)
        subprocess.run(["git", "init", "-q", tree], check=True, env=os.environ | HERMETIC)
        clean._CLEAN.clear()
        self.addCleanup(clean._CLEAN.clear)
        slow = mock.Mock(side_effect=subprocess.TimeoutExpired(["go"], 1))
        clean.failed_pass_clean(self.runs(), slow, tree, "abc123", "{}")
        self.assertEqual(clean.failed_pass_clean(self.runs(), slow, tree, "abc123", "{}"),
                         (False, "it ran past its timeout"))
        self.assertEqual(slow.call_count, 1)

    def test_with_no_failed_tests_named_the_kinds_clean_run_decides(self):
        self.assertEqual(clean.failed_pass_clean([], mock.Mock()), (None, ""))



class BuildRedSettledByABuild(unittest.TestCase):
    """A Go build red is settled by compiling the clean tree, not by its whole package's tests (the
    owner's 11-24 batch, item 4: 155 s for the core's API at the release's check-pr)."""

    PROBE = ["go", "test", "-failfast", "./internal/core/api/..."]

    def test_a_go_build_red_is_settled_by_building_its_test_binaries_alone(self):
        self.assertEqual(clean.clean_run(self.PROBE, "go test, package", build_failed=True),
                         (["go", "test", "-exec", "true", "-failfast", "./internal/core/api/..."],
                          "go test, package, compiled"))

    def test_a_red_that_ran_its_tests_or_is_not_go_takes_the_probes_own_run(self):
        self.assertEqual(clean.clean_run(self.PROBE, "go test, package", build_failed=False),
                         (self.PROBE, "go test, package"))
        typecheck = ["npm", "--prefix", "web", "run", "typecheck"]
        self.assertEqual(clean.clean_run(typecheck, "web type check", build_failed=True),
                         (typecheck, "web type check"))

    def test_the_build_compiles_the_tests_and_runs_none(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "go.mod").write_text("module example.com/x\n\ngo 1.21\n")
            (root / "x.go").write_text("package x\n")
            (root / "x_test.go").write_text('package x\n\nimport "testing"\n\n'
                                           'func TestFails(t *testing.T) { t.Fatal("ran") }\n')
            built = clean.clean_run(["go", "test", "-failfast", "./..."], "go test, package", True)[0]
            env = {**os.environ, "GOFLAGS": "", "GOWORK": "off"}
            done = subprocess.run(built, cwd=root, capture_output=True, text=True, env=env, check=False)
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            (root / "x_test.go").write_text("package x\n\nfunc broken( {\n")
            done = subprocess.run(built, cwd=root, capture_output=True, text=True, env=env, check=False)
            self.assertNotEqual(done.returncode, 0, "a test file that fails to compile fails the build")


class SampledReds(unittest.TestCase):
    """A red of many web test files, on a commit whose tree the suite's record holds a pass on, runs
    only a few of them again with nothing reverted (the B1 batch's Q21)."""

    UNIT_FILES = [f"apps/web/src/t{n}.test.tsx" for n in range(6)]
    BROWSER_FILES = [f"apps/web/src/b{n}.browser.test.tsx" for n in range(5)]

    def setUp(self):
        self.repo = Repo({"a.txt": "a\n"})
        self.head = self.repo.commit("head")
        self.tree = self.repo.git("rev-parse", f"{self.head}^{{tree}}").strip()

    def passed(self, step: str, tree: str) -> None:
        stamp = stamp_path(step)
        stamp.parent.mkdir(parents=True, exist_ok=True)
        stamp.write_text(tree + "\n")

    def sampled(self, files: list[str]) -> list[str]:
        failed = {"vitest": files, "go": {"./x": ["TestX"]}}
        out = clean.sampled(failed, self.head)
        self.assertEqual(out["go"], {"./x": ["TestX"]})
        return out["vitest"]

    def test_a_suite_that_passed_on_the_commits_tree_runs_the_first_few_of_its_failed_files(self):
        with self.repo.cwd():
            self.passed("web-test", self.tree)
            self.assertEqual(self.sampled(self.UNIT_FILES), self.UNIT_FILES[:clean.SAMPLED])

    def test_each_suite_is_cut_by_its_own_record(self):
        with self.repo.cwd():
            self.passed("web-test-browser-related", self.tree)
            self.assertEqual(self.sampled(self.UNIT_FILES + self.BROWSER_FILES),
                             self.UNIT_FILES + self.BROWSER_FILES[:clean.SAMPLED])

    def test_a_pass_on_another_tree_cuts_nothing(self):
        with self.repo.cwd():
            self.passed("web-test", "0" * 40)
            self.assertEqual(self.sampled(self.UNIT_FILES), self.UNIT_FILES)

    def test_a_few_failed_files_are_all_run_again(self):
        with self.repo.cwd():
            self.passed("web-test", self.tree)
            self.assertEqual(self.sampled(self.UNIT_FILES[:clean.SAMPLED]), self.UNIT_FILES[:clean.SAMPLED])


if __name__ == "__main__":
    unittest.main()
