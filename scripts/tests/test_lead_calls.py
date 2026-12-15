# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the count of the lead's tool calls since the owner's last message: what the hooks
# ABOUTME: count, when the lead and the owner are told, what resets it. Split from test_hooks.py by concern.
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_hooks import LEAD_CALLS, run_hook  # noqa: E402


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


if __name__ == "__main__":
    unittest.main()
