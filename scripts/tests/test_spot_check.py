# SPDX-License-Identifier: AGPL-3.0-or-later
"""Tests for scripts/spot_check.py: what a change runs (D279)."""

from __future__ import annotations

import io
import os
import subprocess
import sys
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent.parent
REPO = SCRIPTS.parent
sys.path.insert(0, str(SCRIPTS))

import spot_check  # noqa: E402

MODULE = "example.com/m"
IMPORTERS = {
    f"{MODULE}/internal/a": {f"{MODULE}/internal/b", f"{MODULE}/cmd/c"},
    f"{MODULE}/internal/b": {f"{MODULE}/cmd/c"},
}


class Planning(unittest.TestCase):
    def test_a_go_change_tests_its_package_and_type_checks_its_direct_importers_only(self):
        # The importers' tests made a spot run of 35 to 53 packages (the owner, 2026-11-24).
        spot = spot_check.plan(["internal/a/x.go"], MODULE, IMPORTERS)
        self.assertEqual(spot.go_packages, [f"{MODULE}/internal/a"])
        self.assertEqual(spot.go_checked, [f"{MODULE}/cmd/c", f"{MODULE}/internal/b"])
        spot = spot_check.plan(["internal/b/y_test.go"], MODULE, IMPORTERS)
        self.assertEqual(spot.go_packages, [f"{MODULE}/internal/b"])
        self.assertEqual(spot.go_checked, [f"{MODULE}/cmd/c"])
        gaps = " ".join(spot.not_run)
        self.assertIn("the tests of the packages importing the change, type-checked here", gaps)
        self.assertIn("what imports the importers", gaps)

    def test_an_importer_another_change_or_a_read_file_calls_for_is_tested_not_only_checked(self):
        spot = spot_check.plan(["internal/a/x.go", "internal/b/y.go"], MODULE, IMPORTERS)
        self.assertEqual(spot.go_packages, [f"{MODULE}/internal/a", f"{MODULE}/internal/b"])
        self.assertEqual(spot.go_checked, [f"{MODULE}/cmd/c"])
        spot = spot_check.plan(["internal/a/x.go"], MODULE, IMPORTERS, readers={"internal/a/x.go": {f"{MODULE}/cmd/c"}})
        self.assertEqual(spot.go_packages, [f"{MODULE}/cmd/c", f"{MODULE}/internal/a"])
        self.assertEqual(spot.go_checked, [f"{MODULE}/internal/b"])

    def test_a_removed_packages_files_are_left_out_and_the_rest_kept(self):
        present = {"internal/kept", "."}
        paths = ["internal/gone/x.go", "internal/kept/y.go", "internal/gone/README.md", "main.go"]
        self.assertEqual(spot_check.without_removed_packages(paths, is_dir=lambda d: d in present),
                         ["internal/kept/y.go", "internal/gone/README.md", "main.go"])

    def test_web_sources_run_their_related_tests_and_a_stylesheet_is_named_not_run(self):
        spot = spot_check.plan(["web/apps/web/src/a.tsx", "web/apps/web/src/a.css"], MODULE, {})
        self.assertEqual(spot.web_files, ["web/apps/web/src/a.tsx"])
        gaps = " ".join(spot.not_run)
        self.assertIn("web/apps/web/src/a.css", gaps)
        # The type check and lint are its own (the owner, 2026-11-24), not left to make check.
        self.assertNotIn("type check", gaps)
        self.assertEqual(spot.web_typed, ["web/apps/web/src/a.tsx"])
        self.assertEqual(spot.go_packages, [])

    def test_a_gate_script_runs_the_python_tests_and_markdown_the_docs_gate(self):
        self.assertTrue(spot_check.plan(["scripts/x.py"], MODULE, {}).python)
        self.assertTrue(spot_check.plan(["Makefile"], MODULE, {}).python)
        self.assertTrue(spot_check.plan(["mk/dev.mk"], MODULE, {}).python)
        self.assertTrue(spot_check.plan(["docs/a.md"], MODULE, {}).docs)
        self.assertFalse(spot_check.plan(["docs/a.md"], MODULE, {}).python)

    def test_a_script_runs_only_the_gate_tests_reaching_it_and_what_it_cannot_follow_runs_them_all(self):
        def reach(paths):
            return None if "Makefile" in paths else [f"scripts/tests/test_{Path(p).stem}.py" for p in paths]

        spot = spot_check.plan(["scripts/a.py", "docs/b.md"], MODULE, {}, python_reach=reach)
        commands = [run.command for run in spot_check.runs(spot, MODULE)]
        self.assertIn([sys.executable, "scripts/py_tests.py", "scripts/tests/test_a.py"], commands)
        spot = spot_check.plan(["scripts/a.py", "Makefile"], MODULE, {}, python_reach=reach)
        self.assertIn([sys.executable, "scripts/py_tests.py"], [run.command for run in spot_check.runs(spot, MODULE)])
        # A script no test reaches runs none, and says so.
        spot = spot_check.plan(["scripts/a.py"], MODULE, {}, python_reach=lambda paths: [])
        self.assertFalse(any("py_tests.py" in " ".join(run.command) for run in spot_check.runs(spot, MODULE)))
        self.assertIn("scripts/a.py", " ".join(spot.not_run))

    def test_the_real_reach_runs_a_scripts_own_test_and_not_every_module(self):
        spot = spot_check.plan(["scripts/gate_lock.py"], MODULE, {})
        self.assertIn("scripts/tests/test_gate_lock.py", spot.python_tests)
        self.assertLess(len(spot.python_tests), len(list(Path("scripts/tests").glob("test_*.py"))))

    def test_what_it_cannot_run_is_named(self):
        gaps = " ".join(spot_check.plan(["internal/store/queries/q.sql", "go.mod"], MODULE, {}).not_run)
        self.assertIn("make generate", gaps)
        self.assertIn("go.mod", gaps)

    def test_the_media_name_gate_reads_the_changed_files_or_every_file_for_its_own_change(self):
        spot = spot_check.plan(["docs/a.md"], MODULE, {})
        commands = [run.command for run in spot_check.runs(spot, MODULE)]
        self.assertIn([sys.executable, "scripts/check_media_names.py", "docs/a.md"], commands)
        spot = spot_check.plan(["docs/a.md", "scripts/media_names.allow"], MODULE, {})
        commands = [run.command for run in spot_check.runs(spot, MODULE)]
        self.assertIn([sys.executable, "scripts/check_media_names.py"], commands)

    def test_a_shipped_source_runs_the_domain_test_unless_its_package_runs_whole(self):
        domain = [*spot_check.GO_TEST_ONE, f"^{spot_check.DOMAIN_TEST}$", f"./{spot_check.DOMAIN_TEST_PACKAGE}"]
        for shipped in ("web/apps/web/src/a.tsx", "deploy/omv/compose.yaml", "install.sh", "internal/a/x.go"):
            spot = spot_check.plan([shipped], MODULE, IMPORTERS)
            self.assertIn(domain, [run.command for run in spot_check.runs(spot, MODULE)], shipped)
        for unshipped in ("docs/a.md", "internal/a/x_test.go", "web/apps/web/src/a.test.tsx", "scripts/x.py"):
            spot = spot_check.plan([unshipped], MODULE, IMPORTERS)
            self.assertNotIn(domain, [run.command for run in spot_check.runs(spot, MODULE)], unshipped)
        # The package's own change runs its every test, this one among them.
        spot = spot_check.plan([f"{spot_check.DOMAIN_TEST_PACKAGE}/suggested.go"], MODULE, {})
        self.assertNotIn(domain, [run.command for run in spot_check.runs(spot, MODULE)])

    def test_a_migration_or_the_statistics_runs_the_reference_scale_test(self):
        """D769's stale statistics were met only at check-pr (the gate audit of make check-pr, 2026-12-21)."""
        for changed in ("internal/store/migrations/0123_x.sql", "internal/store/statistics/persistent.tsv"):
            commands = [run.command for run in spot_check.runs(spot_check.plan([changed], MODULE, {}), MODULE)]
            self.assertIn(spot_check.REFERENCE_SCALE, commands, changed)
        for other in ("internal/store/statistics.go", "internal/store/queries/a.sql", "docs/a.md"):
            commands = [run.command for run in spot_check.runs(spot_check.plan([other], MODULE, {}), MODULE)]
            self.assertNotIn(spot_check.REFERENCE_SCALE, commands, other)

    def test_the_runs_are_the_planned_commands(self):
        spot = spot_check.plan(["internal/a/x.go", "web/apps/web/src/a.d.ts", "scripts/x.py"], MODULE, IMPORTERS,
                               python_reach=lambda paths: None)
        commands = [run.command for run in spot_check.runs(spot, MODULE)]
        # As make check's go-test runs them, so Go's test cache serves one from the other.
        self.assertEqual(commands[0][:4], ["bash", "-o", "pipefail", "-c"])
        self.assertRegex(commands[0][4], r"^go test -json ./internal/a \| .*"
                                         r"scripts/go_test_timings.py go-spot --since HEAD$",
                         "the slow-test journal names the changes since spot's base a slow package builds from")
        # As make check's first go-vet line runs it, so Go's build cache serves one from the other.
        self.assertEqual(commands[1], ["go", "vet", "./cmd/c", "./internal/b"])
        # a.d.ts is not here: a deleted declaration file calls for the whole web suite, make check's, and has
        # nothing to lint.
        self.assertEqual(commands[2], spot_check.WEB_TYPECHECK)
        self.assertEqual(commands[3][1:], ["scripts/py_tests.py"])
        self.assertIn(spot_check.WHOLE_WEB_SUITE, spot.not_run)

    def test_a_go_change_lints_its_own_package_and_not_its_importers(self):
        # The changed package must exist for lint to run on it: this repository's own.
        spot = spot_check.plan(["cmd/orpheum/x.go"], MODULE, {f"{MODULE}/cmd/orpheum": {f"{MODULE}/z"}})
        self.assertEqual(spot.lint_packages, [f"{MODULE}/cmd/orpheum"])
        previous = os.getcwd()
        os.chdir(REPO)
        try:
            commands = [run.command for run in spot_check.runs(spot, MODULE)]
        finally:
            os.chdir(previous)
        self.assertIn(["golangci-lint", "run", "--allow-serial-runners", "--build-tags", "integration", "./cmd/orpheum"],
                      commands)

    def test_a_deleted_package_is_not_linted(self):
        spot = spot_check.plan(["internal/gone/x.go"], MODULE, {})
        commands = [run.command for run in spot_check.runs(spot, MODULE)]
        self.assertFalse([c for c in commands if c[0] == "golangci-lint"])

    def test_a_change_to_a_file_a_go_test_reads_runs_that_package_and_lints_nothing(self):
        readers = {"web/packages/sdk/src": {f"{MODULE}/internal/r"}, "docs/users/install.md": {f"{MODULE}/d"},
                   "internal/store/sqlcgen/*.sql.go": {f"{MODULE}/internal/s"}}
        spot = spot_check.plan(["web/packages/sdk/src/rtc-request.ts"], MODULE, {}, readers=readers)
        self.assertEqual(spot.go_packages, [f"{MODULE}/internal/r"])
        self.assertEqual(spot.lint_packages, [])
        self.assertEqual(spot_check.plan(["docs/users/install.md"], MODULE, {}, readers=readers).go_packages,
                         [f"{MODULE}/d"])
        self.assertEqual(spot_check.plan(["internal/store/sqlcgen/q.sql.go"], MODULE, {}, readers=readers).go_packages,
                         [f"{MODULE}/internal/s", f"{MODULE}/internal/store/sqlcgen"])
        self.assertEqual(spot_check.plan(["web/packages/sdk/srcx/a.ts", "docs/users/other.md"], MODULE, {},
                                         readers=readers).go_packages, [], "a sibling of what is read is not it")


