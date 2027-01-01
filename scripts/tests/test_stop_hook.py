# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the Stop hook's gate at a turn's end: what it runs for what changed, when it waits or
# ABOUTME: defers, and that a gate which cannot run blocks once. Split from test_hooks.py by concern.
import json
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HOOKS = ROOT / ".claude" / "hooks"
sys.path.insert(0, str(ROOT / "scripts"))


class StopWithoutMarks(unittest.TestCase):
    def test_the_stop_hook_gates_a_tree_changed_by_no_edit_it_saw(self):
        # A shell command's write or a picked commit leaves no mark; the tree is still not the one the
        # gate passed (the owner, 2026-10-30).
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        targets = []

        def command(target, env):
            targets.append(target)
            return ["true"]

        passed = {"value": False}
        with mock.patch.object(on_stop, "PENDING", Path(tempfile.mkdtemp())), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: passed["value"]), \
                mock.patch.object(on_stop, "changed_since_pass", lambda: ["internal/core/x.go", "docs/x.md"]), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop.worktrees, "clean", lambda root: ([], [])), \
                mock.patch.object(on_stop, "start_in_background", lambda flag: None), \
                mock.patch.object(on_stop.run_gate, "gate_command", command):
            on_stop.main()
            self.assertEqual(targets, ["check-turn"])
            passed["value"] = True
            on_stop.main()
        self.assertEqual(targets, ["check-turn"], "a tree the gate passed is not gated again")

    def test_a_tree_changed_only_in_documentation_behind_the_hooks_back_gets_the_documentation_check(self):
        # A docs commit made by a shell command left no mark and ran the whole make check (the owner,
        # 2026-10-31: "the checks done should be limited to the kind of change made").
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        targets = []

        def command(target, env):
            targets.append(target)
            return ["true"]

        with mock.patch.object(on_stop, "PENDING", Path(tempfile.mkdtemp())), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: False), \
                mock.patch.object(on_stop, "changed_since_pass", lambda: ["docs/contributors/lead.md", "AGENTS.md"]), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop.worktrees, "clean", lambda root: ([], [])), \
                mock.patch.object(on_stop, "start_in_background", lambda flag: None), \
                mock.patch.object(on_stop.run_gate, "gate_command", command):
            on_stop.main()
        self.assertEqual(targets, ["check-documentation"])


