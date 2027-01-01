# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for revert_red_known.py: a red revert is taken again only for the same blobs over the
# ABOUTME: same trees of what its run read, and a probe takes it without running unless told to trust none;
# ABOUTME: a green is kept for its part, and the tests an earlier red failed are tried first.
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_revert_red as rr  # noqa: E402
import revert_red_known as known  # noqa: E402
from gitrepo import Repo  # noqa: E402


class DirsRead(unittest.TestCase):
    def test_a_runs_directories_are_its_go_packages_the_web_client_or_the_scripts(self):
        self.assertEqual(known.dirs_read(["go", "test", "-failfast", "./internal/a/...", "./internal/b"]),
                         ["internal/a", "internal/b"])
        self.assertEqual(known.dirs_read(["npx", "--prefix", "web", "vitest", "related", "x.ts"]), ["web"])
        self.assertEqual(known.dirs_read([sys.executable, "/r/scripts/py_tests.py"]), ["scripts", ".claude/hooks"])
        self.assertEqual(known.dirs_read(["go", "vet", "./..."]), [])


class Known(unittest.TestCase):
    def setUp(self):
        self.repo = Repo({"internal/a/a.go": "package a\n", "internal/a/a_test.go": "package a\n",
                          "internal/b/b.go": "package b\n"})
        self.base = self.repo.commit("base")
        self.head = self.repo.commit("change a", {"internal/a/a.go": "package a\n\nvar x = 1\n"})
        self.root = str(self.repo.root)
        self.key = known.revert_key(self.root, self.base, self.head, ["internal/a/a.go"])

    def remember(self) -> None:
        known.remember(self.root, self.head, self.key, ["go", "test", "./internal/a/..."], "RED_TEST", "a test fails")

    def test_a_red_is_known_while_what_its_run_read_is_unchanged(self):
        with self.repo.cwd():
            self.remember()
            later = self.repo.commit("change b", {"internal/b/b.go": "package b\n\nvar y = 2\n"})
            self.assertEqual(known.known(self.root, later, self.key)["verdict"], "RED_TEST")

    def test_a_red_is_not_known_once_a_test_it_ran_changed(self):
        with self.repo.cwd():
            self.remember()
            later = self.repo.commit("weaken", {"internal/a/a_test.go": "package a\n\nvar nothing = 0\n"})
            self.assertIsNone(known.known(self.root, later, self.key))

    def test_a_verdict_outlives_a_change_of_go_comments_alone_unless_its_runs_read_the_source_as_text(self):
        # The gate audit of 2026-12-28: two reworded doc.go files made two 355 s verdicts stale.
        with self.repo.cwd():
            self.remember()
            reworded = self.repo.commit("docs", {"internal/a/a_test.go": "// A doc.\n\n// More.\npackage a\n"})
            self.assertEqual(known.known(self.root, reworded, self.key)["verdict"], "RED_TEST")
            known.remember(self.root, self.head, self.key, ["go", "test", "./internal/a/..."], "RED_TEST", "x",
                           reads=["internal/a", "internal/archtest"])
            self.assertIsNone(known.known(self.root, reworded, self.key), "archtest reads the source as text")

    def test_a_web_files_browser_verdict_outlives_a_server_change_and_not_a_web_one(self):
        # The gate audit of 2026-12-30: a stylesheet's green went stale for Go commits alone (D889 §3).
        repo = Repo({"web/a.css": "a {}\n", "web/b.ts": "export {};\n", "cmd/c.go": "package c\n"})
        base = repo.commit("base")
        head = repo.commit("sheet", {"web/a.css": "a { color: red; }\n"})
        root = str(repo.root)
        key = known.revert_key(root, base, head, ["web/a.css"])
        with repo.cwd():
            known.remember(root, head, key, [["make", "browser-tier"]], "GREEN", "green", known.STYLESHEETS_TOGETHER,
                           reads=known.web_file_browser_runs_read())
            server = repo.commit("server", {"cmd/c.go": "package c\n\nvar x = 1\n"})
            self.assertEqual(known.known(root, server, key, known.STYLESHEETS_TOGETHER)["verdict"], "GREEN")
            client = repo.commit("client", {"web/b.ts": "export const y = 2;\n"})
            self.assertIsNone(known.known(root, client, key, known.STYLESHEETS_TOGETHER))

    def test_a_red_is_not_known_for_another_revert_of_the_file(self):
        with self.repo.cwd():
            self.remember()
            later = self.repo.commit("again", {"internal/a/a.go": "package a\n\nvar x = 2\n"})
            other = known.revert_key(self.root, self.base, later, ["internal/a/a.go"])
            self.assertIsNone(known.known(self.root, later, other))

    def test_a_probe_takes_a_known_red_without_running_and_trusting_none_runs(self):
        with self.repo.cwd():
            self.remember()
            change = rr.Change("internal/a/a.go", "M")
            taken = rr.probe_unclaimed(self.root, self.base, self.head, change, 60)
            self.assertEqual(taken.verdict, "RED_TEST")
            self.assertIn("as its probe at", taken.detail)
            rr.TRUST_RECORD = False
            try:
                ran = rr.probe_unclaimed(self.root, self.base, self.head, change, 60)
            finally:
                rr.TRUST_RECORD = True
            self.assertNotIn("as its probe at", ran.detail)


    def test_a_green_is_known_for_its_part_alone_and_never_hides_a_red(self):
        with self.repo.cwd():
            known.remember(self.root, self.head, self.key, [["go", "test", "./internal/a"]], "GREEN", "green",
                           rr.BROWSER_DEFERRED)
            self.assertEqual(known.known(self.root, self.head, self.key, rr.BROWSER_DEFERRED)["verdict"], "GREEN")
            self.assertIsNone(known.known(self.root, self.head, self.key, rr.BROWSER_ONLY),
                              "a green in the code part says nothing of the browser part's runs")
            self.remember()
            self.assertEqual(known.known(self.root, self.head, self.key, rr.BROWSER_DEFERRED)["verdict"], "RED_TEST")

    def test_the_record_drops_the_verdict_kept_longest_ago_whatever_its_path(self):
        # The record is written with its keys sorted; dropped by that order, every Go, Python and
        # cast receiver verdict went at the next write (check-pr of 2026-12-20).
        with self.repo.cwd(), mock.patch.object(known, "KEPT", 2):
            for key in ("z/kept first", "a/kept second", "m/kept third"):
                known.remember(self.root, self.head, key, ["go", "test", "./internal/a/..."], "RED_TEST", "red")
            self.assertIsNone(known.known(self.root, self.head, "z/kept first"))
            self.assertEqual(known.known(self.root, self.head, "a/kept second")["verdict"], "RED_TEST")
            self.assertEqual(known.known(self.root, self.head, "m/kept third")["verdict"], "RED_TEST")

    def test_a_green_whose_runs_read_something_unknown_is_not_kept(self):
        with self.repo.cwd():
            known.remember(self.root, self.head, self.key, [["go", "test", "./internal/a"], ["make", "browser-tier"]],
                           "GREEN", "green", rr.BROWSER_INLINE)
            self.assertIsNone(known.known(self.root, self.head, self.key, rr.BROWSER_INLINE))

    def test_each_runs_lookups_are_journaled_with_why_each_file_was_tested_the_background_probes_marked(self):
        # The owner, 2026-12-20: what triggered each test, and was it justified? And
        # revert-red-cost-2026-12-19.md: does check-pr probe what the background had not reached, or
        # what changed after it probed?
        import revert_red_timings as timings
        known.LOOKED_UP.clear()  # what another test in the process looked up and no run's end logged
        with self.repo.cwd():
            with mock.patch.dict("os.environ", {rr.background_probe.IN_BACKGROUND: "1"}):
                self.remember()
            known.known(self.root, self.head, self.key, path="internal/a/a.go")
            known.known(self.root, self.head, "another revert", path="internal/b/b.go")
            spent = timings.Timings()
            spent.note_probe("internal/b/b.go", 12.0)
            spent.runs["internal/b/b.go"] = [timings.Run("go test", 11.0, 0.0, False)]
            timings.keep(spent, self.base, self.head, 20.0, 6, {"internal/b/b.go": "RED_TEST"})  # a run's end
            later = self.repo.commit("weaken", {"internal/a/a_test.go": "package a\n\nvar nothing = 0\n"})
            known.known(self.root, later, self.key, path="internal/a/a.go")
            with mock.patch.dict("os.environ", {rr.background_probe.IN_BACKGROUND: "1"}):
                timings.log_lookups(timings.Timings(), self.base, later, 1.0, 2)
            again = self.repo.commit("again", {"internal/a/a.go": "package a\n\nvar x = 2\n"})
            known.known(self.root, again, known.revert_key(self.root, self.base, again, ["internal/a/a.go"]),
                        path="internal/a/a.go")
            timings.log_lookups(timings.Timings(), self.base, again, 30.0, 6, {"internal/a/a.go": "GREEN"})
            log = known.last_run.record_path(known.GATE, timings.LOOKUPS_LOG).read_text().splitlines()
        runs = [json.loads(line) for line in log]
        self.assertEqual([run.get("background", False) for run in runs], [False, True, False])
        self.assertEqual(runs[0]["files"], [
            {"path": "internal/a/a.go", "found": "kept", "at": self.head, "byBackground": True, "seconds": 0.0},
            {"path": "internal/b/b.go", "found": "unprobed", "why": "never probed", "seconds": 12.0,
             "verdict": "RED_TEST", "changedBy": [], "runs": [{"kind": "go test", "seconds": 11.0, "passed": False}]}])
        self.assertEqual(runs[1]["files"], [
            {"path": "internal/a/a.go", "found": "stale", "at": self.head, "byBackground": True, "was": "RED_TEST",
             "changed": ["internal/a/a_test.go"], "seconds": 0.0, "changedBy": ["change a"], "runs": []}])
        self.assertEqual(runs[2]["files"], [
            {"path": "internal/a/a.go", "found": "unprobed", "why": "its own change has no verdict yet",
             "lastAt": self.head, "lastWas": "RED_TEST", "seconds": 0.0, "verdict": "GREEN",
             "changedBy": ["again", "change a"], "runs": []}])
        self.assertEqual((runs[2]["head"], runs[2]["jobs"]), (again, 6))


