# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for gate_lock.py: one gate at a time on a repository, a second waits, a gate's own
# ABOUTME: sub-runs pass through, and whether one runs can be asked without waiting.
import fcntl
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

SCRIPTS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SCRIPTS))
import gate_lock  # noqa: E402
import go_test_lock  # noqa: E402

HERMETIC = {"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1"}


def repository(case: unittest.TestCase) -> Path:
    root = Path(tempfile.mkdtemp(prefix="gate-lock-"))
    case.addCleanup(shutil.rmtree, root, ignore_errors=True)
    subprocess.run(["git", "init", "-q", str(root)], check=True, env=os.environ | HERMETIC)
    return root


def run_lock(root: Path, *command: str, held: bool = False) -> subprocess.Popen[str]:
    env = {k: v for k, v in os.environ.items() if k not in (gate_lock.GATE_LOCK_HELD, gate_lock.GATE_LOCK_HOLDER)} | HERMETIC
    if held:
        env[gate_lock.GATE_LOCK_HELD] = "1"
    return subprocess.Popen([sys.executable, str(SCRIPTS / "gate_lock.py"), *command], cwd=root, env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)


def wait_for(path: Path, seconds: float = 30) -> None:
    """Waits until path exists: the locked command has started, so the lock is held."""
    deadline = time.monotonic() + seconds
    while not path.exists():
        if time.monotonic() > deadline:
            raise AssertionError(f"{path} never appeared")
        time.sleep(0.02)