class StopCannotRun(unittest.TestCase):
    """A gate that cannot run blocks the turn once, then lets it end (the owner, 2026-11-01: an agent told
    not to build the image looped, the hook re-blocking each reply)."""

    def verdict(self, exit_code: int, stop_hook_active: bool) -> dict:
        import contextlib
        import io
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        said = io.StringIO()
        with mock.patch.object(on_stop, "PENDING", Path(tempfile.mkdtemp())), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {"stop_hook_active": stop_hook_active}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: False), \
                mock.patch.object(on_stop, "changed_since_pass", lambda: ["internal/core/x.go"]), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop.worktrees, "clean", lambda root: ([], [])), \
                mock.patch.object(on_stop, "start_in_background", lambda flag: None), \
                mock.patch.object(on_stop.run_gate, "gate_command",
                                  lambda target, env: [sys.executable, "-c", f"raise SystemExit({exit_code})"]), \
                contextlib.redirect_stdout(said):
            on_stop.main()
        return json.loads(said.getvalue() or "{}")

    def test_an_image_needing_building_blocks_the_first_stop_and_warns_on_the_next(self):
        needs_build = self._needs_build()
        self.assertEqual(self.verdict(needs_build, stop_hook_active=False).get("decision"), "block")
        again = self.verdict(needs_build, stop_hook_active=True)
        self.assertNotIn("decision", again)
        self.assertIn("could not run", again.get("systemMessage", ""))

    def test_a_failing_gate_blocks_every_stop(self):
        self.assertEqual(self.verdict(2, stop_hook_active=True).get("decision"), "block")

    def test_each_run_of_the_gate_is_recorded_with_its_length_load_and_ffmpeg_jobs(self):
        # The owner, 2026-11-01: a 30-minute turn could not be explained after it.
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        pending = Path(tempfile.mkdtemp())
        with mock.patch.object(on_stop, "PENDING", pending), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: False), \
                mock.patch.object(on_stop, "changed_since_pass", lambda: ["internal/core/x.go"]), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop, "ffmpeg_jobs", lambda: 2), \
                mock.patch.object(on_stop, "RUNS_KEPT", 2), \
                mock.patch.object(on_stop.worktrees, "clean", lambda root: ([], [])), \
                mock.patch.object(on_stop, "start_in_background", lambda flag: None), \
                mock.patch.object(on_stop.run_gate, "gate_command", lambda target, env: ["true"]):
            for _ in range(3):
                on_stop.main()
        runs = [json.loads(line) for line in (pending / on_stop.RUNS).read_text().splitlines()]
        self.assertEqual(len(runs), 2, "only the newest RUNS_KEPT runs are kept")
        self.assertEqual(runs[-1]["target"], "check-turn")
        self.assertEqual(runs[-1]["exit"], 0)
        self.assertEqual(runs[-1]["ffmpegJobs"], 2)
        for field in ("start", "seconds", "loadBefore", "loadAfter"):
            self.assertIn(field, runs[-1])

    def test_the_gate_is_marked_running_while_it_runs_and_unmarked_after(self):
        # The owner, 2026-11-04: a status line shows the gate running, which the hook cannot print.
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        pending = Path(tempfile.mkdtemp())
        seen = pending / "seen"
        mark = pending / on_stop.RUNNING
        with mock.patch.object(on_stop, "PENDING", pending), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: False), \
                mock.patch.object(on_stop, "changed_since_pass", lambda: ["internal/core/x.go"]), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop, "ffmpeg_jobs", lambda: 0), \
                mock.patch.object(on_stop.worktrees, "clean", lambda root: ([], [])), \
                mock.patch.object(on_stop, "start_in_background", lambda flag: None), \
                mock.patch.object(on_stop.run_gate, "gate_command",
                                  lambda target, env: ["cp", str(mark), str(seen)]):
            on_stop.main()
        during = json.loads(seen.read_text())
        self.assertEqual(during["target"], "check-turn")
        self.assertIn("start", during)
        self.assertFalse(mark.exists(), "the mark goes once the gate ends")

    def test_the_status_segment_shows_a_running_gate_and_nothing_for_a_dead_or_absent_one(self):
        import os
        import subprocess
        import tempfile

        sys.path.insert(0, str(HOOKS))
        import gate_status  # noqa: PLC0415

        root = Path(tempfile.mkdtemp())
        self.assertEqual(gate_status.segment(root, 100.0), "")
        (root / gate_status.MARK).parent.mkdir(parents=True)
        (root / gate_status.MARK).write_text(json.dumps({"target": "check", "start": 100.0, "pid": os.getpid()}))
        self.assertEqual(gate_status.segment(root, 230.0), "make check: 2m10s")
        gone = subprocess.Popen(["true"])
        gone.wait()
        (root / gate_status.MARK).write_text(json.dumps({"target": "check", "start": 100.0, "pid": gone.pid}))
        self.assertEqual(gate_status.segment(root, 230.0), "", "a killed hook's mark shows nothing")

    def _needs_build(self) -> int:
        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        return on_stop.run_gate.load_launcher().NEEDS_BUILD


class StopDeferred(unittest.TestCase):
    def test_the_stop_hook_runs_no_gate_while_checks_are_deferred_and_keeps_its_mark(self):
        # The owner, 2026-10-30: a design iterated on is checked once, when the owner is happy.
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        pending = Path(tempfile.mkdtemp())
        targets = []

        def command(target, env):
            targets.append(target)
            return ["true"]

        with mock.patch.object(on_stop, "PENDING", pending), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: False), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop.worktrees, "clean", lambda root: ([], [])), \
                mock.patch.object(on_stop, "start_in_background", lambda flag: None), \
                mock.patch.object(on_stop.run_gate, "gate_command", command):
            (pending / "check-pending-code").touch()
            (pending / on_stop.DEFERRED).touch()
            on_stop.main()
            self.assertEqual(targets, [])
            self.assertTrue((pending / "check-pending-code").exists())
            (pending / on_stop.DEFERRED).unlink()
            on_stop.main()
        self.assertEqual(targets, ["check-turn"])


