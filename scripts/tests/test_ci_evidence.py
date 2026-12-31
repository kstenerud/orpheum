# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the morning CI look (D907 §5): main's retried flakes reach their register entries
# ABOUTME: by their artifacts' names, its failed runs are listed, and only what came after the last look.
import datetime
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ci_evidence  # noqa: E402

REGISTER = """# Flaky tests

### F48 — a castee's end under load

**Occurrences:**
- 2026-12-31 20:19 UTC, `make check`.

**Next step:** look.

### F2 — a leader's report

**Next step:** read it.
"""

LAST = datetime.datetime(2027, 1, 1, 6, 0, tzinfo=datetime.UTC)
NOW = datetime.datetime(2027, 1, 2, 6, 0, tzinfo=datetime.UTC)


def artifact(name: str, created: str, branch: str = "main", run: int = 7) -> dict:
    return {"name": name, "created_at": created, "workflow_run": {"id": run, "head_branch": branch}}


ARTIFACTS = {"artifacts": [
    artifact("flake-retries-web-F48_F2", "2027-01-01T12:00:00Z", run=11),
    artifact("flake-retries-quick-F48", "2026-12-31T12:00:00Z", run=5),  # before the last look
    artifact("flake-retries-branch-gates-F48", "2027-01-01T13:00:00Z", branch="work/x", run=12),
    artifact("failed-browser-tests-web", "2027-01-01T12:00:00Z", run=11),
]}
RUNS = {"workflow_runs": [
    {"conclusion": "failure", "created_at": "2027-01-01T09:00:00Z", "html_url": "https://x/runs/9",
     "display_title": "fix(web): a thing"},
    {"conclusion": "success", "created_at": "2027-01-01T10:00:00Z", "html_url": "https://x/runs/10"},
    {"conclusion": "failure", "created_at": "2026-12-31T09:00:00Z", "html_url": "https://x/runs/3"},
]}


class Look(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.register = Path(directory.name) / "flakes.md"
        self.register.write_text(REGISTER)
        self.kept = Path(directory.name) / "gate-logs" / "ci-evidence-looked"
        self.asked: list[str] = []

    def get(self, url: str) -> dict:
        self.asked.append(url)
        return ARTIFACTS if "/artifacts" in url else RUNS

    def look(self) -> str:
        return ci_evidence.look(self.get, "someone/orpheum", self.register, self.kept, NOW)

    def test_mains_retried_flakes_since_the_last_look_reach_their_entries(self) -> None:
        self.kept.parent.mkdir(parents=True)
        self.kept.write_text(LAST.isoformat())
        said = self.look()
        text = self.register.read_text()
        bullet = ("2027-01-01 12:00 UTC, CI's `web` job on main, https://github.com/someone/orpheum/actions/runs/11"
                  ": failed and passed on its one retry (D907)")
        self.assertIn(f"`make check`.\n- {bullet}", text)
        self.assertIn(f"**Occurrences:**\n- {bullet}", text.split("### F2")[1])
        self.assertNotIn("runs/5", text, "before the last look")
        self.assertNotIn("runs/12", text, "a branch's retry is the branch's to read")
        self.assertIn("F48 retried in `web`", said)

    def test_mains_failed_runs_since_the_last_look_are_listed(self) -> None:
        self.kept.parent.mkdir(parents=True)
        self.kept.write_text(LAST.isoformat())
        said = self.look()
        self.assertIn("https://x/runs/9", said)
        self.assertNotIn("runs/3", said)
        self.assertNotIn("runs/10", said)

    def test_a_look_asks_twice_and_keeps_its_time(self) -> None:
        self.look()
        self.assertEqual(len(self.asked), 2)
        self.assertEqual(ci_evidence.last_look(self.kept), NOW)

    def test_a_failed_request_keeps_no_time_so_the_look_stays_owed(self) -> None:
        def failing(url: str) -> dict:
            raise OSError("no network")
        with self.assertRaises(OSError):
            ci_evidence.look(failing, "someone/orpheum", self.register, self.kept, NOW)
        self.assertFalse(self.kept.exists())
        self.assertEqual(self.register.read_text(), REGISTER)

    def test_todays_look_made_the_next_asks_nothing(self) -> None:
        self.kept.parent.mkdir(parents=True)
        self.kept.write_text(NOW.isoformat())
        with mock.patch.object(ci_evidence, "stamp", return_value=self.kept), \
                mock.patch.object(ci_evidence.flake_retry, "register_path", return_value=self.register), \
                mock.patch.object(ci_evidence, "fetch", side_effect=AssertionError("asked")), \
                mock.patch.dict(os.environ, {ci_evidence.TODAY_VARIABLE: "2027-01-02"}):
            self.assertEqual(ci_evidence.main(["look"]), 0)


class Owed(unittest.TestCase):
    def test_owed_when_the_last_look_was_before_today(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            register, kept = Path(directory) / "flakes.md", Path(directory) / "looked"
            with mock.patch.dict(os.environ, {ci_evidence.TODAY_VARIABLE: "2027-01-02"}):
                self.assertIsNone(ci_evidence.owed(kept, register), "no register")
                register.write_text("# Flaky tests\n")
                self.assertIn("is owed", ci_evidence.owed(kept, register) or "")
                kept.write_text(NOW.isoformat())
                self.assertIsNone(ci_evidence.owed(kept, register))
                kept.write_text(LAST.isoformat())
                self.assertIn("The last was 2027-01-01.", ci_evidence.owed(kept, register) or "")


if __name__ == "__main__":
    unittest.main()