class GoReads(unittest.TestCase):
    """A Go run read every package it compiled, not only those it named (the caching audit, finding 3)."""

    def test_a_red_is_not_known_once_a_package_its_tests_import_changed(self):
        repo = Repo({"go.mod": "module m\n\ngo 1.26\n",
                     "internal/a/a.go": 'package a\n\nimport "m/internal/c"\n\nvar X = c.Y\n',
                     "internal/c/c.go": "package c\n\nvar Y = 1\n", "internal/d/d.go": "package d\n"})
        base = repo.commit("base")
        head = repo.commit("change a", {"internal/a/a.go": 'package a\n\nimport "m/internal/c"\n\nvar X = c.Y + 1\n'})
        root = str(repo.root)
        key = known.revert_key(root, base, head, ["internal/a/a.go"])
        with repo.cwd():
            known.remember(root, head, key, ["go", "test", "./internal/a"], "RED_TEST", "a test fails")
            unrelated = repo.commit("change d", {"internal/d/d.go": "package d\n\nvar Z = 0\n"})
            self.assertIsNotNone(known.known(root, unrelated, key))
            imported = repo.commit("change c", {"internal/c/c.go": "package c\n\nvar Y = 2\n"})
            self.assertIsNone(known.known(root, imported, key))


class WebReads(unittest.TestCase):
    """A web red is kept by the modules of the tests it failed, not the whole web client (the owner,
    2026-10-30: every web commit threw every web red away)."""

    def test_a_web_red_outlives_a_change_elsewhere_in_the_client_and_not_one_its_test_imports(self):
        src = "web/apps/web/src"
        repo = Repo({f"{src}/a.ts": "export const a = 1;\n", f"{src}/a.test.ts": 'import { a } from "./a.ts";\na;\n',
                     f"{src}/b.ts": "export const b = 1;\n", f"{src}/c.ts": "export const c = 1;\n"})
        base = repo.commit("base")
        head = repo.commit("change a", {f"{src}/a.ts": "export const a = 2;\n"})
        root = str(repo.root)
        key = known.revert_key(root, base, head, [f"{src}/a.ts"])
        with repo.cwd():
            known.remember(root, head, key, ["npx", "--prefix", "web", "vitest", "related", "a.ts"], "RED_TEST",
                           "a test fails", output=" FAIL  apps/web/src/a.test.ts > a > is two\n")
            elsewhere = repo.commit("change b", {f"{src}/b.ts": "export const b = 2;\n"})
            self.assertEqual(known.known(root, elsewhere, key)["verdict"], "RED_TEST")
            weakened = repo.commit("weaken", {f"{src}/a.test.ts": 'import { a } from "./a.ts";\n'})
            self.assertIsNone(known.known(root, weakened, key))

    def test_a_web_red_vitest_printed_in_colour_is_kept_by_its_tests_modules_too(self):
        # vitest's own line in colour, its project between spaces rather than bars: read raw, 212 of a
        # check-pr's 221 stale lookups were web reds kept by the whole client (2026-12-20).
        src = "web/apps/web/src"
        repo = Repo({f"{src}/a.ts": "export const a = 1;\n", f"{src}/a.test.ts": 'import { a } from "./a.ts";\na;\n',
                     f"{src}/b.ts": "export const b = 1;\n"})
        base = repo.commit("base")
        head = repo.commit("change a", {f"{src}/a.ts": "export const a = 2;\n"})
        root = str(repo.root)
        key = known.revert_key(root, base, head, [f"{src}/a.ts"])
        coloured = ("\x1b[41m\x1b[1m FAIL \x1b[22m\x1b[49m \x1b[30m\x1b[43m fast \x1b[49m\x1b[39m "
                    "apps/web/src/a.test.ts\x1b[2m > \x1b[22mis two\n")
        with repo.cwd():
            known.remember(root, head, key, known.commands.vitest("run", "apps/web/src/a.test.ts"), "RED_TEST",
                           "a test fails", output=coloured)
            elsewhere = repo.commit("change b", {f"{src}/b.ts": "export const b = 2;\n"})
            self.assertEqual(known.known(root, elsewhere, key)["verdict"], "RED_TEST")

    def test_a_web_red_whose_output_names_no_test_keeps_the_whole_client(self):
        src = "web/apps/web/src"
        repo = Repo({f"{src}/a.ts": "export const a = 1;\n", f"{src}/b.ts": "export const b = 1;\n"})
        base = repo.commit("base")
        head = repo.commit("change a", {f"{src}/a.ts": "export const a = 2;\n"})
        root = str(repo.root)
        key = known.revert_key(root, base, head, [f"{src}/a.ts"])
        with repo.cwd():
            known.remember(root, head, key, ["npx", "--prefix", "web", "vitest", "related", "a.ts"], "RED_TEST",
                           "a test fails", output="Error: something\n")
            elsewhere = repo.commit("change b", {f"{src}/b.ts": "export const b = 2;\n"})
            self.assertIsNone(known.known(root, elsewhere, key))

    def test_a_type_check_red_outlives_a_change_to_a_file_apart_and_not_one_to_an_importer(self):
        # The gate audit of 2027-01-01: kept by the whole client, 122 type check reds went stale at
        # any web commit.
        src = "web/apps/web/src"
        repo = Repo({f"{src}/a.ts": "export const a = 1;\n", f"{src}/uses-a.ts": 'import { a } from "./a.ts";\na;\n',
                     f"{src}/b.ts": "export const b = 1;\n", "web/tsconfig.json": "{}\n"})
        base = repo.commit("base")
        head = repo.commit("change a", {f"{src}/a.ts": "export const a = 2;\n"})
        root = str(repo.root)
        key = known.revert_key(root, base, head, [f"{src}/a.ts"])
        with repo.cwd():
            known.remember(root, head, key, rr.TYPECHECK, "RED_BUILD", "the type check fails",
                           output="src/uses-a.ts(1,10): error TS2305\n", reverted=[f"{src}/a.ts"])
            apart = repo.commit("change b", {f"{src}/b.ts": "export const b = 2;\n"})
            self.assertEqual(known.known(root, apart, key)["verdict"], "RED_BUILD")
            importer = repo.commit("change uses-a", {f"{src}/uses-a.ts": 'import { a } from "./a.ts";\nvoid a;\n'})
            self.assertIsNone(known.known(root, importer, key))

    def test_a_type_check_red_told_nothing_reverted_keeps_the_whole_client(self):
        src = "web/apps/web/src"
        repo = Repo({f"{src}/a.ts": "export const a = 1;\n", f"{src}/b.ts": "export const b = 1;\n"})
        base = repo.commit("base")
        head = repo.commit("change a", {f"{src}/a.ts": "export const a = 2;\n"})
        root = str(repo.root)
        key = known.revert_key(root, base, head, [f"{src}/a.ts"])
        with repo.cwd():
            known.remember(root, head, key, rr.TYPECHECK, "RED_BUILD", "the type check fails", output="")
            apart = repo.commit("change b", {f"{src}/b.ts": "export const b = 2;\n"})
            self.assertIsNone(known.known(root, apart, key))