class StopRunsTheGateForWhatChanged(unittest.TestCase):
    def test_a_documentation_only_turn_runs_the_documentation_gate_and_code_the_quick_part(self):
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        pending = Path(tempfile.mkdtemp())
        targets = []

        def command(target, env):
            targets.append(target)
            return ["true"]

        with mock.patch.object(on_stop, "PENDING", pending), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: False), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop.worktrees, "clean", lambda root: ([], [])), \
                mock.patch.object(on_stop, "start_in_background", lambda flag: None), \
                mock.patch.object(on_stop.run_gate, "gate_command", command):
            (pending / "check-pending-docs").touch()
            on_stop.main()
            (pending / "check-pending-docs").touch()
            (pending / "check-pending-code").touch()
            on_stop.main()
        # Documentation alone runs no test of the code (the owner, 2026-10-08).
        self.assertEqual(targets, ["check-documentation", "check-turn"])

    def test_a_tree_the_gate_already_passed_on_is_not_gated_again(self):
        """A turn that committed a checked tree owes nothing more (gate-throughput G2)."""
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        pending = Path(tempfile.mkdtemp())
        targets = []
        with mock.patch.object(on_stop, "PENDING", pending), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: True), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop, "start_in_background", lambda flag: None), \
                mock.patch.object(on_stop.run_gate, "gate_command", lambda target, env: targets.append(target) or ["true"]):
            (pending / "check-pending-code").touch()
            on_stop.main()
        self.assertEqual(targets, [])
        self.assertFalse((pending / "check-pending-code").exists(), "the owed gate is paid")

    def test_a_gate_running_defers_the_stop_hooks_gate_and_keeps_its_mark(self):
        """The Stop hook never queues behind another gate (scripts/gate_lock.py, F17)."""
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        pending = Path(tempfile.mkdtemp())
        targets, waiters = [], []
        with mock.patch.object(on_stop, "PENDING", pending), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: False), \
                mock.patch.object(on_stop, "gate_held", lambda: True), \
                mock.patch.object(on_stop, "start_when_free", lambda: waiters.append(1)), \
                mock.patch.object(on_stop, "start_in_background", lambda flag: None), \
                mock.patch.object(on_stop.run_gate, "gate_command", lambda target, env: targets.append(target) or ["true"]):
            (pending / "check-pending-code").touch()
            on_stop.main()
        self.assertEqual(targets, [])
        self.assertTrue((pending / "check-pending-code").exists(), "the gate is still owed")
        self.assertEqual(waiters, [1], "a waiter runs it as the lock frees")

    def test_a_gate_put_off_by_the_lock_runs_as_it_frees_and_the_next_turn_blocks_on_its_failure(self):
        # A commit made while check-pr ran was linted by nothing until the next check-pr (the owner,
        # 2026-11-24, the test-time stock-take's item 7).
        import tempfile
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        pending = Path(tempfile.mkdtemp())
        held = iter([True, True, False])
        slept, targets = [], []

        def command(target, env):
            targets.append(target)
            return [sys.executable, "-c", "print('lint: a long line'); raise SystemExit(2)"]

        printed = []
        with mock.patch.object(on_stop, "PENDING", pending), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: False), \
                mock.patch.object(on_stop, "gate_held", lambda: next(held, False)), \
                mock.patch.object(on_stop, "ffmpeg_jobs", lambda: 0), \
                mock.patch.object(on_stop.worktrees, "clean", lambda root: ([], [])), \
                mock.patch.object(on_stop, "block", lambda target, output: printed.append((target, output))), \
                mock.patch.object(on_stop.run_gate, "gate_command", command):
            (pending / "check-pending-code").touch()
            with mock.patch.object(on_stop.subprocess, "Popen") as started:
                on_stop.main()  # the lock is held: a waiter is started, nothing runs
            self.assertEqual((targets, started.call_args.args[0][-1]), ([], on_stop.WHEN_FREE))
            on_stop.when_free(sleep=slept.append)  # what the waiter runs
            self.assertEqual((targets, len(slept)), (["check-turn"], 1),
                             "it waited out the hold, then ran the gate's quick part, as a turn's end does (D916)")
            self.assertFalse(on_stop.waiter_running(on_stop.read_put_off() or {}))
            on_stop.main()  # the next turn's end
        self.assertEqual(len(printed), 1, "the next turn's end blocks with the put-off run's failure")
        self.assertEqual(printed[0][0], "check-turn")
        self.assertIn("lint: a long line", printed[0][1])
        self.assertIn("put off by the test lock", printed[0][1])
        self.assertFalse((pending / on_stop.PUT_OFF).exists(), "blocked once, then gone")


