# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the Go timings filter: it prints go test's own non-verbose text from -json, a
# ABOUTME: failure nested as go test nests it, and keeps each test's and package's time.
import datetime
import io
import json
import os
import sys
import tempfile
import textwrap
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import flake_retry  # noqa: E402
import go_test_timings  # noqa: E402


def events(*rows: dict) -> io.StringIO:
    return io.StringIO("".join(json.dumps(row) + "\n" for row in rows))


def out(test: str, text: str) -> dict:
    return {"Action": "output", "Package": "probe", "Test": test, "Output": text}


# A run of `go test -json` with one passing test and a failing one whose subtest failed, as test2json
# writes it (captured from Go 1.26, 2026-10-20).
RUN = events(
    out("TestPasses", "=== RUN   TestPasses\n"),
    out("TestPasses", "    p_test.go:5: hidden when passing\n"),
    out("TestPasses", "--- PASS: TestPasses (0.00s)\n"),
    {"Action": "pass", "Package": "probe", "Test": "TestPasses", "Elapsed": 0.01},
    out("TestFails", "=== RUN   TestFails\n"),
    out("TestFails", "    p_test.go:8: shown when failing\n"),
    out("TestFails/sub", "=== RUN   TestFails/sub\n"),
    out("TestFails/sub", "    p_test.go:9: the sub broke\n"),
    out("TestFails/sub", "--- FAIL: TestFails/sub (0.00s)\n"),
    {"Action": "fail", "Package": "probe", "Test": "TestFails/sub", "Elapsed": 0},
    out("TestFails/fine", "=== RUN   TestFails/fine\n"),
    out("TestFails/fine", "--- PASS: TestFails/fine (0.00s)\n"),
    {"Action": "pass", "Package": "probe", "Test": "TestFails/fine", "Elapsed": 0},
    out("TestFails", "--- FAIL: TestFails (0.00s)\n"),
    {"Action": "fail", "Package": "probe", "Test": "TestFails", "Elapsed": 1.5},
    {"Action": "output", "Package": "probe", "Output": "FAIL\n"},
    {"Action": "output", "Package": "probe", "Output": "FAIL\tprobe\t1.512s\n"},
    {"Action": "fail", "Package": "probe", "Elapsed": 1.512},
)

# A package whose result Go's test cache held, as test2json writes it: its time is the cached run's.
CACHED = events(
    {"Action": "output", "Package": "held", "Output": "ok  \theld\t(cached)\n"},
    {"Action": "pass", "Package": "held", "Elapsed": 30},
    {"Action": "output", "Package": "ran", "Output": "ok  \tran\t30.000s\n"},
    {"Action": "pass", "Package": "ran", "Elapsed": 30},
)

# go test's own text for the same run, without -json.
PLAIN = """--- FAIL: TestFails (0.00s)
    p_test.go:8: shown when failing
    --- FAIL: TestFails/sub (0.00s)
        p_test.go:9: the sub broke
FAIL
FAIL\tprobe\t1.512s
"""