GO_OUTPUT = """--- FAIL: TestPlayback_Stalls (0.20s)
    --- FAIL: TestPlayback_Stalls/sub (0.10s)
--- FAIL: TestPlayback_Starts (0.10s)
FAIL
FAIL\tgithub.com/kstenerud/orpheum/internal/core/api\t3.1s
ok  \tgithub.com/kstenerud/orpheum/internal/store\t1.0s
"""
VITEST_OUTPUT = " FAIL  |default| apps/web/src/play.test.tsx > the trail > goes up\n FAIL  apps/web/src/up-trail.browser.test.tsx\n"


class CaughtBefore(unittest.TestCase):
    def test_a_red_runs_failed_tests_are_read_by_package_and_file(self):
        failed = known.failed_tests(GO_OUTPUT + VITEST_OUTPUT, "github.com/kstenerud/orpheum")
        self.assertEqual(failed["go"], {"./internal/core/api": ["TestPlayback_Stalls", "TestPlayback_Starts"]})
        self.assertEqual(failed["vitest"], ["apps/web/src/play.test.tsx", "apps/web/src/up-trail.browser.test.tsx"])

    def test_a_browser_mode_runs_failed_files_are_named_and_rerun_in_browser_mode(self):
        # The test-regime audit of 2026-10-31, R5: unnamed, the confirming run was every browser-mode
        # test that imports the file, 224 s.
        output = (" \x1b[31mFAIL\x1b[39m  \x1b[46m chromium \x1b[49m apps/web/src/app-shell.browser.test.tsx > lays out\n"
                  " FAIL   firefox  apps/web/src/app-shell.browser.test.tsx > lays out\n")
        failed = known.failed_tests(output, "github.com/kstenerud/orpheum", known.commands.vitest("related", browser=True))
        self.assertEqual(failed, {"vitest": ["apps/web/src/app-shell.browser.test.tsx"]})
        runs = known.runs_of(failed)
        self.assertEqual(len(runs), 1)
        self.assertIn("vitest.browser.config.ts", runs[0].command)

    def test_a_project_printed_in_colour_between_spaces_is_no_file(self):
        output = "\x1b[41m\x1b[1m FAIL \x1b[22m\x1b[49m \x1b[30m\x1b[42m default \x1b[49m\x1b[39m apps/web/src/play.test.tsx\x1b[2m > \x1b[22mgoes\n"
        self.assertEqual(known.failed_tests(output, "github.com/kstenerud/orpheum"),
                         {"vitest": ["apps/web/src/play.test.tsx"]})

    def test_a_runs_failures_are_its_own_runners_alone(self):
        # A gate script's tests print vitest's and Go's failures as fixtures (check-pr, 2026-10-30).
        python_run = [sys.executable, "scripts/py_tests.py"]
        output = VITEST_OUTPUT + GO_OUTPUT + "--- test_revert_red_web.py failed ---\n"
        self.assertEqual(known.failed_tests(output, "github.com/kstenerud/orpheum", python_run),
                         {"python": ["test_revert_red_web.py"]})
        self.assertEqual(list(known.failed_tests(output, "github.com/kstenerud/orpheum",
                                                 known.commands.vitest("run"))), ["vitest"])

    def test_a_browser_tier_reds_failed_specs_are_named_and_rerun_alone(self):
        # research/check-pr-time-2026-12-31.md §2.2: unnamed, its confirming run was the whole tier, 197 s.
        output = ("  \x1b[31m✘\x1b[39m  11 [chromium] › web/e2e/through-discovery-realm.spec.ts:28:1 › signs in (1.1m)\n"
                  "  1) [chromium] › web/e2e/through-discovery-realm.spec.ts:28:1 › signs in \n"
                  "  2) [firefox] › shell.spec.ts:11:5 › the logo is home \n"
                  "  1 failed\n")
        failed = known.failed_tests(output, "github.com/kstenerud/orpheum", ["make", "browser-tier"])
        self.assertEqual(failed, {"playwright": ["shell.spec.ts", "through-discovery-realm.spec.ts"]})
        with mock.patch.object(known, "browser_tier_command", return_value=["make", "browser-tier"]):
            runs = known.runs_of(failed)
        self.assertEqual(len(runs), 1)
        self.assertEqual(runs[0].command, ["make", "browser-tier"])
        self.assertEqual(json.loads(runs[0].env[known.browser_map.ONLY_THESE_TESTS]),
                         ["shell.spec.ts", "through-discovery-realm.spec.ts"])
        # A vitest run's output naming a spec is not the browser tier's red.
        self.assertEqual(known.failed_tests(output, "", known.commands.vitest("run")), {})

    @staticmethod
    def tree_with(scratch: str, *files: str) -> str:
        for file in files:
            (Path(scratch) / file).parent.mkdir(parents=True, exist_ok=True)
            (Path(scratch) / file).write_text("")
        return scratch

    def test_a_later_probe_of_the_file_runs_them_first(self):
        record: dict = {}
        with mock.patch.object(known.last_run, "update", side_effect=lambda gate, name, change: record.update(change(dict(record)))), \
                mock.patch.object(known.last_run, "read", side_effect=lambda gate, name: record), \
                tempfile.TemporaryDirectory() as scratch:
            tree = self.tree_with(scratch, "internal/core/api/x_test.go", "web/apps/web/src/play.test.tsx",
                                  "web/apps/web/src/up-trail.browser.test.tsx")
            known.remember_failed("internal/core/api/x.go", GO_OUTPUT + VITEST_OUTPUT, "github.com/kstenerud/orpheum")
            runs = known.caught_before("internal/core/api/x.go", tree)
            self.assertEqual(known.caught_before("internal/core/api/other.go", tree), [])
        self.assertEqual(runs[0].command, ["go", "test", "-failfast", "-run", "^(TestPlayback_Stalls|TestPlayback_Starts)$",
                                           "./internal/core/api"])
        self.assertIn("apps/web/src/play.test.tsx", runs[1].command)
        self.assertIn("vitest.browser.config.ts", runs[2].command)
        self.assertTrue(all("caught its revert before" in run.label for run in runs))

    def test_a_hint_naming_a_test_the_tree_no_longer_has_is_not_run(self):
        # The stale main.tsx hint named a deleted test file, whose run failed with nothing reverted
        # too, and the probe called its environment broken (the 11-01 deploy).
        record: dict = {}
        with mock.patch.object(known.last_run, "update", side_effect=lambda gate, name, change: record.update(change(dict(record)))), \
                mock.patch.object(known.last_run, "read", side_effect=lambda gate, name: record), \
                tempfile.TemporaryDirectory() as scratch:
            tree = self.tree_with(scratch, "web/apps/web/src/play.test.tsx")
            known.remember_failed("apps/web/src/main.tsx", GO_OUTPUT + VITEST_OUTPUT + "--- test_gone.py failed ---\n",
                                  "github.com/kstenerud/orpheum")
            runs = known.caught_before("apps/web/src/main.tsx", tree)
        self.assertEqual(len(runs), 1)
        self.assertIn("apps/web/src/play.test.tsx", runs[0].command)
        self.assertNotIn("apps/web/src/up-trail.browser.test.tsx", runs[0].command)


if __name__ == "__main__":
    unittest.main()