class StopLeavesTheBrowserStepsToTheBackground(unittest.TestCase):
    """The turn blocks on make check's quick part; its browser steps run after it and speak at the
    next turn's end (D681)."""

    def ended(self, on_stop, pending, command, late=None, quick=True, passed=False):
        """One turn's end: the targets it ran, the background runs it started and what it blocked with."""
        from unittest import mock

        targets, started, blocked = [], [], []

        def gate(target, env):
            targets.append(target)
            return command

        with mock.patch.object(on_stop, "PENDING", pending), \
                mock.patch.object(on_stop.hooklib, "read_event", lambda: {}), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "already_passed", lambda: passed), \
                mock.patch.object(on_stop, "turn_passed", lambda: quick), \
                mock.patch.object(on_stop, "changed_since_pass", lambda: ["web/apps/web/src/x.tsx"]), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop, "ffmpeg_jobs", lambda: 0), \
                mock.patch.object(on_stop.worktrees, "clean", lambda root: ([], [])), \
                mock.patch.object(on_stop, "start_in_background", started.append), \
                mock.patch.object(on_stop, "block", lambda target, output: blocked.append((target, output))), \
                mock.patch.object(on_stop.run_gate, "gate_command", gate):
            if late is not None:
                late()
            on_stop.main()
        return targets, started, blocked

    def hook(self):
        import tempfile

        sys.path.insert(0, str(HOOKS))
        import on_stop  # noqa: PLC0415

        return on_stop, Path(tempfile.mkdtemp())

    def test_a_passed_quick_part_ends_the_turn_and_starts_the_browser_steps_and_a_failed_one_starts_none(self):
        on_stop, pending = self.hook()
        (pending / "check-pending-code").touch()
        failing = [sys.executable, "-c", "print('lint: a long line'); raise SystemExit(2)"]
        targets, started, blocked = self.ended(on_stop, pending, failing)
        self.assertEqual((targets, started), (["check-turn"], []))
        self.assertEqual(blocked[0][0], "check-turn")
        targets, started, blocked = self.ended(on_stop, pending, ["true"])
        self.assertEqual((targets, started, blocked), (["check-turn"], [on_stop.BROWSER_FLAG], []))

    def background(self, on_stop, pending, command, stamped=None, snapshot=None):
        """The background run of the browser steps, on the quick part's tree "t1" in a tree of their own."""
        from unittest import mock

        ran_in = []

        def run(command, target, turns_own=True, cwd=None, real=on_stop.run_target):
            ran_in.append(cwd)
            return real(command, target, turns_own, cwd)

        with mock.patch.object(on_stop, "PENDING", pending), mock.patch.object(on_stop, "ffmpeg_jobs", lambda: 0), \
                mock.patch.object(on_stop, "turn_tree", lambda: "t1"), \
                mock.patch.object(on_stop, "snapshot", snapshot or (lambda tree_id: pending)), \
                mock.patch.object(on_stop, "stamp_passed", (stamped if stamped is not None else []).append), \
                mock.patch.object(on_stop, "run_target", run), \
                mock.patch.object(on_stop.run_gate, "gate_command", lambda target, env: command):
            on_stop.browser_part()
        return ran_in

    def test_the_browser_steps_failure_blocks_the_next_turns_end_once(self):
        on_stop, pending = self.hook()
        failing = [sys.executable, "-c", "print('1) [firefox] › home.spec.ts'); raise SystemExit(1)"]
        (pending / "check-pending-code").touch()  # an edit made since, which the run must leave owed
        stamped = []
        self.background(on_stop, pending, failing, stamped)
        self.assertTrue((pending / "check-pending-code").exists())
        self.assertEqual(stamped, [], "no pass recorded")
        runs = [json.loads(line) for line in (pending / on_stop.RUNS).read_text().splitlines()]
        self.assertEqual((runs[-1]["target"], runs[-1]["exit"]), ("check-browser", 1))
        (pending / "check-pending-code").unlink()
        targets, started, blocked = self.ended(on_stop, pending, ["true"])
        self.assertEqual((targets, started), ([], []), "the turn is blocked before any gate runs")
        self.assertEqual(blocked[0][0], "check-browser")
        self.assertIn("[firefox] › home.spec.ts", blocked[0][1])
        self.assertIn("in the background", blocked[0][1])
        self.assertFalse((pending / on_stop.BROWSER_PART).exists(), "said once, then gone")

    def test_the_browser_steps_run_in_their_own_tree_and_their_pass_is_make_checks_on_the_quick_parts_tree(self):
        # An edit made while they ran voided them, and the next turn's end ran the whole of make check,
        # 23 minutes once (the owner, 2027-01-01, D916).
        on_stop, pending = self.hook()
        own = pending / "own"
        own.mkdir()
        set_to, stamped = [], []

        def snapshot(tree_id):
            set_to.append(tree_id)
            return own

        ran_in = self.background(on_stop, pending, ["true"], stamped, snapshot)
        self.assertEqual((set_to, ran_in, stamped), (["t1"], [own], ["t1"]))
        self.assertFalse((pending / on_stop.BROWSER_PART).exists())

    def test_a_tree_changed_under_the_browser_steps_keeps_their_result(self):
        # The tree they test is their own: the working tree's moving on neither voids a pass nor drops a
        # failure, and the next turn's end runs only the quick part (D916).
        on_stop, pending = self.hook()
        stamped = []
        self.background(on_stop, pending, ["true"], stamped)
        self.assertEqual(stamped, ["t1"])
        (pending / "check-pending-code").touch()
        targets, started, blocked = self.ended(on_stop, pending, ["true"], quick=False)
        self.assertEqual((targets, started, blocked), (["check-turn"], [on_stop.BROWSER_FLAG], []))
        self.background(on_stop, pending, ["false"])
        targets, _started, blocked = self.ended(on_stop, pending, ["true"], quick=False)
        self.assertEqual((targets, blocked[0][0]), ([], "check-browser"))

    def test_a_tree_that_could_not_be_set_blocks_the_next_turns_end_saying_so(self):
        on_stop, pending = self.hook()

        def snapshot(tree_id):
            raise RuntimeError("git read-tree: fatal: not a tree object")

        self.background(on_stop, pending, ["true"], snapshot=snapshot)
        _targets, _started, blocked = self.ended(on_stop, pending, ["true"])
        self.assertIn("not a tree object", blocked[0][1])

    def test_no_quick_part_passed_runs_no_browser_step(self):
        from unittest import mock

        on_stop, pending = self.hook()
        with mock.patch.object(on_stop, "PENDING", pending), mock.patch.object(on_stop, "turn_tree", lambda: None), \
                mock.patch.object(on_stop.run_gate, "gate_command", lambda target, env: self.fail("ran")):
            on_stop.browser_part()
        self.assertFalse((pending / on_stop.BROWSER_PART).exists())

    def test_while_the_browser_steps_run_on_the_tree_as_it_is_the_turn_ends_with_nothing_more_owed(self):
        from unittest import mock

        on_stop, pending = self.hook()
        (pending / on_stop.BROWSER_PART).write_text(json.dumps({"pid": 4242, "since": 1.0}))
        with mock.patch.object(on_stop, "waiter_running", lambda note, flag=None: True):
            targets, started, blocked = self.ended(on_stop, pending, ["true"])
        self.assertEqual((targets, started, blocked), ([], [], []))
        self.assertTrue((pending / on_stop.BROWSER_PART).exists(), "their result is still to come")

    def test_browser_steps_still_running_on_a_tree_since_changed_are_waited_for_then_the_quick_part_runs(self):
        from unittest import mock

        on_stop, pending = self.hook()
        (pending / on_stop.BROWSER_PART).write_text(json.dumps({"pid": 4242, "since": 1.0}))
        (pending / "check-pending-code").touch()
        polls = []

        def running(note, flag=None):
            polls.append(flag)
            if len(polls) > 3:
                (pending / on_stop.BROWSER_PART).unlink(missing_ok=True)  # they passed
                return False
            return True

        with mock.patch.object(on_stop, "waiter_running", running), \
                mock.patch.object(on_stop, "BROWSER_POLL_SECONDS", 0):
            targets, started, blocked = self.ended(on_stop, pending, ["true"], quick=False)
        self.assertEqual((targets, started, blocked), (["check-turn"], [on_stop.BROWSER_FLAG], []),
                         "never ended: their run stands, and the quick part follows it")

    def test_browser_steps_running_past_the_wait_put_the_quick_part_off_until_they_end(self):
        from unittest import mock

        on_stop, pending = self.hook()
        (pending / on_stop.BROWSER_PART).write_text(json.dumps({"pid": 4242, "since": 1.0}))
        (pending / "check-pending-code").touch()
        clock = iter(range(0, 10_000, 100))
        with mock.patch.object(on_stop, "waiter_running", lambda note, flag=None: flag == on_stop.BROWSER_FLAG), \
                mock.patch.object(on_stop.time, "monotonic", lambda: next(clock)), \
                mock.patch.object(on_stop, "BROWSER_POLL_SECONDS", 0):
            targets, started, blocked = self.ended(on_stop, pending, ["true"], quick=False)
        self.assertEqual((targets, started, blocked), ([], [on_stop.WHEN_FREE], []))
        self.assertTrue((pending / on_stop.BROWSER_PART).exists(), "their result is still to come")

    def test_the_put_off_waiter_waits_for_the_browser_steps_then_runs_the_quick_part_and_starts_them_again(self):
        from unittest import mock

        on_stop, pending = self.hook()
        (pending / "check-pending-code").touch()
        going = iter([True, True, False])
        targets, started, slept = [], [], []

        def gate(target, env):
            targets.append(target)
            return ["true"]

        with mock.patch.object(on_stop, "PENDING", pending), \
                mock.patch.object(on_stop.hooklib, "check_pr_running", lambda: None), \
                mock.patch.object(on_stop, "gate_held", lambda: False), \
                mock.patch.object(on_stop, "browser_part_running", lambda: next(going, False)), \
                mock.patch.object(on_stop, "already_passed", lambda: False), \
                mock.patch.object(on_stop, "ffmpeg_jobs", lambda: 0), \
                mock.patch.object(on_stop, "start_in_background", started.append), \
                mock.patch.object(on_stop.run_gate, "gate_command", gate):
            on_stop.when_free(sleep=slept.append)
        self.assertEqual((targets, started, len(slept)), (["check-turn"], [on_stop.BROWSER_FLAG], 2))

    def test_a_note_whose_process_is_gone_or_is_not_the_browser_run_counts_as_no_run(self):
        import os

        on_stop, _ = self.hook()
        self.assertFalse(on_stop.waiter_running({"pid": os.getpid()}, on_stop.BROWSER_FLAG))
        self.assertFalse(on_stop.waiter_running({}, on_stop.BROWSER_FLAG))