class GateLock(unittest.TestCase):
    def test_a_second_gate_waits_for_the_first_and_says_so(self):
        root = repository(self)
        marker = root / "first-ran"
        started = root / "first-started"
        release = root / "release"
        # The first holds the lock until the second says it waits (30 s at most, so a second that says
        # nothing fails rather than hangs): a fixed 1 s ran out before the second asked, at a load of 48
        # (2026-10-31), and the second never had to wait.
        first = run_lock(root, "sh", "-c",
                         f"touch {started}; i=0; while [ ! -e {release} ] && [ $i -lt 1500 ]; do sleep 0.02; "
                         f"i=$((i+1)); done; touch {marker}")
        wait_for(started)  # the first holds the lock: a fixed 0.3 s missed it on a loaded machine
        held = run_lock(root, "--held")
        self.assertEqual(held.wait(), 0, "a gate holds it")
        held.stdout.close()
        second = run_lock(root, "sh", "-c", f"test -e {marker}")
        said = second.stdout.readline()
        release.touch()
        out, _ = second.communicate(timeout=30)
        out = said + out
        first.communicate(timeout=30)
        self.assertEqual(second.returncode, 0, "the second ran only after the first finished")
        self.assertIn("waiting for it to finish", out)
        self.assertEqual(run_lock(root, "--held").wait(), 1, "none holds it once both ended")

    def test_a_gates_own_sub_run_passes_through(self):
        root = repository(self)
        started = root / "first-started"
        first = run_lock(root, "sh", "-c", f"touch {started}; sleep 2")
        wait_for(started)
        inner = run_lock(root, "true", held=True)
        started = time.monotonic()
        self.assertEqual(inner.wait(timeout=30), 0)
        self.assertLess(time.monotonic() - started, 1.5, "a held run did not wait on its own lock")
        first.wait(timeout=30)

    def test_the_holder_says_what_it_is(self):
        root = repository(self)
        started = root / "first-started"
        release = root / "release"
        first = run_lock(root, "--as", "spot", "sh", "-c",
                         f"touch {started}; i=0; while [ ! -e {release} ] && [ $i -lt 1500 ]; do sleep 0.02; "
                         f"i=$((i+1)); done")
        wait_for(started)
        held = run_lock(root, "--held")
        said, _ = held.communicate(timeout=30)
        release.touch()
        first.wait(timeout=30)
        self.assertEqual(held.returncode, 0)
        self.assertRegex(said, r"^spot pid \d+ since \d\d:\d\d:\d\d UTC")
        self.assertEqual(gate_lock.holder_kind(said), "spot")
        self.assertIsNone(gate_lock.holder(root), "nothing holds it once the run ended")

    def test_the_gates_own_run_stops_the_background_probe_and_starts_it_again_a_spot_goes_beside_it(self):
        # The owner's 11-24 batch, item 4 (2026-11-12): the probe stopped for every session run in turn
        # and check-pr found few files probed; a spot check or a test run now goes beside it.
        root = repository(self)
        import background_probe  # noqa: PLC0415

        for kind, stops in (("check", True), ("revert-red", True), ("spot", False), ("test", False)):
            calls: list[str] = []
            with mock.patch.object(background_probe, "is_running", return_value=True), \
                    mock.patch.object(background_probe, "stop", side_effect=lambda _r: calls.append("stop")), \
                    mock.patch.object(background_probe, "launch", side_effect=lambda _r: calls.append("launch")), \
                    mock.patch.dict(os.environ, {gate_lock.GATE_LOCK_HELD: ""}), \
                    gate_lock.holding(root, kind) as env:
                self.assertEqual(gate_lock.holder_kind(gate_lock.holder(root)), kind)
                self.assertEqual(env[gate_lock.GATE_LOCK_HELD], "1")
                calls.append("ran")
            self.assertEqual(calls, ["stop", "ran", "launch"] if stops else ["ran"], kind)

    def test_with_no_probe_going_the_gates_own_run_starts_none(self):
        root = repository(self)
        import background_probe  # noqa: PLC0415

        with mock.patch.object(background_probe, "is_running", return_value=False), \
                mock.patch.object(background_probe, "launch") as launch, \
                mock.patch.dict(os.environ, {gate_lock.GATE_LOCK_HELD: ""}), \
                gate_lock.holding(root, "check"):
            pass
        launch.assert_not_called()

    def test_a_run_since_a_time_is_one_holding_the_lock_or_one_that_ended_after_it(self):
        root = repository(self)
        began = time.time()
        self.assertFalse(gate_lock.ran_since(began, root))
        with mock.patch.dict(os.environ, {gate_lock.GATE_LOCK_HELD: ""}), gate_lock.holding(root, "spot"):
            self.assertTrue(gate_lock.ran_since(began, root), "one holds it now")
        self.assertTrue(gate_lock.ran_since(began, root), "its hold ended after began")
        self.assertFalse(gate_lock.ran_since(time.time() + 5, root), "none since a later time")

    def test_the_stop_hook_waits_behind_short_runs_only(self):
        for kind in ("spot", "test", "probe"):
            self.assertNotIn(kind, gate_lock.LONG)
        for kind in ("check", "check-pr", "revert-red", "gate", ""):
            self.assertIn(kind, gate_lock.LONG)


def alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


def until(condition, seconds: float = 30) -> None:
    deadline = time.monotonic() + seconds
    while not condition():
        if time.monotonic() > deadline:
            raise AssertionError("the condition never held")
        time.sleep(0.05)


class MarkingNeverEmptiesTheRecord(unittest.TestCase):
    def test_a_reader_between_any_two_steps_of_a_rewrite_finds_a_holder(self):
        """2026-11-08: run_holding re-marks the lock once its command starts; a reader that came between
        the old truncate and the write found the file empty, and so no kind."""
        import io

        seen: list[str] = []

        class Watched(io.StringIO):
            def write(self, text: str) -> int:
                written = super().write(text)
                seen.append(self.getvalue())
                return written

            def truncate(self, size: int | None = None) -> int:
                cut = super().truncate(size)
                seen.append(self.getvalue())
                return cut

        lock = Watched()
        gate_lock.mark(lock, "test", lease=600, group=12345, started=1000.0)
        seen.clear()
        gate_lock.mark(lock, "spot")
        self.assertTrue(seen)
        for state in seen:
            self.assertEqual(state.split()[:1], ["spot"], f"a reader would see {state!r}")


