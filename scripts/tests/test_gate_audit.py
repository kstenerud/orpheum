# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the daily gate audit: the reminder a check type's first run of a day leaves, the
# ABOUTME: Stop hook saying it once, the record of what steps chose not to run, and the audit's report.
import contextlib
import datetime
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / ".claude" / "hooks"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import gate_audit  # noqa: E402
import gate_runs  # noqa: E402
from gitrepo import git_repo  # noqa: E402


def in_main_checkout():
    return mock.patch.object(gate_audit, "in_linked_worktree", lambda: False)


class TheReminder(unittest.TestCase):
    def test_a_check_types_first_run_of_a_day_leaves_its_reminder_and_later_runs_that_day_none(self):
        logs = Path(tempfile.mkdtemp())
        with in_main_checkout():
            said = gate_audit.remind("check-pr", logs, "2026-12-21")
            self.assertIn("make gate-audit TARGET=check-pr", said)
            self.assertEqual(gate_audit.remind("check-pr", logs, "2026-12-21"), "", "once a day")
            self.assertIn("TARGET=spot", gate_audit.remind("spot", logs, "2026-12-21"), "each type its own")
            self.assertIn("TARGET=check-pr", gate_audit.remind("check-pr", logs, "2026-12-22"), "the next day again")

    def test_the_technical_sweep_is_owed_once_a_day_apart_from_any_check_type(self):
        logs = Path(tempfile.mkdtemp())
        with in_main_checkout():
            gate_audit.remind("check-pr", logs, "2027-01-01")
            said = gate_audit.remind_sweep(logs, "2027-01-01")
            self.assertIn("Technical sweep owed", said, "a check type's mark does not spend the sweep's")
            self.assertIn(gate_audit.SWEEP_DOC, said)
            self.assertEqual(gate_audit.remind_sweep(logs, "2027-01-01"), "", "once a day")
            self.assertIn("Technical sweep owed", gate_audit.take_due(logs), "said at the turn's end")
            self.assertIn("Technical sweep owed", gate_audit.remind_sweep(logs, "2027-01-02"), "the next day again")

    def test_every_recorded_run_asks_whether_the_sweep_is_owed_and_prints_it(self):
        record = Path(tempfile.mkdtemp()) / "runs.jsonl"
        with mock.patch.object(gate_runs, "record_path", lambda checkout=None: record), \
                mock.patch.object(gate_audit, "remind", lambda target: ""), \
                mock.patch.object(gate_audit, "remind_sweep", lambda: "Technical sweep owed"), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            gate_runs.record({"target": "spot", "seconds": 1})
        self.assertIn("Technical sweep owed", out.getvalue())

    def test_the_sweeps_procedure_the_reminder_names_is_there(self):
        self.assertTrue((ROOT / gate_audit.SWEEP_DOC).is_file())

    def test_the_turns_end_takes_the_reminders_left_once(self):
        logs = Path(tempfile.mkdtemp())
        with in_main_checkout():
            gate_audit.remind("check-pr", logs, "2026-12-21")
            gate_audit.remind("spot", logs, "2026-12-21")
        due = gate_audit.take_due(logs)
        self.assertIn("TARGET=check-pr", due)
        self.assertIn("TARGET=spot", due)
        self.assertEqual(gate_audit.take_due(logs), "", "taken, so said once")

    def test_an_agents_worktree_leaves_no_reminder_and_spends_no_days_mark(self):
        repo = git_repo({"a.txt": "a"})
        subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "a", "--allow-empty"],
                       cwd=repo, check=True)
        tree = Path(tempfile.mkdtemp()) / "agent"
        subprocess.run(["git", "worktree", "add", "-q", str(tree)], cwd=repo, check=True)
        logs = Path(tempfile.mkdtemp())
        with contextlib.chdir(tree):
            self.assertTrue(gate_audit.in_linked_worktree())
            self.assertEqual(gate_audit.remind("check", logs, "2026-12-21"), "")
        with contextlib.chdir(repo):
            self.assertFalse(gate_audit.in_linked_worktree())
            self.assertIn("TARGET=check", gate_audit.remind("check", logs, "2026-12-21"), "the mark was not spent")

    def test_every_recorded_run_asks_for_its_reminder_and_prints_it(self):
        asked = []

        def remind(target):
            asked.append(target)
            return "Gate audit due: make check"
        record = Path(tempfile.mkdtemp()) / "runs.jsonl"
        with mock.patch.object(gate_runs, "record_path", lambda checkout=None: record), \
                mock.patch.object(gate_audit, "remind", remind), contextlib.redirect_stdout(io.StringIO()) as out:
            gate_runs.record({"target": "check", "seconds": 1})
        self.assertEqual(asked, ["check"])
        self.assertIn("Gate audit due: make check", out.getvalue())
        self.assertEqual(json.loads(record.read_text())["target"], "check")


