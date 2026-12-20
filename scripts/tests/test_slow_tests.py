# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the slow-test journal: which slow test files and Go packages a gate run ran, and
# ABOUTME: why, each slow one with the changes that reached it.
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import go_test_timings  # noqa: E402
import slow_tests  # noqa: E402
from check_stamp import working_tree_id  # noqa: E402
from gitrepo import Repo  # noqa: E402


def timings(root: Path, suite: str, started: str, files: list[tuple[str, float]], project: str = "") -> None:
    directory = root / suite
    directory.mkdir(parents=True, exist_ok=True)
    record = {"suite": suite, "pass": "run", "startedAt": started, "status": "passed",
              "files": [{"file": file, "project": project, "ms": seconds * 1000} for file, seconds in files]}
    (directory / f"{started.replace(':', '-')}-run.json").write_text(json.dumps(record))


def lines(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


class Web(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp())
        self.journal = self.root / "slow-tests.jsonl"

    def test_a_run_s_slow_files_are_journalled_with_why_and_the_changes_reaching_each(self):
        timings(self.root, "vitest", "2026-12-20T11:00:00.000Z", [("apps/web/src/old.test.tsx", 30)])
        timings(self.root, "vitest", "2026-12-20T12:00:01.000Z",
                [("apps/web/src/app.test.tsx", 24.5), ("apps/web/src/quick.test.ts", 0.4),
                 ("apps/web/src/bar.test.tsx", 14)])
        why = {"run": "reached", "reason": "the tests the changes reach", "since": "abc", "changed": ["web/a.ts"],
               "by": {"apps/web/src/app.test.tsx": ["apps/web/src/a.ts"]}}
        slow_tests.web("make check", "vitest", "2026-12-20T12:00:00+00:00", why, "tree", self.journal, self.root)
        [line] = lines(self.journal)
        self.assertEqual((line["gate"], line["suite"], line["tree"]), ("make check", "vitest", "tree"))
        self.assertEqual(line["why"], {"run": "reached", "reason": "the tests the changes reach", "since": "abc",
                                       "changed": ["web/a.ts"]})
        self.assertEqual(line["slow"], [
            {"file": "apps/web/src/app.test.tsx", "project": "", "seconds": 24.5, "reachedBy": ["apps/web/src/a.ts"]},
            {"file": "apps/web/src/bar.test.tsx", "project": "", "seconds": 14.0}],
            "the quick file is left out, and the pass before the run began")

    def test_a_run_with_no_slow_file_writes_nothing_and_a_long_change_list_is_cut(self):
        timings(self.root, "vitest", "2026-12-20T12:00:01.000Z", [("apps/web/src/quick.test.ts", 0.4)])
        slow_tests.web("make spot", "vitest", "2026-12-20T12:00:00Z", {"run": "whole"}, "tree", self.journal,
                       self.root)
        self.assertFalse(self.journal.exists())
        many = [f"web/{n}.ts" for n in range(slow_tests.CHANGED_KEPT + 3)]
        self.assertEqual(slow_tests.changed_listed(many), {"changed": many[:slow_tests.CHANGED_KEPT], "more": 3})


class Playwright(unittest.TestCase):
    def test_a_spec_s_time_in_a_browser_is_its_tests_sum(self):
        record = {"suite": "browser", "tests": [
            {"test": "plays", "file": "cast.spec.ts", "project": "chromium", "ms": 6000},
            {"test": "seeks", "file": "cast.spec.ts", "project": "chromium", "ms": 5000},
            {"test": "plays", "file": "cast.spec.ts", "project": "firefox", "ms": 6000},
            {"test": "walks", "file": "shell.spec.ts", "project": "chromium", "ms": 12000}]}
        self.assertEqual(slow_tests.slow_of(record), [
            {"file": "shell.spec.ts", "project": "chromium", "seconds": 12.0},
            {"file": "cast.spec.ts", "project": "chromium", "seconds": 11.0}],
            "firefox's cast spec, 6 s, is quick")


class Go(unittest.TestCase):
    """A module of two packages, b importing a, and a third standing apart."""

    def setUp(self) -> None:
        self.repo = Repo({
            "go.mod": "module example.test/m\n\ngo 1.22\n",
            "a/a.go": "package a\n\nfunc A() int { return 1 }\n",
            "b/b.go": 'package b\n\nimport "example.test/m/a"\n\nfunc B() int { return a.A() }\n',
            "b/b_test.go": 'package b\n\nimport "testing"\n\nfunc TestB(t *testing.T) { _ = B() }\n',
            "b/testdata/in.txt": "x\n",
            "c/c.go": "package c\n",
        })
        self.base = self.repo.commit("base")
        self.outside = Path(tempfile.mkdtemp())  # not in the repository, whose tree it would change
        self.journal = self.outside / "journal.jsonl"
        self.env = mock.patch.dict(os.environ, {"GOFLAGS": "-mod=mod", "GOWORK": "off"})
        self.env.start()
        self.addCleanup(self.env.stop)

    def record(self, *packages: str, seconds: float = 30) -> dict:
        return {"suite": "go", "status": "passed",
                "files": [{"file": f"example.test/m/{p}", "project": "go", "ms": seconds * 1000} for p in packages]}

    def test_a_slow_package_names_the_changes_it_builds_from_or_reads_beside_it(self):
        self.repo.write({"a/a.go": "package a\n\nfunc A() int { return 2 }\n", "b/testdata/in.txt": "y\n",
                         "c/c.go": "package c\n\nconst C = 1\n"})
        with self.repo.cwd():
            slow_tests.go(self.record("b", "c"), self.base, working_tree_id(), self.journal)
        [line] = lines(self.journal)
        self.assertEqual(line["why"]["since"], self.base)
        self.assertEqual(sorted(line["why"]["changed"]), ["a/a.go", "b/testdata/in.txt", "c/c.go"])
        self.assertEqual({file["file"]: file["reachedBy"] for file in line["slow"]},
                         {"example.test/m/b": ["a/a.go", "b/testdata/in.txt"], "example.test/m/c": ["c/c.go"]})

    def test_the_suite_s_last_passed_tree_is_kept_and_measured_from(self):
        stamp = self.outside / "stamp"
        with self.repo.cwd(), mock.patch.object(slow_tests, "journal_path", return_value=self.journal):
            go_test_timings.journal(self.record("b", seconds=1), None, stamp)
            self.assertEqual(stamp.read_text().strip(), working_tree_id(), "a pass keeps its tree")
            self.assertFalse(self.journal.exists(), "nothing slow, nothing journalled")
            self.repo.write({"a/a.go": "package a\n\nfunc A() int { return 3 }\n"})
            passed = stamp.read_text().strip()
            go_test_timings.journal({**self.record("b"), "status": "failed"}, None, stamp)
            self.assertEqual(stamp.read_text().strip(), passed, "a failure keeps no tree")
        [line] = lines(self.journal)
        self.assertEqual((line["gate"], line["why"]["since"]), ("make check", passed))
        self.assertEqual(line["slow"][0]["reachedBy"], ["a/a.go"])

    def test_with_no_record_of_a_pass_the_line_says_so(self):
        with self.repo.cwd():
            slow_tests.go(self.record("b"), None, working_tree_id(), self.journal)
        [line] = lines(self.journal)
        self.assertIn("no record of the suite's last pass", line["why"]["reason"])
        self.assertNotIn("reachedBy", line["slow"][0])


if __name__ == "__main__":
    unittest.main()