class TheLockGoesWithTheRun(unittest.TestCase):
    """The lock's wargaming, 2026-11-04: a wrapper killed by the Bash tool's timeout let the lock go while
    the tests it ran went on outside it, loading the machine beside the next run."""

    def started_run(self, root: Path, *lock_args: str) -> tuple[subprocess.Popen[str], int]:
        """A run holding the lock whose command starts a grandchild and waits on it; and that grandchild."""
        started, grandchild = root / "started", root / "grandchild"
        run = run_lock(root, *lock_args, "sh", "-c", f"sleep 60 & echo $! > {grandchild}; touch {started}; wait")
        self.addCleanup(run.kill)
        wait_for(started)
        pid = int(grandchild.read_text())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, 9))
        return run, pid

    def test_ending_a_group_led_by_its_own_child_waits_for_no_grace(self):
        # The leader, this process's child, is a zombie until reaped, and a zombie keeps its group: unreaped,
        # every end waited out the whole grace and killed a group already gone (2026-11-20).
        child = subprocess.Popen(["sleep", "60"], start_new_session=True)
        self.addCleanup(child.kill)
        started = time.monotonic()
        gate_lock.end_group(child.pid, child=child)
        self.assertLess(time.monotonic() - started, gate_lock.GRACE_SECONDS / 2)
        self.assertEqual(child.returncode, -signal.SIGTERM, "ended by the asking, not killed after the grace")

    def test_a_wrapper_asked_to_end_ends_its_whole_run_and_lets_the_lock_go(self):
        root = repository(self)
        run, grandchild = self.started_run(root)
        asked = time.monotonic()
        run.terminate()
        run.wait(timeout=30)
        self.assertLess(time.monotonic() - asked, gate_lock.GRACE_SECONDS / 2, "its command ended when asked")
        until(lambda: not alive(grandchild))
        self.assertIsNone(gate_lock.holder(root))

    def test_a_wrapper_asked_to_end_as_its_command_starts_ends_the_command_too(self):
        # The command was running before the wrapper had it to end: on a loaded machine the asking came
        # in between, the wrapper exited, and the command ran on with the lock (2026-12-01, one run in
        # twelve under 72 busy loops). The asking here comes inside the start itself.
        handlers = {s: signal.getsignal(s) for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP)}
        self.addCleanup(lambda: [signal.signal(s, h) for s, h in handlers.items()])
        started: list[subprocess.Popen[bytes]] = []
        real = subprocess.Popen

        def asked_as_it_starts(*args, **kwargs):
            started.append(real(*args, **kwargs))
            self.addCleanup(started[0].kill)
            os.kill(os.getpid(), signal.SIGTERM)
            return started[0]

        with mock.patch.object(gate_lock.subprocess, "Popen", asked_as_it_starts), \
                self.assertRaises(SystemExit) as exited:
            gate_lock._start_own_group(["sleep", "60"], dict(os.environ))
        self.assertEqual(exited.exception.code, 128 + signal.SIGTERM)
        self.assertEqual(started[0].poll(), -signal.SIGTERM, "the command was ended as the wrapper was asked")

    def test_a_wrapper_killed_outright_leaves_the_lock_with_its_command(self):
        root = repository(self)
        run, grandchild = self.started_run(root)
        run.kill()
        run.wait(timeout=30)
        self.assertTrue(alive(grandchild))
        self.assertIsNotNone(gate_lock.holder(root), "the command still holds the lock")
        os.kill(grandchild, 9)
        until(lambda: gate_lock.holder(root) is None)

    def test_a_sub_run_outside_its_holders_group_ends_once_the_holder_lets_the_lock_go(self):
        # A check-pr stopped from outside left its revert-red running in a session of its own, without the
        # lock, and the make check beside it timed out ten Firefox tests (2026-11-24, item 9). Its step is
        # started as quiet_gate starts make: a session of its own, the lock's descriptor closed.
        root = repository(self)
        grandchild = root / "grandchild"
        sub_run = [sys.executable, str(SCRIPTS / "gate_lock.py"), "sh", "-c",
                   f"sleep 60 & echo $! > {grandchild}; wait"]
        step = (f"import subprocess, time; subprocess.Popen({sub_run!r}, start_new_session=True); "
                "time.sleep(60)")
        run = run_lock(root, sys.executable, "-c", step)
        self.addCleanup(run.kill)
        until(lambda: grandchild.exists() and grandchild.read_text().strip() != "")
        pid = int(grandchild.read_text())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, 9))
        time.sleep(gate_lock.RIDE_POLL_SECONDS + 0.5)
        self.assertTrue(alive(pid), "a sub-run whose holder runs runs on")
        run.terminate()
        run.wait(timeout=30)
        until(lambda: not alive(pid), seconds=gate_lock.RIDE_POLL_SECONDS + gate_lock.GRACE_SECONDS + 5)

    def test_a_run_past_its_lease_is_ended_and_says_so(self):
        root = repository(self)
        run, grandchild = self.started_run(root, "--lease", "1")
        out, _ = run.communicate(timeout=30)
        self.assertEqual(run.returncode, 124)
        self.assertIn("for its whole lease", out)
        until(lambda: not alive(grandchild))
        self.assertIsNone(gate_lock.holder(root))

    def test_a_waiting_run_ends_a_holder_past_its_lease_whose_wrapper_is_gone(self):
        root = repository(self)
        run, grandchild = self.started_run(root, "--as", "test", "--lease", "1")
        # Its command can start before the wrapper records its group; killed before that, the waiting run
        # could only name it (a race make check's load hit, 2026-11-04).
        until(lambda: "group" in (gate_lock.holder_record(root) or {}))
        run.kill()
        run.wait(timeout=30)
        second = run_lock(root, "true")
        out, _ = second.communicate(timeout=30)
        self.assertEqual(second.returncode, 0, out)
        self.assertIn("past its lease", out)
        self.assertFalse(alive(grandchild))


