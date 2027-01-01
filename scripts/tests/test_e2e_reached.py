# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for e2e_reached.py: make check runs the end-to-end specs a change to the web client reaches
# ABOUTME: since they last passed, both passes, and nothing for a change the browser tier does not read.
import json
import re
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_stamp  # noqa: E402
import e2e_reached  # noqa: E402
from gitrepo import Repo  # noqa: E402

REPO = Path(__file__).resolve().parent.parent.parent
CLIENT = "web/apps/web/src/title.tsx"


class E2EReached(unittest.TestCase):
    """Ten specs a design cycle left stale were first seen in check-pr's browser tier (the owner,
    2026-11-24)."""

    def setUp(self) -> None:
        self.repo = Repo({CLIENT: "export const a = 1;\n", "web/apps/web/src/title.test.tsx": "a\n",
                          "web/e2e/shell.spec.ts": "a\n", "internal/a.go": "package a\n", "docs/a.md": "a\n"})
        self.repo.commit("chore: base")
        self.asked: list[dict] = []
        self.ran: list[list[str] | None] = []
        self.journalled: list[tuple] = []
        self.said: list[str] = []

    def gate(self, reached: list[str] | None = None, status: int = 0) -> int:
        def scope_of(**given):  # type: ignore[no-untyped-def]
            self.asked.append(given)
            return reached, "by the map"

        def run_tests(tests):  # type: ignore[no-untyped-def]
            self.ran.append(tests)
            return status
        def journal(*given):  # type: ignore[no-untyped-def]
            self.journalled.append(given)
        with self.repo.cwd(), mock.patch("builtins.print"), mock.patch.object(e2e_reached.slow_tests, "web", journal), \
                mock.patch.object(e2e_reached.gate_audit, "decided", lambda step, why: self.said.append(why)):
            return e2e_reached.main(scope_of=scope_of, run_tests=run_tests)

    def test_before_any_pass_it_asks_from_the_maps_commit_and_a_pass_is_recorded_a_failure_not(self) -> None:
        self.assertEqual(self.gate(status=1), 1)
        self.assertEqual(self.asked, [{}], "every change since the map's commit")
        self.assertEqual(self.ran, [None])
        self.assertEqual(self.gate(), 0)
        self.assertEqual(self.asked, [{}, {}], "the failure recorded no pass")
        self.assertEqual(self.gate(), 0)
        self.assertEqual(len(self.asked), 2, "nothing changed since the pass: not asked, not run")
        self.assertEqual(len(self.ran), 2)

    def test_what_it_chose_to_run_and_why_is_recorded_for_the_gate_audit(self) -> None:
        self.gate()
        self.repo.write({CLIENT: "export const a = 2;\n"})
        self.gate(reached=["shell.spec.ts"])
        self.repo.write({CLIENT: "export const a = 3;\n"})
        self.gate(reached=[])
        self.assertEqual(self.said, ["every end-to-end test, both passes: by the map",
                                     "1 end-to-end test(s) or spec(s), both passes: by the map",
                                     "by the map; none run"])

    def test_a_change_the_browser_tier_does_not_read_runs_nothing(self) -> None:
        self.gate()
        self.repo.write({"internal/a.go": "package b\n", "docs/a.md": "b\n", "web/apps/web/src/title.test.tsx": "b\n",
                         "web/e2e/acceptance.spec.ts": "b\n", "web/README.md": "b\n"})
        self.assertEqual(self.gate(), 0)
        self.assertEqual(len(self.asked), 1)
        self.assertEqual(len(self.ran), 1)

    def test_a_client_change_since_the_pass_is_asked_of_the_map_from_the_passed_tree(self) -> None:
        with self.repo.cwd():
            passed = check_stamp.working_tree_id()
        self.gate()
        self.repo.write({CLIENT: "export const a = 2;\n", "internal/a.go": "package b\n"})
        self.assertEqual(self.gate(reached=["chromium title", "shell.spec.ts"]), 0)
        self.assertEqual(self.asked[1], {"paths": [CLIENT], "since": passed})
        self.assertEqual(self.ran[1], ["chromium title", "shell.spec.ts"])

    def test_measured_from_the_tree_a_map_of_a_tree_was_recorded_on_that_map_places_the_changes(self) -> None:
        with self.repo.cwd():
            passed = check_stamp.working_tree_id()
        self.gate()
        self.repo.write({CLIENT: "export const a = 2;\n"})
        of_tree = e2e_reached.tree_map(self.repo.root / ".dev" / "browser-map")
        of_tree.mkdir(parents=True)
        (of_tree / "complete").write_text(passed + "\n")
        with mock.patch.object(e2e_reached.browser_map, "BROWSER_MAP", self.repo.root / ".dev" / "browser-map"):
            self.gate(reached=["shell.spec.ts"])
            (of_tree / "complete").write_text("another tree\n")
            self.repo.write({CLIENT: "export const a = 3;\n"})
            self.gate(reached=["shell.spec.ts"])
        self.assertEqual(self.asked[1], {"paths": [CLIENT], "since": passed, "map_dir": of_tree})
        self.assertNotIn("map_dir", self.asked[2], "another tree's map: the commit's")

    def test_a_change_no_test_loaded_runs_none_and_passes(self) -> None:
        self.gate()
        self.repo.write({CLIENT: "export const a = 2;\n"})
        self.assertEqual(self.gate(reached=[]), 0)
        self.assertEqual(len(self.ran), 1)
        self.assertEqual(self.gate(), 0)
        self.assertEqual(len(self.asked), 2, "recorded as passed")

    def test_a_run_tells_the_slow_test_journal_why_and_the_changes_since_the_pass(self) -> None:
        with self.repo.cwd():
            passed = check_stamp.working_tree_id()
        self.gate()
        self.assertEqual(self.journalled[0][:2], ("make check", "browser"))
        self.assertEqual(self.journalled[0][3]["run"], "whole", "no pass yet: every spec")
        self.repo.write({CLIENT: "export const a = 2;\n"})
        self.gate(reached=["shell.spec.ts"])
        _, _, _, why, _ = self.journalled[1]
        self.assertEqual((why["run"], why["reason"], why["since"], why["changed"]),
                         ("reached", "by the map", passed, [CLIENT]))
        self.gate()
        self.repo.write({CLIENT: "export const a = 3;\n"})
        self.gate(reached=[])
        self.assertEqual(len(self.journalled), 2, "a run of nothing has nothing slow to journal")

    def test_the_run_is_the_browser_tiers_both_passes_narrowed_to_the_reached_tests(self) -> None:
        ran = []

        def run(command, env=None, check=False, **_):  # type: ignore[no-untyped-def]
            if command[0] == "git":  # a dirty tree: the whole run records the map of that tree
                return mock.Mock(returncode=0, stdout=" M web/apps/web/src/title.tsx\n")
            ran.append((command[-1], env.get("ORPHEUM_E2E_ONLY"), "ORPHEUM_BROWSER_MAP_DIR" in env))
            return mock.Mock(returncode=0)
        with mock.patch.object(e2e_reached.subprocess, "run", run), \
                mock.patch.dict("os.environ", {"ORPHEUM_BROWSER_MAP_DIR": "/m"}):
            self.assertEqual(e2e_reached.run(["chromium title"]), 0)
            self.assertEqual(e2e_reached.run(None), 0)
        self.assertEqual(ran, [("browsers", json.dumps(["chromium title"]), False),
                               ("browser-tier", json.dumps(["chromium title"]), False),
                               ("browsers", None, True), ("browser-tier", None, True)])