class TheStopHook(unittest.TestCase):
    def test_the_turns_end_says_the_days_reminders_in_the_main_checkout_alone(self):
        import on_stop  # noqa: PLC0415

        repo = git_repo({"a.txt": "a"})
        logs = repo / ".git" / "gate-logs"
        with in_main_checkout(), contextlib.chdir(repo):
            gate_audit.remind("check-turn", logs, "2026-12-21")
        with mock.patch.object(on_stop, "PENDING", repo / ".claude" / ".cache"):
            self.assertIn("TARGET=check-turn", on_stop.audits_due())
            self.assertEqual(on_stop.audits_due(), "", "said once")
        worktree = Path(tempfile.mkdtemp())
        (worktree / ".git").write_text(f"gitdir: {repo / '.git'}\n")
        with in_main_checkout(), contextlib.chdir(repo):
            gate_audit.remind("check-turn", logs, "2026-12-22")
        with mock.patch.object(on_stop, "PENDING", worktree / ".claude" / ".cache"):
            self.assertEqual(on_stop.audits_due(), "", "an agent's worktree takes none")

    def test_a_reminder_blocks_the_turns_end_once(self):
        import on_stop  # noqa: PLC0415

        for due, blocks in (("Gate audit due: make spot", True), ("", False)):
            with mock.patch.object(on_stop, "audits_due", lambda due=due: due), \
                    contextlib.redirect_stdout(io.StringIO()) as out:
                self.assertEqual(on_stop.says_audit_due(), blocks)
            if blocks:
                said = json.loads(out.getvalue())
                self.assertEqual(said["decision"], "block")
                self.assertIn("make spot", said["reason"])
            else:
                self.assertEqual(out.getvalue(), "")


class TheDecisions(unittest.TestCase):
    def test_a_step_that_runs_less_says_why_and_it_is_recorded_with_its_run(self):
        logs = Path(tempfile.mkdtemp())
        with mock.patch.object(gate_audit, "logs_dir", lambda checkout=None: logs), \
                mock.patch.dict(os.environ, {gate_audit.RUN: "check 2026-12-21T01:00:00Z"}), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            gate_audit.decided("web-test", "nothing it reads changed since it last passed; not run again")
        self.assertEqual(out.getvalue(), "web-test: nothing it reads changed since it last passed; not run again\n")
        entry = json.loads((logs / gate_audit.DECISIONS).read_text())
        self.assertEqual((entry["run"], entry["step"]), ("check 2026-12-21T01:00:00Z", "web-test"))


NOW = datetime.datetime(2026, 12, 21, 12, 0, tzinfo=datetime.UTC)


def run(start, seconds, steps):
    return {"start": start, "target": "check-pr", "seconds": seconds, "exit": 0, "worktree": "orpheum",
            "budget": 600, "everyStep": [[name, 0.0, took, False] for name, took in steps]}


