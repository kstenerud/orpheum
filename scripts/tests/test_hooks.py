# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the Claude Code hooks: each refusal fires on the case it exists for and
# ABOUTME: stays quiet on ordinary work, run as Claude Code runs them (JSON on stdin).
import json
import os
import shlex
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
HOOKS = ROOT / ".claude" / "hooks"
sys.path.insert(0, str(ROOT / "scripts"))
import gate_paths  # noqa: E402


# A hook sees only what a test names, never the session's environment or this clone's own git
# config, which differs between machines: CI's fresh clone has no core.hooksPath, and the commit
# guard refused every commit there while it passed where `make setup` had run (2026-10-19). So the
# hooks are installed by GIT_CONFIG_COUNT, which git reads over the clone's config, and an owner's
# flag (ORPHEUM_ALLOW_GATE_EDIT, ORPHEUM_ALLOW_DEPS) is set only by the test it is about.
HOOKS_INSTALLED = {"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "core.hooksPath", "GIT_CONFIG_VALUE_0": ".githooks"}
# A check-pr running on the machine is set aside the same way: the tests of its refusals say when one is.
HERMETIC = {"TZ": "UTC", "LC_ALL": "C.UTF-8", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1",
            "ORPHEUM_HOOKS_IGNORE_CHECK_PR": "1"}


# Where a hook keeps its agents' records while these tests run: never the repository's own
# (.claude/hooks/agents.py); the subagent tests' "a1" was written there (2026-10-27).
AGENTS_STATE = tempfile.mkdtemp()
# Where a hook finds the repository's test lock while these tests run: an empty folder, free, never the
# lock of the clone the tests run in, which another run may hold (scripts/gate_lock.py).
GATE_LOCK_DIR = tempfile.mkdtemp()
# Where a hook counts the lead's calls while these tests run: never the clone's own count (lead_calls.py).
LEAD_CALLS = tempfile.mkdtemp()


def run_hook(name: str, event: dict, **env: str) -> dict:
    named = {"PATH": os.environ["PATH"], "HOME": os.environ["HOME"], "CLAUDE_PROJECT_DIR": str(ROOT),
             "ORPHEUM_AGENTS_STATE_DIR": AGENTS_STATE, "ORPHEUM_GATE_LOCK_DIR": GATE_LOCK_DIR,
             "ORPHEUM_LEAD_CALLS_DIR": LEAD_CALLS}
    done = subprocess.run(
        [sys.executable, str(HOOKS / name)],
        input=json.dumps(event), capture_output=True, text=True, check=True,
        env=named | HERMETIC | HOOKS_INSTALLED | env,
    )
    return json.loads(done.stdout) if done.stdout.strip() else {}


def decision(result: dict) -> str:
    return result.get("hookSpecificOutput", {}).get("permissionDecision", "")


class PreEdit(unittest.TestCase):
    def edit(self, rel: str, **env: str) -> str:
        return decision(run_hook("pre_edit.py", {"tool_name": "Edit",
                                                 "tool_input": {"file_path": str(ROOT / rel)}}, **env))

    def test_gates_generated_and_ordinary_files(self):
        self.assertEqual(self.edit(".golangci.yml"), "deny")
        self.assertEqual(self.edit("web/tsconfig.base.json"), "deny")
        self.assertEqual(self.edit("internal/archtest/arch_test.go"), "deny")
        self.assertEqual(self.edit("internal/store/sqlcgen/models.go"), "deny")
        self.assertEqual(self.edit("internal/store/cachegen/models.go"), "deny")
        self.assertEqual(self.edit("internal/core/api/handler.go"), "")
        self.assertEqual(self.edit("docs/contributors/README.md"), "")

    def test_the_owners_flag_covers_the_session_not_its_subagents(self):
        """A subagent inherits the session's environment; `1` allows the session alone (2026-10-26)."""
        def by_agent(value: str) -> str:
            return decision(run_hook("pre_edit.py", {"tool_name": "Edit", "agent_id": "a1", "agent_type": "general-purpose",
                                                     "tool_input": {"file_path": str(ROOT / "Makefile")}},
                                     ORPHEUM_ALLOW_GATE_EDIT=value))
        self.assertEqual(by_agent("1"), "deny")
        self.assertEqual(by_agent("agents"), "")
        self.assertEqual(self.edit("Makefile", ORPHEUM_ALLOW_GATE_EDIT="agents"), "")
        shell = run_hook("pre_bash.py", {"agent_id": "a1", "tool_input": {"command": "echo x > Makefile"}},
                         ORPHEUM_ALLOW_GATE_EDIT="1")
        self.assertEqual(decision(shell), "deny")

    def test_owner_override_opens_gates_but_not_generated_code(self):
        self.assertEqual(self.edit("Makefile", ORPHEUM_ALLOW_GATE_EDIT="1"), "")
        self.assertEqual(self.edit("api/openapi.json", ORPHEUM_ALLOW_GATE_EDIT="1"), "deny")

    def test_a_committed_step_is_refused_with_both_routes_a_schema_change_takes(self):
        """Before production runs a change folds the last step; after, it appends (D228, D272 §5)."""
        # A step HEAD tracks: the commit that adds a new step runs this test before that step is
        # committed, and a step not yet committed may still be written.
        tracked = subprocess.run(["git", "ls-tree", "--name-only", "HEAD", "internal/store/migrations/"],
                                 cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
        # The baseline alone when no step follows it (D303's fold): with a CHECKPOINT, production has
        # run it, so it is as committed as any step (D272 section 5).
        steps = [path for path in sorted(tracked) if path.endswith(".sql")]
        step = ROOT / next((path for path in steps if "baseline" not in path), steps[0])
        result = run_hook("pre_edit.py", {"tool_name": "Edit", "tool_input": {"file_path": str(step)}})
        self.assertEqual(decision(result), "deny")
        reason = result["hookSpecificOutput"]["permissionDecisionReason"]
        self.assertIn("folds this last step into the baseline", reason)
        self.assertIn("CHECKPOINT", reason)

    def test_outside_the_project_is_not_our_business(self):
        self.assertEqual(self.edit("../elsewhere/Makefile"), "")


class Worktrees(unittest.TestCase):
    """An agent's worktree, at .claude/worktrees/<name>/ inside the project, is judged from its own
    root; a repository made inside the project is not a worktree, and its files stay judged from the
    project's (hooklib.root_of; 2026-10-26)."""

    def setUp(self) -> None:
        import shutil
        import tempfile
        self.project = Path(tempfile.mkdtemp(prefix="hooks-worktrees-"))
        self.addCleanup(shutil.rmtree, self.project)
        shutil.copytree(ROOT / "scripts", self.project / "scripts", ignore=shutil.ignore_patterns("__pycache__"))
        git = ["git", "-C", str(self.project), "-c", "user.name=t", "-c", "user.email=t@t"]
        subprocess.run([*git, "init", "-q"], check=True, env=os.environ | HERMETIC)
        subprocess.run([*git, "add", "scripts"], check=True, env=os.environ | HERMETIC)
        subprocess.run([*git, "commit", "-q", "-m", "x", "--no-verify"], check=True, env=os.environ | HERMETIC)
        self.tree = self.project / ".claude" / "worktrees" / "agent"
        subprocess.run([*git, "worktree", "add", "-q", str(self.tree)], check=True, env=os.environ | HERMETIC)

    def edit(self, path: Path) -> str:
        return decision(run_hook("pre_edit.py", {"tool_name": "Edit", "tool_input": {"file_path": str(path)}},
                                 CLAUDE_PROJECT_DIR=str(self.project)))

    def test_a_worktrees_files_are_judged_from_its_own_root(self):
        self.assertEqual(self.edit(self.tree / "internal" / "x.go"), "")
        self.assertEqual(self.edit(self.tree / "scripts" / "check_docs.py"), "deny")

    def test_a_repository_made_inside_the_project_is_no_way_round_a_gate(self):
        subprocess.run(["git", "init", "-q", str(self.project / "scripts")], check=True, env=os.environ | HERMETIC)
        self.assertEqual(self.edit(self.project / "scripts" / "check_docs.py"), "deny")

    def test_a_worktrees_edit_owes_its_own_gate_not_the_projects(self):
        run_hook("post_edit.py", {"tool_input": {"file_path": str(self.tree / "internal" / "x.go")}},
                 CLAUDE_PROJECT_DIR=str(self.project))
        self.assertTrue((self.tree / ".claude" / ".cache" / "check-pending-code").exists())
        self.assertFalse((self.project / ".claude" / ".cache" / "check-pending-code").exists())

    def test_from_a_worktree_that_is_the_project_its_surroundings_are_not_our_business(self):
        """Run in an agent's worktree, the project is the worktree; the main checkout around it is outside."""
        result = run_hook("pre_edit.py", {"tool_name": "Edit",
                                          "tool_input": {"file_path": str(self.tree / ".." / "elsewhere" / "Makefile")}},
                          CLAUDE_PROJECT_DIR=str(self.tree))
        self.assertEqual(decision(result), "")

    def test_a_shell_write_into_a_worktrees_gate_is_refused(self):
        target = self.tree / "scripts" / "check_docs.py"
        result = run_hook("pre_bash.py", {"tool_input": {"command": f"echo x > {target}"}},
                          CLAUDE_PROJECT_DIR=str(self.project))
        self.assertEqual(decision(result), "deny")


class AgentWorktreeBase(unittest.TestCase):
    def test_an_agents_worktree_starts_from_the_sessions_head(self):
        """The default base is the remote's default branch, which this sandbox never fetches: agents
        started from a commit days old and hit gates main had fixed (2026-10-26). `head` is the
        session's own HEAD (code.claude.com/docs/en/worktrees)."""
        settings = json.loads((ROOT / ".claude" / "settings.json").read_text())
        self.assertEqual(settings.get("worktree", {}).get("baseRef"), "head")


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

    def test_the_settings_register_both(self):
        hooks = json.loads((ROOT / ".claude" / "settings.json").read_text())["hooks"]
        self.assertIn("on_session_start.py", json.dumps(hooks["SessionStart"]))
        self.assertIn("on_prompt.py", json.dumps(hooks["UserPromptSubmit"]))
        self.assertIn("on_subagent_stop.py", json.dumps(hooks["SubagentStop"]))


class AgentLimits(unittest.TestCase):
    """The owner's usage rules applied at the launch and the call, not remembered (2026-10-31)."""

    def records(self) -> Path:
        directory = Path(tempfile.mkdtemp(prefix="hooks-agents-"))
        self.addCleanup(__import__("shutil").rmtree, directory)
        return directory

    def launch(self, records: Path, **tool_input: str) -> str:
        tool_input = {"isolation": "worktree", **tool_input}
        return decision(run_hook("pre_agent.py", {"tool_name": "Agent", "tool_input": {"prompt": "x", **tool_input}},
                                 ORPHEUM_AGENTS_STATE_DIR=str(records)))

    def test_a_launch_names_its_model_unless_it_is_a_fork(self):
        records = self.records()
        self.assertEqual(self.launch(records), "deny")
        self.assertEqual(self.launch(records, model="sonnet"), "")
        self.assertEqual(self.launch(records, subagent_type="fork"), "")

    def test_an_agent_that_can_edit_gets_a_worktree_and_a_reader_need_not(self):
        records = self.records()
        self.assertEqual(self.launch(records, model="sonnet", isolation=""), "deny")
        self.assertEqual(self.launch(records, model="sonnet", subagent_type="general-purpose", isolation=""), "deny")
        self.assertEqual(self.launch(records, subagent_type="fork", isolation=""), "deny")
        self.assertEqual(self.launch(records, model="haiku", subagent_type="Explore", isolation=""), "")
        self.assertEqual(self.launch(records, model="sonnet", isolation="worktree"), "")

    def test_a_fourth_agent_waits_for_one_of_three_running(self):
        import time
        records = self.records()
        for agent in ("a1", "a2", "a3"):
            (records / f"{agent}.json").write_text(json.dumps({"active": time.time()}))
        self.assertEqual(self.launch(records, model="sonnet"), "deny")
        (records / "a3.json").write_text(json.dumps({"active": time.time() - 5, "stopped": time.time()}))
        self.assertEqual(self.launch(records, model="sonnet"), "")
        (records / "a2.json").write_text(json.dumps({"active": time.time() - 3600}))
        self.act(records, "a4")  # the agent just launched, first acting
        self.assertEqual(self.launch(records, model="sonnet"), "", "an agent silent for an hour is not running")

    def act(self, records: Path, agent: str) -> str:
        said = run_hook("on_tool_done.py", {"agent_id": agent, "tool_name": "Read"}, ORPHEUM_AGENTS_STATE_DIR=str(records))
        return said.get("hookSpecificOutput", {}).get("additionalContext", "")

    def test_agents_launched_in_one_message_count_before_they_first_act(self):
        import time
        records = self.records()
        for _ in range(3):
            self.assertEqual(self.launch(records, model="sonnet"), "")
        self.assertEqual(self.launch(records, model="sonnet"), "deny", "three launched, none acted yet")
        for agent in ("a1", "a2"):
            self.act(records, agent)
        self.assertEqual(self.launch(records, model="sonnet"), "deny", "an agent acting takes up its launch")
        (records / ".launches").write_text(json.dumps([time.time() - 600]))
        self.assertEqual(self.launch(records, model="sonnet"), "", "a launch whose agent never started lapses")

    def test_a_silent_agent_counts_while_its_command_runs_and_not_once_it_died(self):
        import time
        records = self.records()
        quiet = time.time() - 6 * 60
        for agent in ("a1", "a2", "dead"):
            (records / f"{agent}.json").write_text(json.dumps({"active": quiet}))
        os.utime(records / "dead.json")
        self.assertEqual(self.launch(records, model="sonnet"), "", "silent six minutes and no process: died")
        command = subprocess.Popen(["sleep", "30"], env={**os.environ, "ORPHEUM_AGENT_ID": "a1"})
        self.addCleanup(lambda: (command.kill(), command.wait()))
        (records / ".launches").unlink()
        (records / "a3.json").write_text(json.dumps({"active": time.time()}))
        self.assertEqual(self.launch(records, model="sonnet"), "", "a1 waits on a command: a1 and a3 running")
        self.assertEqual(self.launch(records, model="sonnet"), "deny", "and the launch just noted")
        subprocess.run([sys.executable, str(HOOKS / "agents.py"), "stopped", "a1"], check=True,
                       env={**os.environ, "ORPHEUM_AGENTS_STATE_DIR": str(records)})
        self.assertEqual(self.launch(records, model="sonnet"), "", "the lead marked a1 stopped")

    def test_parallel_calls_lose_no_count_and_a_resumed_agent_starts_anew(self):
        import time
        from concurrent.futures import ThreadPoolExecutor
        records = self.records()
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(lambda _: self.act(records, "a1"), range(16)))
        self.assertEqual(json.loads((records / "a1.json").read_text())["calls"], 16)
        (records / "a1.json").write_text(json.dumps({"active": 1.0, "calls": 170, "reminded": 150,
                                                     "stopped": time.time()}))
        self.assertEqual(self.act(records, "a1"), "", "resumed by a message: a new brief, a new count")
        self.assertEqual(json.loads((records / "a1.json").read_text())["calls"], 1)

    def test_an_agent_past_its_briefs_size_is_told_to_report_and_stop(self):
        records = self.records()
        def call(agent: str = "a7") -> str:
            said = run_hook("on_tool_done.py", {"agent_id": agent, "tool_name": "Read"},
                            ORPHEUM_AGENTS_STATE_DIR=str(records))
            return said.get("hookSpecificOutput", {}).get("additionalContext", "")
        (records / "a7.json").write_text(json.dumps({"active": 1.0, "calls": 148, "warned": 120}))
        self.assertEqual(call(), "")
        self.assertIn("tool call 150", call())
        self.assertEqual(call(), "")
        self.assertEqual(json.loads((records / "a7.json").read_text())["calls"], 151)
        self.assertEqual(run_hook("on_tool_done.py", {"tool_name": "Read"}, ORPHEUM_AGENTS_STATE_DIR=str(records)),
                         {}, "the session itself is not counted")
        sys.path.insert(0, str(HOOKS))
        import on_tool_done  # noqa: PLC0415
        self.assertIsNotNone(on_tool_done.reminder(175, 150))
        self.assertIsNone(on_tool_done.reminder(176, 175))
        self.assertIsNotNone(on_tool_done.reminder(152), "a count that skipped 150 still reminds")
        self.assertIsNone(on_tool_done.reminder(160, 152))

    def test_an_agent_is_warned_at_four_fifths_of_its_briefs_budget_and_stopped_at_it(self):
        records, session = self.records(), Path(tempfile.mkdtemp()) / "session.jsonl"
        transcript = session.with_suffix("") / "subagents" / "agent-a9.jsonl"
        transcript.parent.mkdir(parents=True)
        brief = {"type": "user", "message": {"content": "Build the thing.\n\nCall budget: 10\n"}}
        quoted = {"type": "user", "message": {"content": [{"type": "tool_result", "content": "Call budget: 900"}]}}
        transcript.write_text(json.dumps(brief) + "\n" + json.dumps(quoted) + "\n")
        def call() -> str:
            said = run_hook("on_tool_done.py", {"agent_id": "a9", "tool_name": "Read", "transcript_path": str(session)},
                            ORPHEUM_AGENTS_STATE_DIR=str(records))
            return said.get("hookSpecificOutput", {}).get("additionalContext", "")
        said = [call() for _ in range(10)]
        self.assertEqual(said[:7], [""] * 7)
        self.assertIn("tool call 8; your budget is 10: about 2 left", said[7], "warned at four fifths, not by a quoted budget")
        self.assertEqual(said[8], "", "warned once")
        self.assertIn("your budget is 10", said[9])
        self.assertIn("The lead resumes you", said[9])

    def test_a_resumed_agent_gets_the_budget_its_message_states_up_to_the_ceiling(self):
        import time
        records, session = self.records(), Path(tempfile.mkdtemp()) / "session.jsonl"
        transcript = session.with_suffix("") / "subagents" / "agent-a9.jsonl"
        transcript.parent.mkdir(parents=True)
        messages = [{"type": "user", "message": {"content": "Call budget: 10"}},
                    {"type": "user", "message": {"content": [{"type": "text", "text": "Go on.\nCall budget: 15"}]}}]
        transcript.write_text("".join(json.dumps(m) + "\n" for m in messages))
        (records / "a9.json").write_text(json.dumps({"active": 1.0, "calls": 10, "reminded": 10, "budget": 10,
                                                     "first_budget": 10, "stopped": time.time()}))
        def call() -> str:
            said = run_hook("on_tool_done.py", {"agent_id": "a9", "tool_name": "Read", "transcript_path": str(session)},
                            ORPHEUM_AGENTS_STATE_DIR=str(records))
            return said.get("hookSpecificOutput", {}).get("additionalContext", "")
        said = [call() for _ in range(10)]
        record = json.loads((records / "a9.json").read_text())
        self.assertEqual((record["spent"], record["budget"], record["first_budget"]), (10, 10, 10),
                         "15 asked, 10 given: twice the brief's 10 is the ceiling")
        self.assertIn("tool call 10 of this run (20 in all); your budget is 10", said[9])
        self.assertIn("This is the ceiling", said[9])

    def test_the_records_directory_is_asked_of_git_once_not_once_per_record(self):
        from unittest import mock
        sys.path.insert(0, str(HOOKS))
        import agents  # noqa: PLC0415
        agents._git_agents_dir.cache_clear()
        real, asked = subprocess.run, []
        with mock.patch.dict(os.environ, {"ORPHEUM_AGENTS_STATE_DIR": ""}), \
                mock.patch.object(agents.subprocess, "run", lambda *a, **k: asked.append(a) or real(*a, **k)):
            for _ in range(5):
                agents.state("nobody", ROOT)
        self.assertEqual(len(asked), 1, "6,012 records asked git 12,000 times and held a launch 7 s (2026-10-31)")

    def test_the_settings_register_them(self):
        hooks = json.dumps(json.loads((ROOT / ".claude" / "settings.json").read_text())["hooks"])
        self.assertIn("pre_agent.py", hooks)
        self.assertIn("on_tool_done.py", hooks)


class LeadCalls(unittest.TestCase):
    """The lead's calls since the owner's last message are counted and said to it and to the owner, never
    refused (the owner, 2026-12-15)."""

    def counts(self, **recorded: int) -> Path:
        directory = Path(tempfile.mkdtemp(prefix="hooks-lead-calls-"))
        self.addCleanup(__import__("shutil").rmtree, directory)
        if recorded:
            (directory / "s1.json").write_text(json.dumps(recorded))
        return directory

    def call(self, counts: Path, tool: str = "Read", command: str | None = None, **event: str) -> str:
        tool_input = {"command": command} if command is not None else {"file_path": "a.go"}
        said = run_hook("on_tool_done.py", {"session_id": "s1", "tool_name": tool, "tool_input": tool_input, **event},
                        ORPHEUM_LEAD_CALLS_DIR=str(counts))
        return said.get("hookSpecificOutput", {}).get("additionalContext", "")

    def recorded(self, counts: Path) -> dict:
        return json.loads((counts / "s1.json").read_text())

    def test_every_call_is_counted_and_a_read_by_tool_or_by_shell_as_a_read(self):
        counts = self.counts()
        self.call(counts, "Read")
        self.call(counts, "Grep")
        self.call(counts, "Bash", "cd /home/x/y && grep -n a b | head")
        self.call(counts, "Bash", "git log --oneline -3")
        self.call(counts, "Bash", "sed -n 1,20p a.go")
        self.call(counts, "Bash", "sed -i s/a/b/ a.go")
        self.call(counts, "Bash", "make spot")
        self.call(counts, "Bash", "git commit -q -F message")
        self.call(counts, "Edit")
        self.assertEqual(self.recorded(counts), {"calls": 9, "reads": 5})

    def test_the_lead_is_told_its_count_at_its_mark_and_then_at_each_doubling_alone(self):
        counts = self.counts(calls=148, reads=90)
        self.assertEqual(self.call(counts), "")
        said = self.call(counts)
        self.assertIn("150 tool calls since the owner's last message, 92 of them reads", said)
        self.assertIn("Said again at 300", said)
        self.assertEqual(self.call(counts), "", "told once at a mark")
        (counts / "s1.json").write_text(json.dumps({"calls": 298, "reads": 0, "reminded": 150}))
        self.assertEqual(self.call(counts, "Edit"), "")
        said = self.call(counts, "Edit")
        self.assertIn("300 tool calls", said)
        self.assertIn("Said again at 600", said)
        (counts / "s1.json").write_text(json.dumps({"calls": 598, "reads": 0, "reminded": 300}))
        self.assertEqual(self.call(counts), "", "a night's work is not told at every 150")
        self.assertIn("600 tool calls", self.call(counts))
        # Calls of one message end together: a count that passed its mark unseen is still told.
        (counts / "s1.json").write_text(json.dumps({"calls": 153, "reads": 0}))
        self.assertIn("154 tool calls", self.call(counts))

    def test_the_owners_message_starts_the_count_again_and_an_agents_does_not(self):
        counts = self.counts(calls=200, reads=100, reminded=150, reported=200)
        run_hook("on_prompt.py", {"session_id": "s1", "agent_id": "a1"}, ORPHEUM_LEAD_CALLS_DIR=str(counts))
        self.assertEqual(self.recorded(counts)["calls"], 200)
        run_hook("on_prompt.py", {"session_id": "s1"}, ORPHEUM_LEAD_CALLS_DIR=str(counts))
        self.assertEqual(self.recorded(counts), {})
        self.assertEqual(self.call(counts), "")
        self.assertEqual(self.recorded(counts), {"calls": 1, "reads": 1})

    def test_an_agents_call_is_none_of_the_leads(self):
        counts = self.counts()
        self.call(counts, agent_id="a1")
        self.assertFalse((counts / "s1.json").exists())

    def test_the_owner_is_told_the_count_at_the_end_of_a_turn_past_the_mark_once(self):
        def stop(counts: Path, **event: str) -> dict:
            return run_hook("on_stop_calls.py", {"session_id": "s1", **event}, ORPHEUM_LEAD_CALLS_DIR=str(counts))
        self.assertEqual(stop(self.counts()), {})
        self.assertEqual(stop(self.counts(calls=149, reads=60)), {}, "a turn under the mark says nothing")
        counts = self.counts(calls=160, reads=80)
        self.assertEqual(stop(counts, agent_id="a1"), {}, "an agent's stop is not the lead's turn")
        self.assertEqual(stop(counts)["systemMessage"],
                         "The lead made 160 tool calls since your last message, 80 of them reads (its mark is 150).")
        self.assertEqual(stop(counts), {}, "a turn ended twice at one count is told once")
        self.call(counts)
        self.assertIn("161 tool calls", stop(counts)["systemMessage"])

    def test_the_settings_register_the_turns_end(self):
        hooks = json.loads((ROOT / ".claude" / "settings.json").read_text())["hooks"]
        self.assertIn("on_stop_calls.py", json.dumps(hooks["Stop"]))


class SubagentStop(unittest.TestCase):
    """An agent that stops to wait for its own background gate is told to wait in the foreground (F14)."""

    def verdict(self, said: str, running: bool, active: bool = False) -> dict:
        from unittest import mock
        sys.path.insert(0, str(HOOKS))
        import on_subagent_stop  # noqa: PLC0415
        import io
        out = io.StringIO()
        event = {"last_assistant_message": said, "stop_hook_active": active}
        with mock.patch.object(on_subagent_stop.hooklib, "read_event", lambda: event), \
                mock.patch.object(on_subagent_stop, "gate_running", lambda: running), \
                mock.patch.object(on_subagent_stop.sys, "stdout", out):
            on_subagent_stop.main()
        return json.loads(out.getvalue()) if out.getvalue() else {}

    def test_waiting_on_a_running_gate_is_blocked_once(self):
        said = "I'll wait for the background make check to finish."
        self.assertEqual(self.verdict(said, running=True).get("decision"), "block")
        self.assertEqual(self.verdict(said, running=False), {}, "nothing is running: let it stop")
        self.assertEqual(self.verdict("Done; all gates passed.", running=True), {}, "it is not waiting")
        self.assertEqual(self.verdict(said, running=True, active=True), {}, "told once already")


class PreBash(unittest.TestCase):
    def bash(self, command: str, **env: str) -> str:
        return decision(run_hook("pre_bash.py", {"tool_name": "Bash",
                                                 "tool_input": {"command": command}}, **env))

    def test_dependency_additions_are_refused(self):
        for cmd in ("go get golang.org/x/exp", "npm install left-pad", "npm i -D left-pad",
                    "npm --prefix web install react-query", "pnpm add x", "pip install requests"):
            self.assertEqual(self.bash(cmd), "deny", cmd)
        for cmd in ("npm ci", "npm --prefix web ci", "go mod download", "npm install", "npm run check"):
            self.assertEqual(self.bash(cmd), "", cmd)
        self.assertEqual(self.bash("go get golang.org/x/exp", ORPHEUM_ALLOW_DEPS="1"), "")

    def test_hook_bypass_and_force_push_are_refused(self):
        self.assertEqual(self.bash("git commit --no-verify -m x"), "deny")
        self.assertEqual(self.bash("git push --force origin main"), "deny")

    def test_a_tag_is_made_by_the_release_tag_target_alone(self):
        for made in ("git tag -a v1.2.3 -m release", "git tag v1.2.3", "cd x && git tag -a v1.2.3 -F msg",
                     "git tag -f v1.2.3 HEAD"):
            self.assertEqual(self.bash(made), "deny", made)
        for read in ("git tag", "git tag --list 'v[0-9]*' --sort=-v:refname", "git tag -l", "git tag -d v1.2.3",
                     "git tag --contains HEAD", "git tag -n3", "git describe --tags",
                     "make release-tag VERSION=v1.2.3 MESSAGE=/tmp/m"):
            self.assertEqual(self.bash(read), "", read)
        self.assertEqual(self.bash("git push origin work/scan"), "")

    def test_shell_writes_to_gates_are_refused(self):
        for cmd in ("sed -i 's/15/40/' .golangci.yml", "echo x >> Makefile",
                    "echo x > scripts/check_docs.py", "cp /tmp/x.py scripts/check_docs.py",
                    "mv new.yml .golangci.yml", "rm scripts/__pycache__/*.pyc",
                    "cat a | tee -a deps/go.allow", "chmod -x .githooks/pre-commit",
                    "cd internal && echo x > archtest/rules_test.go",
                    "perl -pi -e 's/a/b/' sqlc.yaml", "echo x >| Makefile",
                    "cp -t scripts/ x.py", "go build ./... 2>&1 > Makefile",
                    "echo x > $UNKNOWN_ROOT/Makefile"):
            self.assertEqual(self.bash(cmd), "deny", cmd)
        self.assertEqual(self.bash("echo x >> Makefile", ORPHEUM_ALLOW_GATE_EDIT="1"), "")

    def test_reading_or_mentioning_a_gate_is_not_writing_one(self):
        """The specimens audit-2026-09-24 section 4.1 records, and their relatives."""
        scratch = "/tmp/scratchpad"
        for cmd in ("cat Makefile", "ls scripts/ 2>/dev/null", "git config core.hooksPath",
                    "git config --get core.hooksPath",
                    'grep -rn "go get" docs/ | head',
                    f"grep -rn Clock internal/archtest > {scratch}/arch.txt 2>&1",
                    f"cd {scratch}/sq && cat > sqlc.yaml",
                    f"echo '- [x](x.md)' >> {Path.home()}/.claude/projects/p/memory/MEMORY.md",
                    f"python3 scripts/check_docs.py > {scratch}/docs.log 2>&1",
                    "git diff -- Makefile scripts/ > /yoloai/files/gates.patch",
                    f"S={scratch}; rm -rf $S/gp && git clone -q . $S/gp && cd $S/gp && wc -l Makefile",
                    "python3 - <<'EOF'\nprint('go get and --no-verify are words here')\nEOF",
                    "go test ./... 2>&1 | tee /tmp/test.log",
                    "sed -n 1,20p Makefile", "sed 's/a/b/' scripts/x.py > /tmp/x.py",
                    "cp scripts/check_docs.py /tmp/", "make check 2>&1 | tail -3"):
            self.assertEqual(self.bash(cmd), "", cmd)

    def test_hooks_path_may_be_read_but_not_repointed(self):
        for cmd in ("git config core.hooksPath /dev/null", "git config --unset core.hooksPath",
                    "git -c core.hooksPath=/dev/null commit -m x", "git config set core.hooksPath x"):
            self.assertEqual(self.bash(cmd), "deny", cmd)

    def test_commit_messages_are_text_not_writes(self):
        heredoc = ("git commit -q -F - <<'EOF'\nbuild: gates in scripts/ and the Makefile\n\n"
                   "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\nEOF\n"
                   "python3 scripts/lint_commits.py --base HEAD~1")
        self.assertEqual(self.bash(heredoc), "")
        quoted = 'git commit -m "fix: tidy scripts/ output > noise"'
        self.assertEqual(self.bash(quoted), "")
        self.assertEqual(self.bash('git commit -m "docs: never use go get or --no-verify"'), "")


class CommitNeedsHooks(unittest.TestCase):
    def test_a_commit_is_refused_where_gits_hooks_are_not_installed(self):
        import tempfile

        sys.path.insert(0, str(HOOKS))
        import pre_bash  # noqa: PLC0415

        for cmd in ("git commit -q -m x", "make check; git commit -m x", "env A=1 git -C . commit -F -",
                    "cd /x && git commit --amend"):
            self.assertTrue(pre_bash.runs_git_commit(cmd), cmd)
        for cmd in ("git log --grep commit", "git status", "echo git commit", "grep -n commit x"):
            self.assertFalse(pre_bash.runs_git_commit(cmd), cmd)
        bare = Path(tempfile.mkdtemp())
        subprocess.run(["git", "init", "-q", str(bare)], check=True)
        self.assertFalse(pre_bash.hooks_installed(bare))
        subprocess.run(["git", "-C", str(bare), "config", "core.hooksPath", ".githooks"], check=True)
        self.assertTrue(pre_bash.hooks_installed(bare))
        # A tool that adds a worktree rewrites the path as absolute: the same hooks, still installed.
        subprocess.run(["git", "-C", str(bare), "config", "core.hooksPath", str(bare / ".githooks")], check=True)
        self.assertTrue(pre_bash.hooks_installed(bare))
        subprocess.run(["git", "-C", str(bare), "config", "core.hooksPath", "/dev/null"], check=True)
        self.assertFalse(pre_bash.hooks_installed(bare))


class TestsRunHoldingTheLock(unittest.TestCase):
    """A test command typed in a session runs holding the repository's test lock (scripts/gate_lock.py):
    agents' runs by hand beside each other and the gates loaded the machine to 70 on 8 cores and failed
    each other's browser tests (the owner, 2026-11-04)."""

    def test_what_each_command_holds_the_lock_as(self):
        sys.path.insert(0, str(HOOKS))
        import pre_bash  # noqa: PLC0415

        for cmd in ("./dev go test -run X ./internal/core/api/", "npm --prefix web test -- x.ts",
                    "cd web && npx vitest run x", "./dev npm --prefix web run test:browser -- x",
                    "make test-browser", "go vet ./...", "make spot && go test ./x/",
                    # A prefix's options and arguments are passed over too (2026-11-04: agents'
                    # `timeout 600 npm test` ran outside the lock).
                    "timeout 600 npm --prefix web test -- x.tsx 2>&1 | tail -60",
                    "cd /x && timeout -k 5 600 npm --prefix web test -- x.tsx", "nice -n 19 go test ./x/",
                    "env -u CI FOO=1 npx vitest run x", "ionice -c 3 nice -n 10 ./dev go test ./x/",
                    "time -p npm --prefix web test", "stdbuf -oL npx vitest run x",
                    # Inside a loop, a conditional or a group, and in a shell's -c script (2026-11-04:
                    # an agent's `for i in 1 2; do npm test …; done` ran outside the lock).
                    "for i in 1 2; do npm test -- --config vitest.browser.config.ts x; done",
                    "while true; do go test ./x/; done", "if true; then npx vitest run x; fi",
                    "{ npm --prefix web test; }", "! go test ./x/", 'bash -c "npm --prefix web test -- x"',
                    "sh -c 'go test ./...'", 'bash -lc "cd web && npx vitest run x"'):
            self.assertEqual(pre_bash.lock_kind(cmd), "test", cmd)
        for cmd in ("python3 scripts/check_revert_red.py --base x", "./dev python3 scripts/check_pr_snapshot.py"):
            self.assertEqual(pre_bash.lock_kind(cmd), "gate", cmd)
        # Gates that take the lock themselves, naming what they are, and a commit, whose spot check does.
        for cmd in ("make check", "./dev make check-pr > /tmp/log 2>&1", "make -j6 spot", "make spot BASE=HEAD~3",
                    "make check-revert-red ONLY=x", "make check-pr-failed", "git commit -q -F -",
                    "git status --short", "go build ./...", "echo go test", "timeout 5 make check",
                    "nice -n 19 git commit -q -F -", 'bash -c "echo hi"', "bash script.sh",
                    "echo do npm test", "for f in a b; do echo $f; done"):
            self.assertIsNone(pre_bash.lock_kind(cmd), cmd)

    def test_the_hook_runs_a_test_command_through_the_lock_in_its_own_shell(self):
        command = "cd web && npx vitest run 'a b.ts'"
        said = run_hook("pre_bash.py", {"cwd": str(ROOT), "tool_input": {"command": command}})
        ran = said["hookSpecificOutput"]["updatedInput"]["command"]
        self.assertEqual(shlex.split(ran)[1:], [str(ROOT / "scripts" / "gate_lock.py"), "--as", "test", "bash", "-c",
                                                command])
        self.assertEqual(run_hook("pre_bash.py", {"cwd": str(ROOT), "tool_input": {"command": "make check"}}), {})

    def test_an_agents_test_command_is_both_locked_and_tagged(self):
        said = run_hook("pre_bash.py", {"cwd": str(ROOT), "agent_id": "a1",
                                        "tool_input": {"command": "go test ./x/"}})
        ran = said["hookSpecificOutput"]["updatedInput"]["command"]
        self.assertIn("ORPHEUM_AGENT_ID=a1", ran)
        self.assertIn("gate_lock.py --as test bash -c 'go test ./x/'", ran)

    def test_a_command_that_would_spend_its_timeout_waiting_for_the_lock_is_refused(self):
        # The lock's wargaming, 2026-11-04: an agent's commit behind a 5-minute make check timed out at
        # 2 minutes before its own spot check began, and the agent took the tests for hung.
        sys.path.insert(0, str(HOOKS))
        import gate_lock  # noqa: PLC0415
        import pre_bash  # noqa: PLC0415

        busy = (300.0, "check has held it 1 min")
        for cmd in ("git commit -q -F -", "make spot", "./dev make check-pr", "go test ./x/"):
            self.assertTrue(pre_bash.waits_on_the_lock(cmd), cmd)
        self.assertFalse(pre_bash.waits_on_the_lock("git status"))
        with mock.patch.object(gate_lock, "expected_wait", return_value=busy):
            said = pre_bash.wait_refusal({"tool_input": {"command": "git commit -q -F -"}}, "git commit -q -F -")
            self.assertIn("check has held it 1 min", said)
            self.assertIn("run_in_background", said)
            self.assertIsNone(pre_bash.wait_refusal(
                {"tool_input": {"command": "make spot", "run_in_background": True}}, "make spot"))
            self.assertIsNone(pre_bash.wait_refusal(
                {"tool_input": {"command": "make spot", "timeout": 600_000}}, "make spot"))
            self.assertIsNone(pre_bash.wait_refusal({"tool_input": {"command": "ls"}}, "ls"))
        with mock.patch.object(gate_lock, "expected_wait", return_value=(20.0, "spot has held it 10 s")):
            self.assertIsNone(pre_bash.wait_refusal({"tool_input": {"command": "make spot"}}, "make spot"))

    def test_a_test_command_in_another_repository_takes_no_lock(self):
        with tempfile.TemporaryDirectory() as other:
            subprocess.run(["git", "init", "-q", other], check=True, env={**os.environ, **HERMETIC})
            self.assertEqual(run_hook("pre_bash.py", {"cwd": other, "tool_input": {"command": "go test ./..."}}), {})


class NothingTestsBesideCheckPr(unittest.TestCase):
    """While check-pr runs, a command that tests, lints or commits is refused and an edit is not; and the
    Stop hook leaves its make check for later (the owner, 2026-10-20)."""

    def test_tests_lints_and_commits_are_told_apart_from_reading_and_editing(self):
        sys.path.insert(0, str(HOOKS))
        import pre_bash  # noqa: PLC0415

        for cmd in ("./dev make check-pr > /tmp/log 2>&1", "make check", "make -j6 spot", "make test-browser",
                    "./dev go test -run X ./internal/core/api/", "go vet ./...", "npm --prefix web test -- x.ts",
                    "./dev npm --prefix web run test:browser -- x", "npx vitest run", "./dev git commit -q -F -",
                    "cd /x && env A=1 ./dev make check-pr-failed", "python3 scripts/check_revert_red.py",
                    "golangci-lint run ./..."):
            self.assertTrue(pre_bash.loads_the_machine(cmd, ROOT), cmd)
        for cmd in ("git status --short", "git diff 0b9a HEAD", "git stash", "make help", "make",
                    "grep -n check Makefile", "npm --prefix web ci", "go build ./...", "tail -5 /tmp/log",
                    "ps aux | grep '[c]heck_pr_snapshot'", "echo make check"):
            self.assertFalse(pre_bash.loads_the_machine(cmd, ROOT), cmd)

    def test_a_commit_in_another_repository_is_not_this_projects(self):
        """A commit in a sibling repository, orpheum-ops beside this clone, runs none of this project's gate,
        so check-pr does not hold it up (the owner, 2026-10-27); one in this clone, from anywhere, does."""
        sys.path.insert(0, str(HOOKS))
        import pre_bash  # noqa: PLC0415

        with tempfile.TemporaryDirectory() as other:
            subprocess.run(["git", "init", "-q", other], check=True, env={**os.environ, **HERMETIC})
            for cmd in (f"cd {other} && git commit -q -m x", f"git -C {other} commit -q -m x",
                        f"cd {other}; git add . && git commit -F -"):
                self.assertFalse(pre_bash.loads_the_machine(cmd, ROOT), cmd)
                self.assertTrue(pre_bash.loads_the_machine(cmd.replace(other, str(ROOT / "web")), ROOT), cmd)
            self.assertTrue(pre_bash.loads_the_machine("git commit -q -m x", ROOT))
            self.assertFalse(pre_bash.loads_the_machine("git commit -q -m x", Path(other)))
            self.assertTrue(pre_bash.loads_the_machine(f"git -C {other}/nowhere commit -m x", ROOT))

    def test_while_check_pr_runs_a_test_is_refused_and_a_read_is_not(self):
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import pre_bash  # noqa: PLC0415

        def verdict(command, run):
            refused = []
            event = {"tool_name": "Bash", "tool_input": {"command": command}}
            with mock.patch.object(pre_bash.hooklib, "read_event", lambda: event), \
                    mock.patch.dict(os.environ, {"ORPHEUM_GATE_LOCK_DIR": GATE_LOCK_DIR}), \
                    mock.patch.object(pre_bash.hooklib, "check_pr_running", lambda: run), \
                    mock.patch.object(pre_bash.hooklib, "deny", refused.append):
                pre_bash.main()
            return refused

        run = {"head": "1306f7b8fe48abc", "target": "check-pr-verbose", "started": "2026-10-20 19:05:00 UTC"}
        refused = verdict("./dev make check", run)
        self.assertEqual(len(refused), 1)
        self.assertIn("check-pr is running (make check-pr-verbose on 1306f7b8fe48", refused[0])
        self.assertEqual(verdict("git diff --stat", run), [])
        self.assertEqual(verdict("./dev make check", None), [])

    def test_the_stop_hook_leaves_its_check_for_after_check_pr(self):
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        pending = Path(tempfile.mkdtemp())
        targets = []

        def command(target, env):
            targets.append(target)
            return ["true"]

        running = {"head": "abc"}
        waiters = []
        with mock.patch.object(on_stop, "PENDING", pending), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: running or None), \
                mock.patch.object(on_stop, "already_passed", lambda: False), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop, "start_when_free", lambda: waiters.append(1)), \
                mock.patch.object(on_stop.worktrees, "clean", lambda root: ([], [])), \
                mock.patch.object(on_stop, "start_in_background", lambda flag: None), \
                mock.patch.object(on_stop.run_gate, "gate_command", command):
            (pending / "check-pending-code").touch()
            on_stop.main()
            self.assertEqual(targets, [])
            self.assertTrue((pending / "check-pending-code").exists())
            self.assertEqual(waiters, [1], "a waiter runs it once check-pr ends")
            running.clear()
            on_stop.main()
        self.assertEqual(targets, ["check-turn"])
        self.assertFalse((pending / "check-pending-code").exists())