class StopNamesTheUntestedFiles(StopLeavesTheBrowserStepsToTheBackground):
    """D717 §1: a file a probe found untested is said at the turn's end, once for each list."""

    def ended_saying(self, on_stop, pending, standing):
        import contextlib
        import io
        from unittest import mock

        with mock.patch.object(on_stop, "untested_standing", lambda: standing), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            targets, _started, _blocked = self.ended(on_stop, pending, ["true"])
        return targets, out.getvalue()

    def test_the_files_a_probe_found_untested_block_the_turns_end_once_and_again_for_another_list(self):
        on_stop, pending = self.hook()
        (pending / on_stop.UNTESTED_FOUND).write_text("a note\n")
        targets, out = self.ended_saying(on_stop, pending, "No test fails for 1 file(s)\n  scripts/b.py\n")
        self.assertEqual(targets, [], "said before any gate runs")
        self.assertEqual(json.loads(out)["decision"], "block")
        self.assertIn("scripts/b.py", json.loads(out)["reason"])
        targets, out = self.ended_saying(on_stop, pending, "No test fails for 1 file(s)\n  scripts/b.py\n")
        self.assertEqual((targets, out), (["check-turn"], ""), "the same list is said once, and the gate runs")
        _targets, out = self.ended_saying(on_stop, pending, "No test fails for 1 file(s)\n  scripts/c.py\n")
        self.assertIn("scripts/c.py", json.loads(out)["reason"], "another list is said")

    def test_nothing_is_said_without_the_probes_note_or_once_nothing_stands_and_the_note_goes(self):
        on_stop, pending = self.hook()
        targets, out = self.ended_saying(on_stop, pending, "No test fails for 1 file(s)\n")
        self.assertEqual((targets, out), (["check-turn"], ""), "no note, nothing asked")
        (pending / on_stop.UNTESTED_FOUND).write_text("a note\n")
        targets, out = self.ended_saying(on_stop, pending, "")
        self.assertEqual((targets, out), (["check-turn"], ""))
        self.assertFalse((pending / on_stop.UNTESTED_FOUND).exists(), "a note of nothing standing is gone")
        (pending / on_stop.UNTESTED_FOUND).write_text("a note\n")
        targets, out = self.ended_saying(on_stop, pending, None)
        self.assertEqual((targets, out), (["check-turn"], ""), "it could not be asked: the gate runs")