class TheQueue(unittest.TestCase):
    def test_a_finished_hold_records_its_kind_and_length(self):
        root = repository(self)
        self.assertEqual(run_lock(root, "--as", "spot", "true").wait(timeout=30), 0)
        self.assertEqual(list(gate_lock.hold_lengths(root)), ["spot"])

    def test_the_wait_is_the_holders_rest_and_each_waiting_runs_usual_length(self):
        root = repository(self)
        self.assertEqual(gate_lock.expected_wait(root), (0.0, ""))
        for _ in range(3):
            gate_lock.record_hold(root, "check", 300)
            gate_lock.record_hold(root, "spot", 40)
        with open(gate_lock.lock_path(root), "a+", encoding="utf-8") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            gate_lock.mark(lock, "check", 1800, started=time.time() - 100)
            wait, said = gate_lock.expected_wait(root)
            self.assertAlmostEqual(wait, 200, delta=5)
            self.assertIn("check has held it 2 min", said)
            with mock.patch.object(gate_lock.os, "getpid", return_value=os.getpid()), \
                    gate_lock._registered_waiting(root, "spot"):
                wait, said = gate_lock.expected_wait(root)
            self.assertAlmostEqual(wait, 240, delta=5)
            self.assertIn("1 more waits before it (spot)", said)

    def test_a_run_held_past_every_recorded_hold_is_expected_to_take_a_while_yet(self):
        self.assertEqual(gate_lock.remaining("check", 1000, {"check": [100, 200]}), gate_lock.OVERDUE_SECONDS)
        self.assertEqual(gate_lock.remaining("check", 150, {"check": [100, 200]}), 50)