class GoTestReaders(unittest.TestCase):
    def setUp(self):
        import tempfile  # noqa: PLC0415
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: subprocess.run(["rm", "-rf", str(self.root)], check=False))
        self.cwd = os.getcwd()
        os.chdir(self.root)
        self.addCleanup(os.chdir, self.cwd)

    def readers(self, files: dict[str, str]) -> dict[str, list[str]]:
        for name, text in files.items():
            Path(name).parent.mkdir(parents=True, exist_ok=True)
            Path(name).write_text(text)
        return {path: sorted(packages) for path, packages in
                spot_check.go_test_readers(MODULE, sorted(files)).items()}

    def test_a_climbing_join_or_literal_maps_what_it_names_to_the_package(self):
        found = self.readers({
            "internal/core/r/r_test.go": 'os.ReadFile(filepath.Join("..", "..", "..", "web", "sdk",\n "src", file))\n'
                                         'const page = "../../../docs/users/install.md"\n',
            "internal/s/s_test.go": 'filepath.Glob(filepath.Join("..", "sqlcgen", "*.sql.go"))\n',
        })
        self.assertEqual(found, {"web/sdk/src": [f"{MODULE}/internal/core/r"],
                                 "docs/users/install.md": [f"{MODULE}/internal/core/r"],
                                 "internal/sqlcgen/*.sql.go": [f"{MODULE}/internal/s"]})

    def test_its_own_package_the_root_and_what_names_no_climb_are_left_out(self):
        found = self.readers({
            "internal/a/a_test.go": 'filepath.Join("..", "a", "testdata")\nname := "../../" + route.Path()\n'
                                    'filepath.Join("..", "..", "..", "outside")\nfilepath.Join(root, "..", "x")\n'
                                    'filepath.Join("testdata", "y")\n',
        })
        self.assertEqual(found, {})


