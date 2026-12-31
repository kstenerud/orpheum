# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for revert_red_go_timeout.py: a probe's go test is bounded by ten times its packages'
# ABOUTME: unreverted times, at least a minute, and keeps go test's default where no time is known.
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import revert_red_run as rr_run  # noqa: E402
import go_test_timings  # noqa: E402
from revert_red_go_timeout import MODULE, TIMINGS_ROOT, bounded, package_seconds  # noqa: E402


def keep(root: Path, suite: str, started: str, status: str, files: list[dict]) -> None:
    directory = root / suite
    directory.mkdir(parents=True, exist_ok=True)
    (directory / f"{started.replace(':', '-')}-run.json").write_text(
        json.dumps({"suite": suite, "startedAt": started, "status": status, "files": files}))


def timed(package: str, ms: int, cached: bool = False) -> dict:
    return {"file": f"{MODULE}/{package}", "ms": ms, **({"cached": True} if cached else {})}


class GoTimeoutTest(unittest.TestCase):
    def setUp(self) -> None:
        self.dir = tempfile.TemporaryDirectory()
        self.root = Path(self.dir.name)

    def tearDown(self) -> None:
        self.dir.cleanup()

    def test_bounds_a_run_at_ten_times_its_slowest_package(self) -> None:
        keep(self.root, "go", "2026-12-31T01:00:00Z", "passed",
             [timed("internal/core/assembly", 12_300), timed("internal/node/agent", 4_000)])
        command = ["go", "test", "-failfast", "./internal/core/assembly", "./internal/node/agent"]
        self.assertEqual(bounded(command, self.root),
                         ["go", "test", "-timeout", "123s", "-failfast", "./internal/core/assembly",
                          "./internal/node/agent"])

    def test_bounds_a_fast_run_at_a_minute(self) -> None:
        keep(self.root, "go", "2026-12-31T01:00:00Z", "passed", [timed("internal/core/nodes", 800)])
        self.assertEqual(bounded(["go", "test", "./internal/core/nodes"], self.root)[2:4], ["-timeout", "60s"])

    def test_a_pattern_of_every_package_beneath_takes_the_slowest_of_them(self) -> None:
        keep(self.root, "go", "2026-12-31T01:00:00Z", "passed",
             [timed("internal/store", 3_000), timed("internal/store/queries", 9_000), timed("internal/storex", 99_000)])
        self.assertEqual(bounded(["go", "test", "./internal/store/..."], self.root)[2:4], ["-timeout", "90s"])

    def test_takes_each_packages_newest_uncached_time_from_a_passing_run(self) -> None:
        keep(self.root, "go", "2026-12-30T01:00:00Z", "passed", [timed("internal/core/api", 20_000)])
        keep(self.root, "go-spot", "2026-12-31T01:00:00Z", "passed", [timed("internal/core/api", 30_000)])
        keep(self.root, "go", "2026-12-31T02:00:00Z", "passed", [timed("internal/core/api", 0, cached=True)])
        keep(self.root, "go", "2026-12-31T03:00:00Z", "failed", [timed("internal/core/api", 600_000)])
        self.assertEqual(package_seconds(("go", "go-spot"), self.root), {f"{MODULE}/internal/core/api": 30.0})

    def test_keeps_the_default_for_a_package_no_record_times(self) -> None:
        keep(self.root, "go", "2026-12-31T01:00:00Z", "passed", [timed("internal/core/api", 20_000)])
        command = ["go", "test", "./internal/core/api", "./internal/core/fresh"]
        self.assertEqual(bounded(command, self.root), command)

    def test_an_integration_run_is_timed_by_the_integration_suite(self) -> None:
        keep(self.root, "go", "2026-12-31T01:00:00Z", "passed", [timed("internal/store", 1_000)])
        command = ["go", "test", "-tags", "integration", "./internal/store"]
        self.assertEqual(bounded(command, self.root), command)
        keep(self.root, "go-integration", "2026-12-31T01:00:00Z", "passed", [timed("internal/store", 40_000)])
        self.assertEqual(bounded(command, self.root)[2:4], ["-timeout", "400s"])

    def test_leaves_a_run_with_its_own_timeout_and_any_other_command(self) -> None:
        keep(self.root, "go", "2026-12-31T01:00:00Z", "passed", [timed("internal/core/api", 20_000)])
        own = ["go", "test", "-timeout", "5s", "./internal/core/api"]
        self.assertEqual(bounded(own, self.root), own)
        self.assertEqual(bounded(["npx", "vitest", "run"], self.root), ["npx", "vitest", "run"])

    def test_reads_the_records_go_test_timings_writes(self) -> None:
        self.assertEqual(TIMINGS_ROOT, go_test_timings.TIMINGS_ROOT)

    def test_a_probes_run_is_bounded_before_it_starts(self) -> None:
        with mock.patch.object(rr_run, "bounded", lambda command: ["sh", "-c", "echo bounded"]):
            done = rr_run.run_whole_group(["go", "test", "./internal/core/api"], self.dir.name, 30)
        self.assertEqual(done.stdout.strip(), "bounded")
        self.assertEqual(done.args, ["go", "test", "./internal/core/api"])


if __name__ == "__main__":
    unittest.main()