class Filter(unittest.TestCase):
    def test_it_prints_go_tests_own_text_and_keeps_each_tests_and_packages_time(self):
        echo = io.StringIO()
        started = datetime.datetime(2026, 10, 20, 21, 0, tzinfo=datetime.timezone.utc)
        record = go_test_timings.record_of(RUN, echo, "go", started)
        self.assertEqual(echo.getvalue(), PLAIN)
        self.assertEqual(record["status"], "failed")
        self.assertEqual([(t["test"], t["status"], t["ms"]) for t in record["tests"]],
                         [("TestPasses", "pass", 10), ("TestFails/sub", "fail", 0),
                          ("TestFails/fine", "pass", 0), ("TestFails", "fail", 1500)])
        self.assertEqual(record["files"], [{"file": "probe", "project": "go", "ms": 1512}])

    def test_a_test_still_running_when_its_package_fails_is_printed(self):
        echo = io.StringIO()
        started = datetime.datetime(2026, 10, 20, 21, 0, tzinfo=datetime.timezone.utc)
        go_test_timings.record_of(events(
            out("TestHangs", "=== RUN   TestHangs\n"),
            out("TestHangs", "panic: test timed out after 30m0s\n"),
            {"Action": "output", "Package": "probe", "Output": "FAIL\tprobe\t1800.0s\n"},
            {"Action": "fail", "Package": "probe", "Elapsed": 1800},
        ), echo, "go", started)
        self.assertEqual(echo.getvalue(), "panic: test timed out after 30m0s\nFAIL\tprobe\t1800.0s\n")

    def test_a_line_that_is_no_event_is_printed_as_it_is_and_only_the_newest_passes_are_kept(self):
        echo = io.StringIO()
        started = datetime.datetime(2026, 10, 20, 21, 0, tzinfo=datetime.timezone.utc)
        go_test_timings.record_of(io.StringIO("# probe\nvet: p.go:3: unreachable code\n"), echo, "go", started)
        self.assertEqual(echo.getvalue(), "# probe\nvet: p.go:3: unreachable code\n")
        root = Path(tempfile.mkdtemp())
        for minute in range(go_test_timings.KEPT_PASSES + 2):
            go_test_timings.write({"suite": "go", "pass": "run", "startedAt": f"2026-10-20T21:{minute:02d}:00Z"},
                                  root)
        kept = sorted(path.name for path in (root / "go").glob("*.json"))
        self.assertEqual(len(kept), go_test_timings.KEPT_PASSES)
        self.assertEqual(kept[0], "2026-10-20T21-02-00Z-run.json")

    def test_a_package_go_s_cache_held_is_marked_so_the_slow_test_journal_passes_it_over(self):
        started = datetime.datetime(2026, 12, 20, 12, 0, tzinfo=datetime.timezone.utc)
        record = go_test_timings.record_of(CACHED, io.StringIO(), "go", started)
        self.assertEqual(record["files"], [{"file": "held", "project": "go", "ms": 30000, "cached": True},
                                           {"file": "ran", "project": "go", "ms": 30000}])


def failing_run() -> io.StringIO:
    """A run whose one failed leaf, TestFlaky/sub, says flaky-sign, under its failed parent."""
    return events(
        out("TestFlaky", "=== RUN   TestFlaky\n"),
        out("TestFlaky/sub", "=== RUN   TestFlaky/sub\n"),
        out("TestFlaky/sub", "    f_test.go:9: flaky-sign: the wait ran out\n"),
        out("TestFlaky/sub", "--- FAIL: TestFlaky/sub (0.00s)\n"),
        {"Action": "fail", "Package": "probe", "Test": "TestFlaky/sub", "Elapsed": 0},
        out("TestFlaky", "--- FAIL: TestFlaky (0.00s)\n"),
        {"Action": "fail", "Package": "probe", "Test": "TestFlaky", "Elapsed": 0},
        {"Action": "output", "Package": "probe", "Output": "FAIL\tprobe\t0.1s\n"},
        {"Action": "fail", "Package": "probe", "Elapsed": 0.1},
    )


STARTED = datetime.datetime(2026, 12, 31, 12, 0, tzinfo=datetime.timezone.utc)