class RecordsTheMap(unittest.TestCase):
    """A file the map could not place had every make check run the whole tier until a check-pr came
    (the owner, 2026-12-31)."""

    def setUp(self) -> None:
        self.repo = Repo({CLIENT: "export const a = 1;\n", ".gitignore": ".dev/\n"})
        self.repo.commit("chore: base")
        self.map_dir = self.repo.root / ".dev" / "browser-map"
        self.map_dir.mkdir(parents=True)
        (self.map_dir / "complete").write_text("old\n")
        (self.map_dir / "modules-old.json").write_text("{}")

    def run_tier(self, tests: list[str] | None, status: int = 0, dirty_during: bool = False) -> list:
        envs = []
        real = e2e_reached.subprocess.run

        def run(command, *args, **kwargs):  # type: ignore[no-untyped-def]
            if command[0] != "make":
                return real(command, *args, **kwargs)
            env = kwargs["env"]
            envs.append(env.get("ORPHEUM_BROWSER_MAP_DIR"))
            if command[-1] == "browser-tier" and env.get("ORPHEUM_BROWSER_MAP_DIR"):
                (Path(env["ORPHEUM_BROWSER_MAP_DIR"]) / "modules-new.json").write_text("{}")
                if dirty_during:
                    self.repo.write({CLIENT: "export const a = 2;\n"})
            return mock.Mock(returncode=status)
        with self.repo.cwd(), mock.patch.object(e2e_reached.subprocess, "run", run):
            self.assertEqual(e2e_reached.run(tests, self.map_dir), status)
        return envs

    def held(self) -> list[str]:
        return sorted(each.name for each in self.map_dir.iterdir())

    def test_a_whole_run_that_passes_on_a_clean_tree_replaces_the_map_stamped_with_its_commit(self) -> None:
        envs = self.run_tier(None)
        self.assertEqual(envs[-1], str(self.map_dir.with_name("browser-map.next")))
        self.assertEqual(self.held(), ["complete", "modules-new.json"])
        self.assertEqual((self.map_dir / "complete").read_text().strip(), self.repo.git("rev-parse", "HEAD").strip())
        self.assertFalse(self.map_dir.with_name("browser-map.next").exists())

    def test_a_narrowed_failed_or_dirty_run_keeps_the_map_it_had(self) -> None:
        self.assertEqual(self.run_tier(["chromium title"]), [None, None])
        self.run_tier(None, status=1)
        self.run_tier(None, dirty_during=True)
        self.assertEqual(self.held(), ["complete", "modules-old.json"])
        self.run_tier(None)
        self.assertEqual((self.map_dir / "complete").read_text(), "old\n", "begun on a dirty tree: not the commit's map")

    def test_a_whole_run_that_passes_on_a_dirty_tree_records_the_map_of_that_tree_beside_the_commits(self) -> None:
        # The gate audits of make check, 2026-12-31: a turn's new file, in no chunk the map held, ran
        # the whole tier at every make check until its commit (the owner, 2027-01-01: "go with your
        # recommendations").
        self.repo.write({CLIENT: "export const a = 2;\n"})
        with self.repo.cwd():
            tree = check_stamp.working_tree_id()
        of_tree = e2e_reached.tree_map(self.map_dir)
        self.assertEqual(self.run_tier(None), [str(of_tree.with_name("browser-map-tree.next"))] * 2)
        self.assertEqual(sorted(each.name for each in of_tree.iterdir()), ["complete", "modules-new.json"])
        self.assertEqual((of_tree / "complete").read_text().strip(), tree)
        self.assertEqual(self.held(), ["complete", "modules-old.json"], "the commit's map is kept")

    def test_a_dirty_run_whose_tree_changed_or_that_failed_records_no_map_of_a_tree(self) -> None:
        self.repo.write({CLIENT: "export const a = 2;\n"})
        self.run_tier(None, status=1)
        self.run_tier(["chromium title"])
        self.repo.write({CLIENT: "export const a = 3;\n"})
        self.run_tier(None, dirty_during=True)
        self.assertFalse((e2e_reached.tree_map(self.map_dir) / "complete").exists())


class Wiring(unittest.TestCase):
    def test_make_check_runs_it_after_the_browser_mode_tests(self) -> None:
        makefile = (REPO / "Makefile").read_text()
        # make check is its quick part, then its browser steps (mk/turn.mk, D681).
        check = re.search(r"(?ms)^check-verbose:.*?\n\n", makefile)
        assert check is not None
        self.assertRegex(check.group(0), r"check-turn-steps\n(?:.*\n)*?.*check-browser-steps\n")
        browser = re.search(r"(?ms)^check-browser-steps:.*?\n\n", (REPO / "mk" / "turn.mk").read_text())
        assert browser is not None
        self.assertRegex(browser.group(0), r"web-test-browser\n(?:.*\n)*?.*test-e2e-reached\n(?:.*\n)*?.*check_stamp.py write\n")
        self.assertRegex(makefile, r"(?m)^test-e2e-reached:.*\n\t@\$\(PYTHON\) scripts/e2e_reached.py$")
        tier = re.search(r"(?ms)^browser-tier:.*?\n\n", makefile)
        assert tier is not None
        self.assertIn("ORPHEUM_E2E_TIMING=1 $(BROWSER_RETRYING)", tier.group(0), "both passes")


if __name__ == "__main__":
    unittest.main()