class Reporting(unittest.TestCase):
    def test_a_quick_steps_failure_is_said_while_a_slow_step_still_runs(self):
        # A lint failed in 18 s but was read only once vitest ended, 106 s in (the owner, 2026-12-31).
        import tempfile
        from contextlib import redirect_stdout
        said_at = Path(tempfile.mkdtemp(prefix="spot-said-")) / "said"
        # The slow step waits for the quick one's failure to be said: 0 once it is, 3 after 10 s without.
        waits = ("import pathlib, sys, time\n"
                 "end = time.monotonic() + 10\n"
                 "while time.monotonic() < end:\n"
                 f"    if pathlib.Path({str(said_at)!r}).exists(): sys.exit(0)\n"
                 "    time.sleep(0.05)\n"
                 "sys.exit(3)\n")
        slow = spot_check.Run("the slow step", [sys.executable, "-c", waits])
        quick = spot_check.Run("the quick step", [sys.executable, "-c", "print('the lint said no'); raise SystemExit(1)"])

        class Watching(io.StringIO):
            def write(self, text: str) -> int:
                if "the lint said no" in text:
                    said_at.touch()
                return super().write(text)

        out = Watching()
        with redirect_stdout(out):
            results = spot_check.execute_all([slow, quick], jobs=2)
        self.assertEqual([run.label for run, _, _, _ in results], ["the slow step", "the quick step"])
        self.assertEqual([status for _, status, _, _ in results], [0, 1])
        said = out.getvalue()
        self.assertLess(said.index("spot: the quick step: FAILED"), said.index("spot: the slow step: passed"))