class Retry(unittest.TestCase):
    """A run failed only by a listed flake retries that test alone, once (D907)."""

    def test_a_failed_test_keeps_its_own_text_and_only_its_leaf_is_retried(self):
        record = go_test_timings.record_of(failing_run(), io.StringIO(), "go", STARTED)
        leaves = go_test_timings.failed_leaves(record)
        self.assertEqual([(each.file, each.name) for each in leaves], [("probe", "TestFlaky/sub")])
        self.assertIn("flaky-sign: the wait ran out", leaves[0].failure)
        self.assertNotIn("unattributed", record)

    def test_a_package_that_failed_outside_its_tests_is_unattributed(self):
        record = go_test_timings.record_of(events(
            {"Action": "output", "Package": "probe", "Output": "FAIL\tprobe [build failed]\n"},
            {"Action": "fail", "Package": "probe", "Elapsed": 0},
        ), io.StringIO(), "go", STARTED)
        self.assertTrue(record["unattributed"])

    def test_the_retry_runs_the_one_test_in_its_package_by_a_literal_pattern(self):
        test = flake_retry.Failed("go", "example.com/m/internal/probe", "TestFlaky/a_(b)", "", 0, "")
        self.assertEqual(
            go_test_timings.rerun_command(
                ["env", "TZ=UTC", "go", "test", "-json", "-tags", "dev", "-count", "2", "-run", "^(A|B)$",
                 "./cmd/...", "./internal/x"], test),
            ["env", "TZ=UTC", "go", "test", "-json", "-tags", "dev",
             "-count=1", "-run", "^TestFlaky$/^a_\\(b\\)$", "example.com/m/internal/probe"])

    def fake_go(self, directory: Path, second: str) -> list[str]:
        """A command printing failing_run's events the first time and second's the next."""
        script = directory / "fake_go.py"
        script.write_text(textwrap.dedent(f"""
            import pathlib, sys
            calls = pathlib.Path({str(directory / "calls")!r})
            first = not calls.exists()
            calls.open("a").write(" ".join(sys.argv[1:]) + "\\n")
            sys.stdout.write(pathlib.Path({str(directory)!r}, "first" if first else "second").read_text())
            sys.exit(1 if first or {second!r} == "fails" else 0)
        """))
        (directory / "first").write_text(failing_run().getvalue())
        status = "pass" if second == "passes" else "fail"
        (directory / "second").write_text(events(
            *([] if second == "runs nothing" else [
                {"Action": status, "Package": "probe", "Test": "TestFlaky/sub", "Elapsed": 0},
                {"Action": status, "Package": "probe", "Test": "TestFlaky", "Elapsed": 0}]),
            {"Action": status if second != "runs nothing" else "pass", "Package": "probe", "Elapsed": 0},
        ).getvalue())
        return [sys.executable, str(script), "./..."]

    def retrying(self, second: str, register: str) -> tuple[int, dict, str, list[str]]:
        directory = Path(tempfile.mkdtemp())
        (directory / "flakes.md").write_text(register)
        kept: list[str] = []
        shown = io.StringIO()
        with mock.patch.object(flake_retry.known_flakes, "REGISTER", directory / "flakes.md"), \
                mock.patch.object(flake_retry, "take_retries", lambda _count: True), \
                mock.patch.object(flake_retry, "record", lambda known, _step: kept.append(known.flake)), \
                mock.patch.dict(os.environ, {flake_retry.DISABLED: ""}), redirect_stdout(shown):
            code, record = go_test_timings.run_retrying(self.fake_go(directory, second), "go", STARTED)
        calls = (directory / "calls").read_text().splitlines()
        return code, record, shown.getvalue(), calls + kept

    LISTED = "## Entries\n\n### F9 — a wait\n\n**Seen as:** `flaky-sign`\n"

    def test_a_listed_flake_passing_on_its_retry_passes_the_run(self):
        code, record, shown, calls = self.retrying("passes", self.LISTED)
        self.assertEqual(code, 0)
        self.assertEqual(record["status"], "passed")
        self.assertEqual(calls, ["./...", "-count=1 -run ^TestFlaky$/^sub$ probe", "F9"])
        self.assertIn("flake-retry: F9 — a wait", shown)

    def test_a_listed_flake_failing_again_fails_the_run(self):
        code, record, _, calls = self.retrying("fails", self.LISTED)
        self.assertEqual((code, record["status"], len(calls)), (1, "failed", 2))

    def test_a_retry_that_ran_no_test_is_no_pass(self):
        code, _, _, calls = self.retrying("runs nothing", self.LISTED)
        self.assertEqual((code, len(calls)), (1, 2))

    def test_an_unlisted_failure_is_not_retried(self):
        code, _, _, calls = self.retrying("passes", "## Entries\n\n### F9 — a wait\n\n**Seen as:** `other`\n")
        self.assertEqual((code, calls), (1, ["./..."]))


if __name__ == "__main__":
    unittest.main()