class TheReport(unittest.TestCase):
    def test_it_lays_out_the_days_slowest_run_its_decisions_and_revert_reds_lookups(self):
        runs = [run("2026-12-21T02:00:00Z", 100, [("integration", 30.0)]),
                run("2026-12-21T03:00:00Z", 900, [("integration", 0.1), ("revert-red", 800.0)]),
                run("2026-12-19T03:00:00Z", 5000, [("old", 5000.0)])]
        decisions = [{"run": "check-pr 2026-12-21T03:00:00Z", "step": "integration", "reason": "passed before"},
                     {"run": "check-pr 2026-12-21T02:00:00Z", "step": "browser", "reason": "another run's"}]
        lookups = [{"at": "2026-12-21T03:10:00+00:00", "wallSeconds": 700, "files": [
            {"path": "a.go", "found": "kept", "seconds": 0.1},
            {"path": "b.ts", "found": "stale", "changed": ["web/x.ts"], "seconds": 300.0, "verdict": "RED_TEST"},
            {"path": "c.ts", "found": "unprobed", "why": "never probed", "seconds": 200.0},
            {"path": "e.ts", "found": "unprobed", "why": "its own change has no verdict yet", "lastAt": "abcdef1234567890",
             "lastWas": "RED_TEST", "seconds": 100.0, "verdict": "CLAIMED", "changedBy": ["feat(web): e"],
             "runs": [{"kind": "web type check", "seconds": 30.0, "passed": True}]}]},
            {"at": "2026-12-21T03:10:00+00:00", "background": True, "files": [{"path": "d.ts", "found": "kept"}]}]
        page = gate_audit.report("check-pr", runs, decisions, lookups, NOW)
        self.assertIn("2 runs in the last day", page)
        self.assertIn("The slowest: 2026-12-21T03:00:00Z", page)
        self.assertLess(page.index("revert-red\n"), page.index("integration\n"), "longest first")
        self.assertIn("integration: passed before", page)
        self.assertNotIn("another run's", page)
        self.assertIn("4 files in 700 s", page)
        self.assertIn("probed b.ts: 300.0 s, RED_TEST; its verdict was stale, changed since: ['web/x.ts']", page)
        self.assertIn("probed c.ts: 200.0 s, ?; never probed", page)
        self.assertIn("probed e.ts: 100.0 s, CLAIMED; its own change has no verdict yet (it was RED_TEST at abcdef123456)\n"
                      "    changed by: feat(web): e\n    30.0 s  web type check", page, "what changed it and what its probe ran")
        self.assertNotIn("d.ts", page, "the background probe's lookups are not the run's")

    def test_it_names_which_test_reads_what_made_the_first_stale_web_verdict_stale(self):
        # The gate audit of 2026-12-25: a web-client file's verdict went stale for cast-receiver files,
        # and whether its tests read them the record could not say (the owner, 2027-01-01: "go with your
        # recommendations").
        importers = {"web/apps/web/src/dialog.tsx": ["apps/web/src/dialog.test.tsx", "apps/web/src/page.test.tsx"],
                     "web/packages/sdk/src/api.ts": ["apps/web/src/page.test.tsx", "packages/sdk/src/api.test.ts"],
                     "web/apps/cast-receiver/src/device.ts": ["apps/cast-receiver/src/device.test.ts"]}
        runs = [run("2026-12-21T03:00:00Z", 900, [("revert-red", 800.0)])]
        lookups = [{"at": "2026-12-21T03:10:00+00:00", "wallSeconds": 700, "files": [
            {"path": "scripts/a.py", "found": "stale", "changed": ["scripts/b.py"], "seconds": 400.0},
            {"path": "web/apps/web/src/dialog.tsx", "found": "stale", "seconds": 300.0, "verdict": "GREEN",
             "changed": ["web/apps/cast-receiver/src/device.ts", "web/apps/web/src/page.test.tsx",
                         "web/packages/sdk/src/api.ts", "go.mod"]},
            {"path": "web/apps/web/src/other.tsx", "found": "stale", "changed": ["web/x.ts"], "seconds": 200.0}]}]
        with mock.patch.object(gate_audit.revert_red_web, "importing_tests",
                               lambda _root, path: importers.get(path, [])):
            page = gate_audit.report("check-pr", runs, [], lookups, NOW)
        self.assertIn("probed web/apps/web/src/dialog.tsx: 300.0 s, GREEN; its verdict was stale, changed since: [",
                      page)
        self.assertIn("    of what changed, read by its 2 tests: web/apps/web/src/page.test.tsx "
                      "(by apps/web/src/page.test.tsx); web/packages/sdk/src/api.ts (by apps/web/src/page.test.tsx)\n"
                      "    read by none of its 2 tests: ['web/apps/cast-receiver/src/device.ts', 'go.mod']", page)
        self.assertEqual(page.count("read by none"), 1, "the first stale web file alone: the rest are counted")

    def test_it_counts_the_runs_on_a_tree_an_earlier_run_had_passed(self):
        runs = [{**run(f"2026-12-21T0{hour}:00:00Z", 30, []), "target": "spot", "tree": tree, "exit": code}
                for hour, tree, code in ((1, "a", 1), (2, "a", 0), (3, "a", 0), (4, "b", 0), (5, "a", 0))]
        self.assertIn("2 ran on a tree an earlier run had passed, 60 s.", gate_audit.report("spot", runs, [], [], NOW),
                      "a failed run's tree is no pass to keep")

    def test_it_counts_the_runs_again_on_a_tree_an_earlier_run_had_failed(self):
        """A fix loop changes the tree each run; one fault run again does not (the gate audit of make
        check, 2026-12-21)."""
        runs = [{**run(f"2026-12-21T0{hour}:00:00Z", 30, []), "target": "check", "tree": tree, "exit": code}
                for hour, tree, code in ((1, "a", 1), (2, "a", 1), (3, "b", 1), (4, "a", 0), (5, "a", 1), (6, "c", 1))]
        self.assertIn("2 ran again on a tree an earlier run had failed, 60 s.", gate_audit.report("check", runs, [], [], NOW),
                      "02:00, and 04:00 whose pass was a re-run; not 05:00, the tree having passed since")

    def test_a_type_with_no_run_that_day_has_nothing_to_audit(self):
        page = gate_audit.report("spot", [run("2026-12-19T03:00:00Z", 5, [])], [], [], NOW)
        self.assertIn("make spot: no run", page)


if __name__ == "__main__":
    unittest.main()