class Wiring(unittest.TestCase):
    def test_make_spot_runs_it_and_help_lists_it(self):
        makefile = (REPO / "Makefile").read_text()
        self.assertRegex(makefile, r"(?m)^spot:.*\n(\t.*\n)*\t.*scripts/spot_check\.py")
        recipe = makefile.split("\nspot: ", 1)[1].split("\n\n", 1)[0]
        self.assertIn("scripts/in_dev_image.py spot", recipe, "in the gate's container, as make check")
        listed = subprocess.run(["make", "-f", str(REPO / "Makefile"), "help"], capture_output=True, text=True,
                                check=True, cwd=REPO).stdout
        self.assertIn("  spot ", listed)
        self.assertIn("  cover ", listed, "and the targets of the Makefile's parts in mk/, unprefixed")
        self.assertEqual(spot_check.DEFAULT_JOBS, 2, "two runs at once by default, beside staging")


class Record(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.passes = Path(tempfile.mkdtemp(prefix="spot-passes-")) / "passes"

    def spot(self, chosen, ran: list[str], tree: str = "tree-1", status: int = 0, failing: str = "",
             again: bool = False, said: list | None = None) -> int:
        from unittest import mock

        import gate_audit
        planned = chosen if isinstance(chosen, list) else [chosen]

        def execute(run):  # type: ignore[no-untyped-def]
            ran.append(run.label)
            return run, 1 if run.label == failing else status, 0.1, f"output of {run.label}"
        with mock.patch.object(spot_check, "changed_paths", lambda base: ["web/a.ts"]), \
                mock.patch.object(spot_check, "plan", lambda *a, **k: spot_check.Plan()), \
                mock.patch.object(spot_check, "runs", lambda *a: list(planned)), \
                mock.patch.object(spot_check, "execute", execute), \
                mock.patch.object(spot_check, "journal_web_run", lambda *a: None), \
                mock.patch.object(spot_check.gate_runs, "tree", lambda: tree), \
                mock.patch.object(spot_check.gate_runs, "record", lambda record: None), \
                mock.patch.object(gate_audit, "decided", lambda step, why: None), \
                mock.patch.object(spot_check, "passes_path", lambda: self.passes), \
                mock.patch.object(sys, "argv", ["spot_check.py", *(["--again"] if again else [])]), \
                mock.patch("sys.stdout", new_callable=io.StringIO) as out:
            done = spot_check.main()
        if said is not None:
            said.append(out.getvalue())
        return done

    def test_a_tree_that_passed_the_same_runs_is_not_run_again_but_another_tree_or_choice_is(self):
        # The owner, 2026-12-22: "agreed" to the spot audit's proposal, keyed by tree and the runs chosen.
        ran: list[str] = []
        web = spot_check.Run("vitest, 1 test file(s)", ["vitest", "a.test.ts"])
        self.assertEqual((self.spot(web, ran), self.spot(web, ran)), (0, 0))
        self.assertEqual(ran, ["vitest, 1 test file(s)"], "the second run on the passed tree runs nothing")
        self.spot(spot_check.Run("vitest, 2 test file(s)", ["vitest", "a.test.ts", "b.test.ts"]), ran)
        self.spot(web, ran, tree="tree-2")
        self.assertEqual(ran, ["vitest, 1 test file(s)", "vitest, 2 test file(s)", "vitest, 1 test file(s)"])

    def test_only_the_runs_not_yet_passed_on_the_tree_run_though_the_choice_as_a_whole_changed(self):
        # The owner, 2026-12-27: "yes" to the spot audit's proposal, each run kept by the tree and its command.
        ran: list[str] = []
        go = spot_check.Run("go test, 1 package(s)", ["go", "test", "./a"])
        web = spot_check.Run("vitest, 1 test file(s)", ["vitest", "a.test.ts"])
        lint = spot_check.Run("eslint, 1 file(s)", ["eslint", "a.ts"], cwd="web")
        self.assertEqual(self.spot(web, ran), 0)
        self.assertEqual(self.spot([go, web], ran), 0)
        self.assertEqual(ran, ["vitest, 1 test file(s)", "go test, 1 package(s)"], "the web tests passed already")
        self.assertEqual(self.spot([go, web, lint], ran, failing="eslint, 1 file(s)"), 1)
        self.assertEqual(self.spot([go, web, lint], ran, again=True), 0)
        self.assertEqual(ran[2:], ["eslint, 1 file(s)", "eslint, 1 file(s)"],
                         "a failed run runs again, and those that passed beside it do not")

    def test_a_listed_run_runs_only_the_items_no_pass_on_the_tree_has_vouched_for(self):
        # The owner, 2027-01-01: "go with your recommendations", the spot audits' proposal of 12-30:
        # the same tree against another commit lists other files, and its passed ones ran again.
        ran: list[str] = []

        def vitest(*files: str) -> spot_check.Run:
            return spot_check.listed("vitest, {} test file(s)", "vitest", list(files), lambda some: ["vitest", *some])
        commands: list[list[str]] = []
        original = spot_check.execute_all

        def execute_all(planned, jobs):  # type: ignore[no-untyped-def]
            commands.extend(run.command for run in planned)
            return original(planned, jobs)
        from unittest import mock
        with mock.patch.object(spot_check, "execute_all", execute_all):
            self.assertEqual(self.spot(vitest("a.test.ts", "b.test.ts", "c.test.ts"), ran), 0)
            self.assertEqual(self.spot(vitest("b.test.ts", "a.test.ts"), ran), 0)
            self.assertEqual(self.spot(vitest("a.test.ts", "d.test.ts"), ran), 0)
            self.assertEqual(self.spot(vitest("a.test.ts", "d.test.ts"), ran, tree="tree-2"), 0)
        self.assertEqual(commands, [["vitest", "a.test.ts", "b.test.ts", "c.test.ts"], ["vitest", "d.test.ts"],
                                    ["vitest", "a.test.ts", "d.test.ts"]],
                         "a subset of passed files runs nothing, a new file runs alone, another tree runs all")
        self.assertEqual(ran[1], "vitest, 1 test file(s)", "the narrowed run's label counts what it runs")
        eslint = spot_check.listed("eslint, {} file(s)", "eslint", ["a.test.ts"], lambda some: ["eslint", *some])
        self.assertEqual(self.spot(eslint, ran), 0)
        self.assertEqual(ran[-1], "eslint, 1 file(s)", "another tool's pass of the same file vouches for nothing")

    def test_a_listed_run_that_failed_keeps_no_pass_for_its_items(self):
        ran: list[str] = []
        lint = spot_check.listed("golangci-lint, {} package(s)", "golangci-lint", ["./a", "./b"],
                                 lambda some: ["golangci-lint", "run", *some])
        self.assertEqual(self.spot(lint, ran, status=1), 1)
        self.assertEqual(self.spot(spot_check.listed("golangci-lint, {} package(s)", "golangci-lint", ["./a"],
                                                     lambda some: ["golangci-lint", "run", *some]), ran), 0)
        self.assertEqual(ran, ["golangci-lint, 2 package(s)", "golangci-lint, 1 package(s)"])

    def test_the_runs_made_over_files_and_packages_are_listed(self):
        spot = spot_check.Plan(go_packages=["example.com/m/a"], go_checked=["example.com/m/b"])
        made = spot_check.runs(spot, "example.com/m")
        self.assertEqual([(run.tool, run.items) for run in made], [("go test", ["./a"]), ("go vet", ["./b"])])
        self.assertEqual(made[1].over(["./c"]).command, ["go", "vet", "./c"])

    def test_a_failed_run_is_kept_as_no_pass_so_the_next_runs_again(self):
        ran: list[str] = []
        web = spot_check.Run("vitest, 1 test file(s)", ["vitest", "a.test.ts"])
        self.assertEqual((self.spot(web, ran, status=1), self.spot(web, ran, again=True)), (1, 0))
        self.assertEqual(ran, ["vitest, 1 test file(s)", "vitest, 1 test file(s)"])

    def test_a_tree_that_failed_prints_its_failure_and_fails_at_once_unless_asked_again(self):
        # The owner, 2026-12-28: "agreed on the gate change", the spot audit's proposal of that day.
        ran: list[str] = []
        said: list[str] = []
        go = spot_check.Run("go test, 1 package(s)", ["go", "test", "./a"])
        web = spot_check.Run("vitest, 1 test file(s)", ["vitest", "a.test.ts"])
        self.assertEqual(self.spot([go, web], ran, failing="vitest, 1 test file(s)"), 1)
        self.assertEqual(self.spot([go, web], ran, said=said), 1)
        self.assertEqual(ran, ["go test, 1 package(s)", "vitest, 1 test file(s)"], "the failed tree runs nothing")
        self.assertIn("output of vitest, 1 test file(s)", said[0], "the kept failure is printed")
        self.assertIn("make spot AGAIN=1", said[0])
        self.assertEqual(self.spot([go, web], ran, tree="tree-2"), 0, "a changed tree runs")
        self.assertEqual(self.spot([go, web], ran, again=True), 0, "asked again, the failed run runs")
        self.assertEqual(ran[2:], ["go test, 1 package(s)", "vitest, 1 test file(s)", "vitest, 1 test file(s)"])
        self.assertEqual(self.spot([go, web], ran), 0, "a pass forgets the failure")
        self.assertEqual(len(ran), 5)

    def test_a_runs_record_names_the_tree_it_ran_on_and_its_choices_are_recorded_for_the_audit(self):
        from unittest import mock

        import gate_audit
        from web_tests import Why
        recorded, said = [], []
        web = spot_check.Run("vitest, 1 test file(s)", ["true"], why=Why(reason="the tests the changes reach"))
        with mock.patch.object(spot_check, "changed_paths", lambda base: ["web/a.ts"]), \
                mock.patch.object(spot_check, "plan", lambda *a, **k: spot_check.Plan(not_run=["browser tests"])), \
                mock.patch.object(spot_check, "runs", lambda *a: [web]), \
                mock.patch.object(spot_check, "journal_web_run", lambda *a: None), \
                mock.patch.object(spot_check.gate_runs, "tree", lambda: "tree-1"), \
                mock.patch.object(spot_check.gate_runs, "record", recorded.append), \
                mock.patch.object(gate_audit, "decided", lambda step, why: said.append((step, why))), \
                mock.patch.object(spot_check, "passes_path", lambda: self.passes), \
                mock.patch.object(sys, "argv", ["spot_check.py"]), mock.patch("sys.stdout"):
            self.assertEqual(spot_check.main(), 0)
        self.assertEqual(recorded[0]["tree"], "tree-1")
        self.assertEqual(said, [("spot vitest, 1 test file(s)", "the tests the changes reach"),
                                ("spot", "not run here: browser tests")])

    def test_a_failed_runs_record_names_the_runs_and_the_tests_that_failed(self):
        go = spot_check.Run("go test, 1 package(s)", ["go", "test"])
        lint = spot_check.Run("go lint", ["lint"])
        results = [(go, 1, 2.0, "--- FAIL: TestPlays (0.01s)\nFAIL\texample.com/m/internal/a\t0.1s\n"),
                   (lint, 0, 1.0, "0 issues.\n")]
        self.assertEqual(spot_check.what_failed(results),
                         {"failedSteps": ["go test, 1 package(s)"], "failedTests": ["TestPlays"]})
        self.assertEqual(spot_check.what_failed([(lint, 0, 1.0, "")]), {}, "a pass records nothing failed")


if __name__ == "__main__":
    unittest.main()


class WebTests(unittest.TestCase):
    """The web tests the spot check runs are make check's for the change (web_tests.command_for): by
    depth 1 alone, a gallery test reading a changed component's markup through the page drawing it ran
    first in check-pr (the owner, 2026-11-24)."""

    def in_scratch(self, answers: list, typescript: bool = True):  # type: ignore[no-untyped-def]
        """A scratch web client holding a.tsx and its tests, and a reach giving answers' last."""
        import tempfile
        asked: list[tuple] = []

        def reach(base, changed, suite, typescript, depth=None, by=None):  # type: ignore[no-untyped-def]
            asked.append((base, changed, suite.step, depth))
            return answers[-1], ""
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        src = Path(scratch.name) / "web/apps/web/src"
        src.mkdir(parents=True)
        if typescript:
            (Path(scratch.name) / "web/node_modules/typescript").mkdir(parents=True)
        (src / "a.tsx").write_text("export const a = 1;\n")
        (src / "a.test.tsx").write_text('import { a } from "./a.tsx";\n')
        (src / "a.browser.test.tsx").write_text('import { a } from "./a.tsx";\n')
        saved = Path.cwd()
        os.chdir(scratch.name)
        self.addCleanup(os.chdir, saved)
        return reach, asked

    def test_a_source_runs_every_unit_test_make_check_would_for_it_at_any_distance(self):
        answers: list = [["apps/web/src/ui-gallery.test.tsx", "apps/web/src/a.browser.test.tsx"]]
        reach, asked = self.in_scratch(answers)
        run = spot_check.web_test_run(["web/apps/web/src/a.tsx"], "base", reach)
        assert isinstance(run, spot_check.Run)
        self.assertEqual(run.command, [*spot_check.UNIT.named, "apps/web/src/ui-gallery.test.tsx"],
                         "what the reach names, the browser suite's left to make check")
        self.assertEqual(asked, [("base", ["apps/web/src/a.tsx"], "web-test", None)], "no depth: make check's reach")
        answers.append(None)
        run = spot_check.web_test_run(["web/apps/web/src/a.tsx"], "base", reach)
        assert isinstance(run, spot_check.Run)
        self.assertEqual(run.command, [*spot_check.UNIT.related, "apps/web/src/a.tsx"],
                         "a reach that cannot tell: vitest related, as make check")
        answers.append(["*"])
        self.assertEqual(spot_check.web_test_run(["web/apps/web/src/a.tsx"], "base", reach), spot_check.WHOLE_WEB_SUITE)
        answers.append(["apps/web/src/a.test.tsx"])
        run = spot_check.web_test_run(["web/apps/web/src/gone.tsx"], "base", reach)
        assert isinstance(run, spot_check.Run)
        self.assertEqual(run.command, [*spot_check.UNIT.named, "apps/web/src/a.test.tsx"],
                         "a deleted source: the tests the reach finds loaded it at the base")
        self.assertEqual(asked[-1], ("base", ["apps/web/src/gone.tsx"], "web-test", None))
        self.assertEqual(spot_check.web_test_run(["web/apps/web/src/gone.svg"], "base", reach),
                         spot_check.WHOLE_WEB_SUITE, "a deleted file the reach does not read: every test")
        self.assertEqual(len(asked), 4, "a deleted image is not asked of the reach")
        answers.append(["apps/web/src/a.test.tsx"])
        run = spot_check.web_test_run(["web/apps/web/src/gone.css"], "base", reach)
        assert isinstance(run, spot_check.Run)
        self.assertEqual(run.command, [*spot_check.UNIT.named, "apps/web/src/a.test.tsx"],
                         "a deleted stylesheet: the tests the reach finds loaded it at the base")
        self.assertEqual(spot_check.WHOLE_WEB_SUITE,
                         "the whole web unit suite, which a deleted web file neither a source nor a stylesheet, "
                         "or one every web test reads, calls for (`make check`)",
                         "what spot says of the whole suite: a deleted source or stylesheet no longer calls for it")

    def test_a_change_the_reach_cannot_follow_runs_vitest_related_as_make_check_does(self):
        # No TypeScript to read with: a changed test and a source go to vitest related, test and all.
        reach, asked = self.in_scratch([[]], typescript=False)
        run = spot_check.web_test_run(["web/apps/web/src/a.tsx"], "base", reach)
        assert isinstance(run, spot_check.Run)
        self.assertEqual(run.command, [*spot_check.UNIT.related, "apps/web/src/a.tsx"])
        run = spot_check.web_test_run(["web/apps/web/src/a.test.tsx", "web/apps/web/src/a.tsx"], "base", reach)
        assert isinstance(run, spot_check.Run)
        self.assertEqual(run.command, [*spot_check.UNIT.related, "apps/web/src/a.test.tsx", "apps/web/src/a.tsx"])
        self.assertEqual(asked, [])

    def test_a_browser_mode_test_is_left_to_make_check_and_named_not_run(self):
        # A commit of browser tests alone ran the plain vitest, which excludes them, and failed on no
        # test file (2026-10-30).
        reach, _ = self.in_scratch([["apps/web/src/a.browser.test.tsx"]])
        self.assertIsNone(spot_check.web_test_run(["web/apps/web/src/a.browser.test.tsx"], "base", reach))
        planned = spot_check.plan(["web/apps/web/src/a.browser.test.tsx"], "m", {})
        self.assertIn("browser-mode tests, which run in a browser (`make check`)", planned.not_run)

    def test_the_type_check_and_the_lint_of_the_changed_files_run_for_the_webs_typescript(self):
        # A needless `!` failed check-pr's lint, a round of it (the owner, 2026-11-24).
        lint = "web/apps/web/src/offer-card.tsx"  # this repository's own: a file the lint can read
        spot = spot_check.plan([lint, "web/apps/web/src/offer-card.css", "web/tsconfig.json"], MODULE, {})
        runs = {run.label: run for run in spot_check.runs(spot, MODULE)}
        self.assertEqual(runs["the web type check"].command, spot_check.WEB_TYPECHECK)
        self.assertEqual(runs["the web type check"].command[2], "web-typecheck", "make check's record, to share its pass")
        linted = runs["the web lint, 1 file(s)"]
        self.assertEqual(linted.command, [*spot_check.WEB_LINT, "apps/web/src/offer-card.tsx"])
        self.assertEqual(linted.cwd, "web", "eslint finds its configuration from web/")
        labels = [run.label for run in spot_check.runs(spot_check.plan(["docs/a.md"], MODULE, {}), MODULE)]
        self.assertFalse([label for label in labels if "web" in label], "nothing of the web's for a document")