class StopSaysTheProbeIsOff(StopLeavesTheBrowserStepsToTheBackground):
    """A switch holding the background probe off is said at the turn's end, once while it stands."""

    def ended_with(self, on_stop, pending, switches):
        import contextlib
        import io
        from unittest import mock

        with mock.patch.object(on_stop, "probe_switches", lambda: switches), \
                mock.patch.object(on_stop, "untested_standing", lambda: None), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            targets, _started, _blocked = self.ended(on_stop, pending, ["true"])
        return targets, out.getvalue()

    def test_a_switch_holding_the_probe_off_blocks_the_turns_end_once_and_again_once_set_again(self):
        on_stop, pending = self.hook()
        off = "The background revert-red probe is off: .git/revert-red/background-off since 2026-11-30\n"
        targets, out = self.ended_with(on_stop, pending, off)
        self.assertEqual(targets, [], "said before any gate runs")
        self.assertEqual(json.loads(out)["decision"], "block")
        self.assertIn("background-off", json.loads(out)["reason"])
        self.assertEqual(self.ended_with(on_stop, pending, off), (["check-turn"], ""), "said once")
        self.assertEqual(self.ended_with(on_stop, pending, ""), (["check-turn"], ""), "none: nothing said")
        _targets, out = self.ended_with(on_stop, pending, off)
        self.assertIn("background-off", json.loads(out)["reason"], "set again, said again")

    def test_the_switches_are_read_from_the_probes_folder_with_when_each_was_set(self):
        import tempfile
        from unittest import mock

        on_stop, _pending = self.hook()
        import background_probe  # noqa: PLC0415 (on the path the hook gives)

        here = Path(tempfile.mkdtemp())
        with mock.patch.object(background_probe, "folder", lambda _root: here):
            self.assertEqual(on_stop.probe_switches(), "")
            (here / background_probe.OFF).touch()
            os.utime(here / background_probe.OFF, (1796000000, 1796000000))
            said = on_stop.probe_switches()
        self.assertIn(f"{here / background_probe.OFF} since 2026-11-30 00:53", said)
        self.assertIn("remove it once they are done", said)


class StopBehindTheTestLock(unittest.TestCase):
    def test_it_leaves_make_check_behind_a_long_gate_and_waits_behind_a_short_run(self):
        # Every test run takes the lock now (the owner, 2026-11-04): a turn ending during an agent's spot
        # check must still gate, waiting for it, not leave the turn ungated.
        from unittest import mock

        sys.path.insert(0, str(HOOKS))
        import gate_lock  # noqa: PLC0415
        import on_stop  # noqa: PLC0415

        for said, held in (("check-pr pid 1 since 10:00:00 UTC", True), ("check pid 1", True),
                           ("revert-red pid 1", True), ("", True), ("spot pid 1", False),
                           ("test pid 1", False), ("probe pid 1", False), (None, False)):
            with mock.patch.object(gate_lock, "holder", lambda root, said=said: said):
                self.assertEqual(on_stop.gate_held(), held, said)


if __name__ == "__main__":
    unittest.main()
