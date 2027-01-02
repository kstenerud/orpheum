# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for what a session is told without asking: the standing orders, an owed check-pr, the
# ABOUTME: daily token audit, the morning CI look, the sent reports and the provider review. Split from test_hooks.py.
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_hooks import HERMETIC, run_hook  # noqa: E402


class StandingOrdersAndDebts(unittest.TestCase):
    """What the session is told without being asked to remember it (process review F2, F13)."""

    def project(self):
        import shutil
        import tempfile
        project = Path(tempfile.mkdtemp(prefix="hooks-orders-"))
        self.addCleanup(shutil.rmtree, project)
        shutil.copytree(ROOT / "scripts", project / "scripts", ignore=shutil.ignore_patterns("__pycache__"))
        subprocess.run(["git", "init", "-q", str(project)], check=True, env=os.environ | HERMETIC)
        return project

    def test_every_prompt_carries_the_standing_orders_when_there_are_some(self):
        project = self.project()
        self.assertEqual(run_hook("on_prompt.py", {}, CLAUDE_PROJECT_DIR=str(project)), {})
        (project / ".claude").mkdir()
        (project / ".claude" / "standing-orders.md").write_text("1. Finish the worktrees.\n")
        said = run_hook("on_prompt.py", {}, CLAUDE_PROJECT_DIR=str(project))
        self.assertIn("Finish the worktrees.", said["hookSpecificOutput"]["additionalContext"])

    def test_a_session_sees_the_orders_again_only_when_they_change_or_a_compaction_dropped_them(self):
        project = self.project()
        (project / ".claude").mkdir()
        orders = project / ".claude" / "standing-orders.md"
        orders.write_text("1. Finish the worktrees.\n")
        transcript = project / "transcript.jsonl"
        def prompt(context: int) -> str:
            transcript.write_text(json.dumps({"message": {"usage": {"cache_read_input_tokens": context}}}) + "\n")
            said = run_hook("on_prompt.py", {"session_id": "s1", "transcript_path": str(transcript)},
                            CLAUDE_PROJECT_DIR=str(project))
            return said.get("hookSpecificOutput", {}).get("additionalContext", "")
        self.assertIn("Finish the worktrees.", prompt(50_000))
        self.assertNotIn("Finish the worktrees.", prompt(60_000))
        orders.write_text("1. Finish the worktrees.\n2. Then the gate patch.\n")
        self.assertIn("Then the gate patch.", prompt(70_000))
        self.assertNotIn("Then the gate patch.", prompt(80_000))
        self.assertIn("Then the gate patch.", prompt(30_000), "a compaction drops the orders shown before it")

    def test_a_session_past_the_hand_off_size_is_told_to_hand_off(self):
        project = self.project()
        transcript = project / "transcript.jsonl"
        transcript.write_text(json.dumps({"message": {"usage": {"input_tokens": 5, "cache_creation_input_tokens": 2000,
                                                                 "cache_read_input_tokens": 130_000}}}) + "\n")
        event = {"session_id": "s2", "transcript_path": str(transcript)}
        said = run_hook("on_prompt.py", event, CLAUDE_PROJECT_DIR=str(project))
        self.assertIn("132k tokens", said["hookSpecificOutput"]["additionalContext"])
        self.assertIn("At the next phase boundary", said["hookSpecificOutput"]["additionalContext"])
        self.assertEqual(run_hook("on_prompt.py", event, CLAUDE_PROJECT_DIR=str(project),
                                  ORPHEUM_CONTEXT_WARN_TOKENS="200000"), {})

    def test_right_after_a_compaction_the_old_context_is_not_reported_and_the_orders_come_back(self):
        """After /compact the transcript's last usage is the old context's: the hook said 148k of a 15k
        context (2026-10-31)."""
        project = self.project()
        (project / ".claude").mkdir()
        (project / ".claude" / "standing-orders.md").write_text("1. Finish the worktrees.\n")
        transcript = project / "transcript.jsonl"
        event = {"session_id": "s3", "transcript_path": str(transcript)}
        transcript.write_text(json.dumps({"message": {"usage": {"cache_read_input_tokens": 148_000}}}) + "\n")
        self.assertIn("148k tokens", run_hook("on_prompt.py", event, CLAUDE_PROJECT_DIR=str(project))
                      ["hookSpecificOutput"]["additionalContext"])
        with transcript.open("a") as file:
            file.write(json.dumps({"type": "system", "subtype": "compact_boundary"}) + "\n")
        said = run_hook("on_prompt.py", event, CLAUDE_PROJECT_DIR=str(project))["hookSpecificOutput"]["additionalContext"]
        self.assertNotIn("148k", said)
        self.assertIn("Finish the worktrees.", said, "a compaction drops the orders shown before it")

    def test_an_owed_full_check_pr_is_shown_at_a_sessions_start_until_paid(self):
        project = self.project()
        def debt(*args: str) -> None:
            subprocess.run([sys.executable, "scripts/check_pr_debt.py", *args], cwd=project, check=True,
                           env=os.environ | HERMETIC)
        self.assertEqual(run_hook("on_session_start.py", {}, CLAUDE_PROJECT_DIR=str(project)), {})
        debt("owe", "0123456789abcdef")
        said = run_hook("on_session_start.py", {}, CLAUDE_PROJECT_DIR=str(project))
        self.assertIn("0123456789ab", said["hookSpecificOutput"]["additionalContext"])
        debt("paid")
        self.assertEqual(run_hook("on_session_start.py", {}, CLAUDE_PROJECT_DIR=str(project)), {})

    def test_a_daily_token_audit_not_yet_in_its_log_is_said_at_a_sessions_start(self):
        project = self.project()
        log = project / "docs" / "contributors" / "design" / "research" / "token-audit-log.md"
        log.parent.mkdir(parents=True)
        def said(day: str) -> str:
            result = run_hook("on_session_start.py", {}, CLAUDE_PROJECT_DIR=str(project), ORPHEUM_TODAY=day)
            return result.get("hookSpecificOutput", {}).get("additionalContext", "")
        self.assertEqual(said("2026-12-16"), "", "no log, no audit")
        log.write_text("# The audit\n\nAudit: daily since 2026-12-15.\n\n## Day against day\n\n"
                       "## 2026-12-14\n\n## 2026-12-15\n\n### 2026-12-20\n")
        self.assertEqual(said("2026-12-15"), "", "the day's entry is written")
        self.assertIn("is 2026-12-15's", said("2026-12-16"))
        self.assertIn("token-audit-log.md", said("2026-12-18"))
        log.write_text(log.read_text().replace("Audit: daily since 2026-12-15.", "Audit: ended 2026-12-30."))
        self.assertEqual(said("2026-12-31"), "", "the owner ended it")

    def test_a_provider_review_of_an_earlier_month_is_said_at_a_sessions_start(self):
        project = self.project()
        ops = project / "ops"
        def said(day: str) -> str:
            result = run_hook("on_session_start.py", {}, CLAUDE_PROJECT_DIR=str(project), ORPHEUM_TODAY=day,
                              ORPHEUM_OPS_DIR=str(ops))
            return result.get("hookSpecificOutput", {}).get("additionalContext", "")
        self.assertEqual(said("2027-01-01"), "", "no ops repository, nothing to review")
        ops.mkdir()
        (ops / "providers.md").write_text("# Providers\n\nReviewed: 2026-12-25\n")
        self.assertEqual(said("2026-12-31"), "", "reviewed this month")
        self.assertIn("provider review is owed", said("2027-01-01"))
        self.assertIn("2026-12-25", said("2027-01-01"))
        (ops / "providers.md").write_text("# Providers\n")
        self.assertIn("no \"Reviewed: YYYY-MM-DD\" line", said("2026-12-31"))

    def test_the_morning_ci_look_is_owed_at_a_sessions_start_until_todays_is_made(self):
        project = self.project()
        def said(day: str) -> str:
            result = run_hook("on_session_start.py", {}, CLAUDE_PROJECT_DIR=str(project), ORPHEUM_TODAY=day)
            return result.get("hookSpecificOutput", {}).get("additionalContext", "")
        self.assertEqual(said("2027-01-01"), "", "no register, nothing to look for")
        register = project / "docs" / "contributors" / "flakes.md"
        register.parent.mkdir(parents=True)
        register.write_text("# Flaky tests\n")
        self.assertIn("morning CI look is owed", said("2027-01-01"))
        stamp = project / ".git" / "gate-logs" / "ci-evidence-looked"
        stamp.parent.mkdir(parents=True)
        stamp.write_text("2027-01-01T06:30:00+00:00\n")
        self.assertEqual(said("2027-01-01"), "", "today's look is made")
        self.assertIn("The last was 2027-01-01.", said("2027-01-02"))

    def test_the_days_fetch_of_sent_reports_and_the_reports_unread_are_said_at_a_sessions_start(self):
        project = self.project()
        ops = project / "ops"
        def said(day: str) -> str:
            result = run_hook("on_session_start.py", {}, CLAUDE_PROJECT_DIR=str(project), ORPHEUM_TODAY=day,
                              ORPHEUM_OPS_DIR=str(ops))
            return result.get("hookSpecificOutput", {}).get("additionalContext", "")
        self.assertEqual(said("2027-01-02"), "", "no queue named, nothing to fetch")
        (ops / "sent-reports" / "inbox").mkdir(parents=True)
        (ops / "sent-reports" / "remote").write_text("ssh host connectd\n")
        self.assertIn("fetch of sent reports is owed", said("2027-01-02"))
        stamp = project / ".git" / "gate-logs" / "report-inbox-fetched"
        stamp.parent.mkdir(parents=True)
        stamp.write_text("2027-01-02T06:30:00+00:00\n")
        self.assertEqual(said("2027-01-02"), "", "today's fetch is made and nothing waits")
        (ops / "sent-reports" / "inbox" / "20270102T120000Z-000000001.json").write_text("{}")
        self.assertIn("1 sent report(s) wait unread", said("2027-01-02"))

    def test_the_settings_register_both(self):
        hooks = json.loads((ROOT / ".claude" / "settings.json").read_text())["hooks"]
        self.assertIn("on_session_start.py", json.dumps(hooks["SessionStart"]))
        self.assertIn("on_prompt.py", json.dumps(hooks["UserPromptSubmit"]))
        self.assertIn("on_subagent_stop.py", json.dumps(hooks["SubagentStop"]))


if __name__ == "__main__":
    unittest.main()