class GatePaths(unittest.TestCase):
    def test_classification(self):
        self.assertTrue(gate_paths.is_gate("web/apps/web/tsconfig.json"))
        self.assertTrue(gate_paths.is_gate("testdata/baselines/scan.json"))
        self.assertFalse(gate_paths.is_gate("web/apps/web/src/App.tsx"))
        self.assertTrue(gate_paths.is_generated("web/package-lock.json"))
        self.assertFalse(gate_paths.is_committed_migration("internal/core/x.sql", ROOT))


class PostEditAndStop(unittest.TestCase):
    def test_docs_and_code_edits_leave_different_marks(self):
        # In a project of its own: the repository's marks are its live hooks', which an agent's edit
        # sets and a Stop hook clears while the gate runs this test (2026-10-24), and which the test
        # would otherwise clear under them.
        import shutil
        import tempfile
        project = Path(tempfile.mkdtemp(prefix="post-edit-marks-"))
        shutil.copytree(ROOT / "scripts", project / "scripts", ignore=shutil.ignore_patterns("__pycache__"))
        cache = project / ".claude" / ".cache"

        def edited(rel: str) -> None:
            run_hook("post_edit.py", {"tool_input": {"file_path": str(project / rel)}},
                     CLAUDE_PROJECT_DIR=str(project))

        edited("docs/x.md")
        self.assertTrue((cache / "check-pending-docs").exists())
        self.assertFalse((cache / "check-pending-code").exists())
        # A package's README is documentation too: its edit runs no test of the code.
        edited("web/packages/sdk/README.md")
        self.assertFalse((cache / "check-pending-code").exists())
        edited("internal/x.go")
        self.assertTrue((cache / "check-pending-code").exists())
        shutil.rmtree(project)


class PostEditFormats(unittest.TestCase):
    def test_an_edited_go_file_is_formatted_where_it_is(self):
        # A formatting slip is fixed after the edit, not found by the gate (the owner, 2026-10-20).
        import shutil
        import tempfile
        project = Path(tempfile.mkdtemp(prefix="post-edit-format-"))
        shutil.copytree(ROOT / "scripts", project / "scripts", ignore=shutil.ignore_patterns("__pycache__"))
        tools = project / "bin"
        tools.mkdir()
        (tools / "golangci-lint").write_text('#!/bin/sh\nshift\nfor f in "$@"; do echo "// formatted" >> "$f"; done\n')
        (tools / "golangci-lint").chmod(0o755)
        edited = project / "internal" / "x.go"
        edited.parent.mkdir(parents=True)
        edited.write_text("package x\n")
        run_hook("post_edit.py", {"tool_input": {"file_path": str(edited)}},
                 CLAUDE_PROJECT_DIR=str(project), PATH=f"{tools}:{os.environ['PATH']}")
        self.assertIn("// formatted", edited.read_text())


if __name__ == "__main__":
    unittest.main()