class Wiring(unittest.TestCase):
    def test_the_gates_take_the_lock(self):
        """make check, make spot, revert-red's targets and check-pr's snapshot each hold it (F17; spot,
        the owner, 2026-11-04)."""
        makefile = (SCRIPTS.parent / "Makefile").read_text()
        for target, kind in (("check", "check"), ("spot", "spot")):
            recipe = makefile.split(f"\n{target}: ", 1)[1].split("\n\n", 1)[0]
            self.assertIn(f"$(GATE_LOCK) --as {kind} ", recipe)
        for line in makefile.splitlines():
            if "scripts/check_revert_red.py" in line and line.startswith("\t"):
                self.assertIn("$(GATE_LOCK)", line, line)
        self.assertIn("gate_lock.holding(", (SCRIPTS / "check_pr_snapshot.py").read_text())

    def test_a_build_holds_the_lock_while_the_web_client_is_in_the_tree(self):
        """A make check beside ./staging's build found the client copied into the tree the server's tests
        compile, and failed (2026-11-09): every copy into it is made, built and cleared under the lock."""
        makefile = (SCRIPTS.parent / "Makefile").read_text()
        embedding = makefile.split("\nEMBEDDING_BUILD = ", 1)[1].split("\n\n", 1)[0]
        self.assertTrue(embedding.startswith("$(GATE_LOCK) --as build sh -c '$(WEBCLIENT_CLEAR) && cp "), embedding)
        self.assertIn("go build $(1); status=$$?; $(WEBCLIENT_CLEAR); exit $$status'", embedding)
        copies = [line for line in makefile.splitlines() if "$(WEBCLIENT_DIST)/" in line and "cp " in line]
        self.assertEqual(len(copies), 1, copies)
        for target in ("build", "browser-tier"):
            recipe = makefile.split(f"\n{target}:", 1)[1].split("\n\n", 1)[0]
            self.assertIn("$(call EMBEDDING_BUILD,", recipe, target)
        self.assertIn(gate_lock.BUILD, gate_lock.LEASE_SECONDS)


class ARunStartedAnyWayHoldsIt(unittest.TestCase):
    """The owner, 2026-11-07: every direct way of running tests (go, npm, npx, an editor) takes the lock
    through one script: gate_lock.py --for-pid, which go_test_exec and web/e2e/test-lock.ts call."""

    def process(self, root: Path) -> tuple[subprocess.Popen[str], Path]:
        """A process standing for a run (the go command, vitest), and the file whose touch ends it."""
        release = root / "release"
        run = subprocess.Popen(["sh", "-c", f"i=0; while [ ! -e {release} ] && [ $i -lt 1500 ]; do sleep 0.02; "
                                f"i=$((i+1)); done"])
        self.addCleanup(run.kill)
        return run, release

    def test_a_hold_for_a_process_lasts_while_it_runs_and_a_second_asking_joins_it(self):
        root = repository(self)
        run, release = self.process(root)
        first = run_lock(root, "--for-pid", str(run.pid))
        said, _ = first.communicate(timeout=30)
        self.assertEqual(first.returncode, 0, said)
        keeper = int(said.strip())
        self.addCleanup(lambda: alive(keeper) and os.kill(keeper, 9))
        self.assertEqual(gate_lock.holder_kind(gate_lock.holder(root)), "test", "held as a test run")
        second = run_lock(root, "--for-pid", str(run.pid))
        joined, _ = second.communicate(timeout=10)
        self.assertEqual((second.returncode, joined.strip()), (0, ""), "the second joined the first's hold")
        other = run_lock(root, "true")
        self.assertIn("waiting for it to finish", other.stdout.readline(), "another run waits behind the hold")
        release.touch()
        run.wait(timeout=30)
        self.assertEqual(other.wait(timeout=30), 0)
        other.stdout.close()
        until(lambda: gate_lock.holder(root) is None)
        self.assertEqual(list(root.glob(".git/gate-for-*")), [], "the hold's marker went with it")

    def test_ending_the_keeper_lets_the_lock_go_while_the_process_runs_on(self):
        root = repository(self)
        run, _release = self.process(root)
        first = run_lock(root, "--for-pid", str(run.pid))
        said, _ = first.communicate(timeout=30)
        os.kill(int(said.strip()), signal.SIGTERM)
        until(lambda: gate_lock.holder(root) is None)
        self.assertIsNone(run.poll(), "the process itself runs on")

    def test_go_test_exec_holds_the_lock_for_a_test_binary_alone(self):
        root = repository(self)
        (root / "scripts").mkdir()
        shutil.copy(SCRIPTS / "gate_lock.py", root / "scripts" / "gate_lock.py")
        report = f"{sys.executable} {SCRIPTS / 'gate_lock.py'} --held || echo none"
        for name in ("pkg.test", "program"):
            binary = root / name
            binary.write_text(f"#!/bin/sh\n{report}\n")
            binary.chmod(0o755)
        env = {k: v for k, v in os.environ.items() if k not in (gate_lock.GATE_LOCK_HELD, gate_lock.GATE_LOCK_HOLDER)} | HERMETIC

        def through_exec(name: str) -> str:
            # sh stands for the go command: the wrapper's parent, whose life the hold lasts.
            return subprocess.run(["sh", "-c", f"{SCRIPTS / 'go_test_exec'} ./{name}; true"], cwd=root, env=env,
                                  capture_output=True, text=True, timeout=60, check=True).stdout

        self.assertRegex(through_exec("pkg.test"), r"^test pid \d+", "a test binary runs holding the lock")
        until(lambda: gate_lock.holder(root) is None)  # the hold ends with its go command
        self.assertEqual(through_exec("program").strip(), "none", "go run's programs take nothing")
        until(lambda: gate_lock.holder(root) is None)
        held = subprocess.run([SCRIPTS / "go_test_exec", "./pkg.test"], cwd=root, capture_output=True, text=True,
                              env=env | {gate_lock.GATE_LOCK_HELD: "1"}, timeout=30, check=True).stdout
        self.assertEqual(held.strip(), "none", "a run that holds the lock already passes straight on")

    def test_the_web_runners_take_the_lock_in_their_global_setup(self):
        web = SCRIPTS.parent / "web"
        for config in ("vitest.config.ts", "vitest.browser.config.ts"):
            self.assertIn('globalSetup: ["./e2e/test-lock.ts"]', (web / config).read_text(), config)
        self.assertIn('globalSetup: ["./test-lock.ts", ', (web / "e2e" / "playwright.config.ts").read_text())
        self.assertIn('"--for-pid"', (web / "e2e" / "test-lock.ts").read_text())

    def test_make_setup_points_go_test_at_the_lock(self):
        makefile = (SCRIPTS.parent / "mk" / "setup.mk").read_text()
        self.assertRegex(makefile, r"\nsetup: [^\n]*\bgo-test-lock\b")
        self.assertIn("go-test-lock: ## ", makefile)
        self.assertIn("\t@$(PYTHON) scripts/go_test_lock.py\n", makefile)


class GoTestLock(unittest.TestCase):
    """make go-test-lock run in an agent's worktree wrote that worktree's go_test_exec into the
    user-wide GOFLAGS after the main tree's; once the worktree went, every go test failed (2026-11-09)."""

    def test_a_worktree_names_the_main_trees_script(self):
        root = repository(self).resolve()
        env = os.environ | HERMETIC | {"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t", "GIT_COMMITTER_NAME": "t",
                                       "GIT_COMMITTER_EMAIL": "t@t"}
        subprocess.run(["git", "commit", "-q", "--allow-empty", "-m", "start"], cwd=root, check=True, env=env)
        worktree = root.parent / f"{root.name}-worktree"
        self.addCleanup(shutil.rmtree, worktree, ignore_errors=True)
        subprocess.run(["git", "worktree", "add", "-q", str(worktree)], cwd=root, check=True, env=env)
        self.assertEqual(go_test_lock.main_tree(worktree), root)
        self.assertEqual(go_test_lock.main_tree(root), root)

    def test_an_older_exec_is_replaced_not_added_to(self):
        tree = Path("/src/orpheum")
        ours = "-exec=/src/orpheum/scripts/go_test_exec"
        self.assertEqual(go_test_lock.flags_with_lock("", tree), ours)
        self.assertEqual(go_test_lock.flags_with_lock(
            f"-mod=mod -exec=/src/orpheum/.claude/worktrees/agent-a/scripts/go_test_exec {ours} -race", tree),
            f"-mod=mod -race {ours}")
        self.assertEqual(go_test_lock.flags_with_lock(ours, tree), ours)
        self.assertEqual(go_test_lock.flags_with_lock("-exec=/usr/bin/other", tree), f"-exec=/usr/bin/other {ours}")


if __name__ == "__main__":
    unittest.main()
