# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for quiet_gate.py: a failure keeps every line that is not known passing noise,
# ABOUTME: a pass prints one line, and the full output always reaches the log.
import io
import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import known_flakes  # noqa: E402
import quiet_gate as qg  # noqa: E402

PASSING_NOISE = """ok  \tgithub.com/x/orpheum/internal/core/api\t13.9s
?   \tgithub.com/x/orpheum/internal/core/turn\t[no test files]
warning: internal/core/api/api_test.go: 509 lines (over 400; consider splitting)
check_source: 701 source files, 0 problems
check_docs: 141 files, 5413 links, 0 problems
>> unused --tests=false linux/amd64
 Test Files  46 passed (46)
      Tests  155 passed (155)
Ran 115 tests in 26.157s
OK
"""


class Summary(unittest.TestCase):
    def test_a_failure_keeps_every_line_that_is_not_passing_noise(self):
        failure = "internal/x.go:3:1: The line is 125 characters long (lll)\n--- FAIL: TestSomething (0.1s)\n"
        shown = qg.summary(PASSING_NOISE + failure + "some line nobody listed\n", Path("/log"))
        self.assertIn("(lll)", shown)
        self.assertIn("--- FAIL: TestSomething", shown)
        self.assertIn("some line nobody listed", shown)  # an unknown line is never hidden
        self.assertNotIn("ok  \t", shown)
        self.assertNotIn("consider splitting", shown)
        self.assertNotIn("Test Files", shown)
        self.assertIn("/log", shown)

    def test_a_steps_clock_lines_are_noise_but_its_failure_is_shown(self):
        out = ("check-pr step fast: started at 10:50:45 UTC\ncheck-pr step fast: passed at 10:50:46 UTC, after 1 s\n"
               "check-pr step slow: failed at 11:15:28 UTC, after 1483 s\n")
        shown = qg.summary(out, Path("/log"))
        self.assertNotIn("started at", shown)
        self.assertNotIn("fast: passed", shown)
        self.assertIn("check-pr step slow: failed at 11:15:28 UTC", shown)

    def test_a_failure_holding_a_known_flakes_signature_names_its_entry(self):
        register = ("### F1 — one.test.tsx: a teardown\n\n**Seen as:** `Closing rpc while`\n\n"
                    "### F2 — two.test.tsx: not yet known\n\n**Seen as:** not yet known.\n\n"
                    "### F3 — three.test.tsx\n\n**Seen as:** `goes Down`\n")
        # The signature far past the lines shown, and coloured as vitest colours it.
        out = "\n".join(f"error {n}" for n in range(qg.MAX_LINES + 7)) + "\n\x1b[31mClosing rpc\x1b[39m while x\n"
        shown = qg.summary(out, Path("/log"), flakes=register)
        self.assertIn("A known flake, F1 (one.test.tsx: a teardown)", shown)
        self.assertNotIn("F2", shown)
        self.assertNotIn("F3", shown)
        self.assertNotIn("known flake", qg.summary("error 1\n", Path("/log"), flakes=register))

    def test_a_flakes_name_in_a_passing_tests_lines_does_not_name_it(self):
        register = "### F3 — rows.test.tsx\n\n**Seen as:** `goes Down from a row`\n"
        passing = ("stderr | apps/web/src/rows.test.tsx > rows > goes Down from a row's 7th poster\n"
                   "warning: goes Down from a row, printed by the test\n\n"
                   "     ✓ goes Down from a row's 7th poster 405ms\n"
                   "  ✓  4 [chromium] › e2e/rows.spec.ts:3:1 › goes Down from a row (20.9s)\n"
                   "--- PASS: TestGoes Down from a row (0.01s)\n"
                   "=== RUN   goes Down from a row\n")
        failing = "FAIL other.test.tsx > something else\nAssertionError: expected 0 to be 1\n"
        self.assertNotIn("known flake", qg.summary(passing + failing, Path("/log"), flakes=register))
        for failure in (" × rows > goes Down from a row's 7th poster 3021ms\n",
                        " FAIL  apps/web/src/rows.test.tsx > rows > goes Down from a row's 7th poster\n",
                        "  ✘  4 [chromium] › e2e/rows.spec.ts:3:1 › goes Down from a row (20.9s)\n"):
            shown = qg.summary(passing + failure, Path("/log"), flakes=register)
            self.assertIn("A known flake, F3 (rows.test.tsx)", shown, failure)

    def test_the_flake_register_names_a_signature_for_each_entry_that_knows_one(self):
        entries = known_flakes.register(known_flakes.REGISTER.read_text(encoding="utf-8"))
        self.assertTrue(entries, "docs/contributors/flakes.md has an entry the gate can recognise")
        for flake, _, seen in entries:
            self.assertRegex(flake, r"^F\d+$")
            self.assertTrue(seen.strip())

    def test_a_long_failure_is_capped_and_says_how_much_is_left(self):
        shown = qg.summary("\n".join(f"error {n}" for n in range(qg.MAX_LINES + 7)), Path("/log"))
        self.assertIn(f"error {qg.MAX_LINES - 1}", shown)
        self.assertNotIn(f"error {qg.MAX_LINES}\n", shown)
        self.assertIn("… 7 more lines", shown)


STEP_CLOCK_SH = Path(__file__).resolve().parent.parent / "step_clock.sh"
REPO = Path(__file__).resolve().parents[2]


class StepTimes(unittest.TestCase):
    """Gate-throughput G0 (the owner, 2026-11-13): each step's time, from step_clock.sh's lines."""

    def test_a_steps_time_runs_from_its_first_lines_start_to_its_last_lines_end_the_longest_first(self):
        clock = "a\t100.0\t101.0\t0\na\t101.0\t104.5\t0\nb\t100.5\t102.0\t1\nbroken line\n"
        self.assertEqual(qg.step_times(clock), [("a", 0.0, 4.5, False), ("b", 0.5, 1.5, True)])

    def test_a_targets_runs_apart_are_two_steps_and_a_line_without_a_level_is_level_zero(self):
        clock = "deps\t100.0\t100.1\t0\t1\nlint\t100.2\t150.0\t0\t2\ndeps\t300.0\t300.2\t0\t1\n"
        self.assertEqual([(target, round(began, 1), round(took, 1)) for target, began, took, _ in qg.step_times(clock)],
                         [("lint", 0.2, 49.8), ("deps", 200.0, 0.2), ("deps", 0.0, 0.1)])
        self.assertEqual(qg.step_spans("a\t1.0\t2.0\t0\n")[0][4], 0)

    def test_the_leaves_are_the_steps_that_ran_no_sub_make_however_long_the_one_beside_them(self):
        clock = ("gate\t0.0\t100.0\t0\t1\nparallel\t1.0\t90.0\t0\t2\n"
                 "lint\t2.0\t80.0\t0\t3\nformat\t3.0\t40.0\t0\t3\nbrowser\t91.0\t99.0\t0\t2\n")
        self.assertEqual([target for target, _ in qg.leaf_steps(qg.step_spans(clock))], ["lint", "format", "browser"])

    def test_a_step_is_a_leaf_unless_a_line_names_it_the_parent_of_its_sub_make(self):
        clock = ("parallel\t0.0\t60.0\t0\t1\t\ngo-test\t1.0\t40.0\t0\t2\tparallel\n"
                 "check-generated\t1.0\t30.0\t0\t2\tparallel\ngenerate\t2.0\t29.0\t0\t3\tcheck-generated\n")
        self.assertEqual(qg.parents(clock), {"parallel", "check-generated"})
        self.assertEqual([target for target, _ in qg.leaf_steps(qg.step_spans(clock), qg.parents(clock))],
                         ["go-test", "generate"], "go-test ran no sub-make, though generate ran deeper within it")

    def test_a_pass_says_its_time_and_over_its_budget_the_longest_steps(self):
        leaves = [("web-lint", 202.3), ("web-test", 133.0), ("go-test", 49.7), ("go-vet", 46.0)]
        self.assertEqual(qg.pass_line("make check", 60.4, leaves), "make check: passed in 60 s")
        self.assertEqual(qg.pass_line("make check", 346.2, leaves),
                         "make check: passed in 346 s, over its 90 s budget: the longest steps web-lint 202 s, "
                         "web-test 133 s, go-test 50 s")

    def test_the_report_names_each_step_and_its_failure(self):
        report = qg.steps_report("make gate", "lint\t10.0\t12.0\t2\n")
        self.assertIn("lint  (failed)", report)
        self.assertIn("     2.0  +   0.0  lint", report)

    def test_the_projects_makefile_runs_its_recipes_through_the_clock_only_when_asked(self):
        def shell(env: dict[str, str]) -> str:
            done = subprocess.run(["make", "-pn", "help"], cwd=REPO, capture_output=True, text=True, check=False,
                                  env={k: v for k, v in env.items() if not k.startswith("MAKE")})
            return next(line for line in done.stdout.splitlines() if line.startswith("SHELL :="))
        self.assertTrue(shell({**os.environ, "STEP_CLOCK": "/dev/null"}).endswith("scripts/step_clock.sh"))
        self.assertEqual(shell({k: v for k, v in os.environ.items() if k != "STEP_CLOCK"}), "SHELL := bash")


def running(pid: int) -> bool:
    """Whether process pid runs: there, and not a zombie waiting to be reaped."""
    try:
        return Path(f"/proc/{pid}/stat").read_text().rpartition(")")[2].split()[:1] != ["Z"]
    except OSError:
        return False


class Running(unittest.TestCase):
    def run_gate(self, makefile: str, verbose: bool = False, root: Path | None = None,
                 fail_fast: bool = False, audit_due: bool = False) -> tuple[int, str, Path]:
        # A make the tests run under (CI's `make check`) passes its jobserver down in MAKEFLAGS; this
        # gate's own make, a top-level one, would warn that the jobserver is unavailable after the
        # gate's last line, which is the line a pass prints.
        parents_make = {"MAKEFLAGS", "MFLAGS", "MAKELEVEL", "MAKE_TERMOUT", "MAKE_TERMERR"}
        env = {k: v for k, v in os.environ.items()
               if not k.startswith("GIT_") and k != "VERBOSE" and k not in parents_make}
        if root is None:
            root = Path(tempfile.mkdtemp(prefix="quiet-gate-"))
            subprocess.run(["git", "init", "-q"], cwd=root, check=True, env=env)
        (root / "Makefile").write_text(makefile)
        if verbose:
            env["VERBOSE"] = "1"
        cwd = os.getcwd()
        out = io.StringIO()
        try:
            os.chdir(root)
            # A fresh repository's first run of the day says its audit is due, and the technical sweep
            # owed (D918); only those tests that ask hear them.
            with mock.patch.dict(os.environ, env, clear=True), redirect_stdout(out), \
                    mock.patch.object(qg.gate_audit, "remind", qg.gate_audit.remind if audit_due else lambda target: ""), \
                    mock.patch.object(qg.gate_audit, "remind_sweep", qg.gate_audit.remind_sweep if audit_due else lambda: ""):
                code = qg.main([*(["--fail-fast"] if fail_fast else []), "make gate", "gate"])
        finally:
            os.chdir(cwd)
        return code, out.getvalue(), root / ".git" / "gate-logs" / "gate.log"

    def test_a_pass_prints_one_line_and_keeps_the_rest_in_the_log(self):
        code, printed, log = self.run_gate("gate:\n\t@echo 'ok  \tpkg\t1s'\n\t@echo 'make gate: all gates passed'\n")
        self.assertEqual(code, 0)
        self.assertEqual(printed.strip(), "make gate: all gates passed")
        self.assertIn("ok  \tpkg", log.read_text())

    def test_a_pass_shows_the_vulnerability_report_too(self):
        # The owner, 2026-10-30: a prompt to upgrade, which a passing check-pr must not hide.
        code, printed, _ = self.run_gate("gate:\n\t@echo 'check-vulns: Go: 1 known vulnerability'\n"
                                         "\t@echo 'ok  \tpkg\t1s'\n\t@echo 'make gate: all gates passed'\n")
        self.assertEqual(code, 0)
        self.assertEqual(printed.strip().splitlines(),
                         ["check-vulns: Go: 1 known vulnerability", "make gate: all gates passed"])

    def test_a_pass_shows_a_known_flakes_retried_pass_too(self):
        # D907: a run that went on past a flake's retried pass says so, pass or fail.
        code, printed, _ = self.run_gate("gate:\n\t@echo 'flake-retry: F48 — passed on its retry'\n"
                                         "\t@echo 'make gate: all gates passed'\n")
        self.assertEqual(code, 0)
        self.assertEqual(printed.strip().splitlines(),
                         ["flake-retry: F48 — passed on its retry", "make gate: all gates passed"])

    def test_a_failure_prints_its_errors_fails_and_names_the_log(self):
        code, printed, log = self.run_gate("gate:\n\t@echo 'ok  \tpkg\t1s'\n\t@echo 'broken thing'\n\t@false\n")
        self.assertNotEqual(code, 0)
        self.assertIn("broken thing", printed)
        self.assertNotIn("ok  \tpkg", printed)
        self.assertIn(str(log), printed)
        self.assertIn("make gate: FAILED", printed)

    def test_a_failures_log_outlives_the_passing_run_after_it(self):
        """A hang's diagnostic was overwritten by the passing re-run's log (audit-2026-09-30 §5)."""
        code, printed, log = self.run_gate("gate:\n\t@echo 'the hang, diagnosed'\n\t@false\n")
        failed = log.with_name("gate.failed.log")
        self.assertNotEqual(code, 0)
        self.assertIn(f"it is kept in {failed} until the next failure", printed)
        code, _, _ = self.run_gate("gate:\n\t@echo 'make gate: all gates passed'\n", root=log.parents[2])
        self.assertEqual(code, 0)
        self.assertNotIn("the hang", log.read_text())
        self.assertIn("the hang, diagnosed", failed.read_text())

    def test_fail_fast_stops_the_steps_still_running_at_the_first_failure(self):
        """A lint error waited for the Go linter and the test suites to finish (the owner, 2026-10-06)."""
        makefile = ("gate:\n\t@$(MAKE) --no-print-directory -j2 fast slow\n"
                    "fast:\n\t@sleep 0.5\n\t@echo 'lint: broken'\n\t@false\n"
                    "slow:\n\t@sleep 30\n\t@echo 'slow step finished'\n")
        started = time.monotonic()
        code, printed, log = self.run_gate(makefile, fail_fast=True)
        self.assertLess(time.monotonic() - started, 20, "the slow step was waited for")
        self.assertEqual(code, 2, "a stopped run fails as make does, not with the signal's status")
        self.assertIn("lint: broken", printed)
        self.assertIn(qg.STOPPED_NOTE, printed)
        self.assertNotIn("slow step finished", log.read_text())
        self.assertIn("make gate: FAILED", printed)
        # Its steps ended on the asking: no killer is left to keep the gate's process alive for the grace,
        # which held every failed make check 10 s after it had said so (2026-11-20).
        self.assertEqual([t for t in threading.enumerate() if isinstance(t, threading.Timer) and t.is_alive()], [])

    def test_fail_fast_lets_the_static_steps_running_finish_so_one_run_names_each_static_fault(self):
        """Fifteen runs in an hour each found one static fault, the next only on the next run (the gate
        audit of make check, 2026-12-21)."""
        makefile = (f"SHELL := {STEP_CLOCK_SH}\n.SHELLFLAGS = $@ -eu -o pipefail -c\n"
                    "gate:\n\t@$(MAKE) --no-print-directory -j3 fast check-docs slow\n"
                    # fast fails only once check-docs is running, its start noted by step_clock.sh before
                    # its recipe: at a load of 24 it failed first, and check-docs was stopped as not yet
                    # started (2026-12-21).
                    "fast:\n\t@until [ -e docs-running ]; do sleep 0.05; done; echo 'lint: broken'; false\n"
                    "check-docs:\n\t@touch docs-running; sleep 1.5; echo 'docs: a broken link'; false\n"
                    "slow:\n\t@sleep 30; echo 'slow step finished'\n")
        started = time.monotonic()
        code, printed, log = self.run_gate(makefile, fail_fast=True)
        self.assertLess(time.monotonic() - started, 20, "the slow step, not a static one, was waited for")
        self.assertEqual(code, 2)
        self.assertIn("lint: broken", printed)
        self.assertIn("docs: a broken link", printed, "the static step running at the failure finished")
        self.assertIn(qg.STOPPED_NOTE, printed)
        self.assertNotIn("slow step finished", log.read_text())

    def test_a_stopped_step_that_ends_a_moment_after_make_leaves_no_killer_either(self):
        # make waits for its own steps, not for what a step started, which can end a moment after it; the
        # killer kept for that held the failed gate's process for the whole grace (the owner, 2026-12-12).
        makefile = ("gate:\n\t@$(MAKE) --no-print-directory -j2 fast slow\n"
                    "fast:\n\t@sleep 0.5\n\t@echo 'lint: broken'\n\t@false\n"
                    "slow:\n\t@(trap 'sleep 0.1; exit 0' TERM; sleep 30 & wait) >/dev/null 2>&1 & sleep 30\n")
        started = time.monotonic()
        code, printed, _ = self.run_gate(makefile, fail_fast=True)
        self.assertEqual(code, 2)
        self.assertIn(qg.STOPPED_NOTE, printed)
        self.assertLess(time.monotonic() - started, qg.STOP_GRACE_SECONDS - 2)
        self.assertEqual([t for t in threading.enumerate() if isinstance(t, threading.Timer) and t.is_alive()], [])

    def test_a_gate_stopped_from_outside_stops_its_steps_too(self):
        # Shown as it runs too (VERBOSE=1, CI's way), where a gate stopped by its process id alone had
        # left its make running (the owner, 2026-11-27).
        for verbose in ("", "1"):
            with self.subTest(verbose=verbose):
                self.stopped_from_outside(verbose)

    def stopped_from_outside(self, verbose: str):
        # Its make runs in a session of its own: a check-pr stopped from outside left its steps running,
        # revert-red among them, without the lock (the owner, 2026-11-24, item 9).
        root = Path(tempfile.mkdtemp(prefix="quiet-gate-"))
        # Not the parent's VERBOSE either: CI runs `make check VERBOSE=1`, and the test names its own.
        env = {k: v for k, v in os.environ.items()
               if not k.startswith(("GIT_", "MAKE", "MFLAGS")) and k != "VERBOSE"}
        env["VERBOSE"] = verbose
        subprocess.run(["git", "init", "-q"], cwd=root, check=True, env=env)
        (root / "Makefile").write_text("gate:\n\t@sleep 60 & echo $$! > step; wait\n")
        gate = subprocess.Popen([sys.executable, str(Path(qg.__file__)), "make gate", "gate"], cwd=root, env=env,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(gate.kill)
        step_file = root / "step"
        deadline = time.monotonic() + 30
        while not step_file.exists() or not step_file.read_text().strip():
            self.assertLess(time.monotonic(), deadline, "the step never started")
            time.sleep(0.05)
        step = int(step_file.read_text())
        self.addCleanup(lambda: subprocess.run(["kill", "-9", str(step)], capture_output=True, check=False))
        gate.terminate()
        self.assertEqual(gate.wait(timeout=30), 128 + 15)
        deadline = time.monotonic() + 15
        while running(step):
            self.assertLess(time.monotonic(), deadline, "the step ran on after its gate was stopped")
            time.sleep(0.05)

    def test_a_gate_stopped_while_its_make_starts_stops_that_make(self):
        # The make was started before the gate listened: stopped in between, the gate ended by the
        # signal itself (-15 for 143) and its make ran on (under load, 2026-11-29).
        started: list[subprocess.Popen] = []

        def start() -> subprocess.Popen:
            started.append(subprocess.Popen(["sleep", "60"], start_new_session=True))
            self.addCleanup(started[0].kill)
            os.kill(os.getpid(), signal.SIGTERM)
            return started[0]

        with self.assertRaises(SystemExit) as stopped:
            with qg.stopping_with_the_gate(start):
                self.fail("the gate ran on after it was stopped")
        self.assertEqual(stopped.exception.code, 128 + 15)
        self.assertEqual(started[0].wait(timeout=15), -15)

    def test_without_fail_fast_every_running_step_finishes(self):
        makefile = ("gate:\n\t@$(MAKE) --no-print-directory -j2 fast slow\n"
                    "fast:\n\t@sleep 0.5\n\t@echo 'lint: broken'\n\t@false\n"
                    "slow:\n\t@sleep 1\n\t@echo 'slow step finished'\n")
        code, printed, log = self.run_gate(makefile)
        self.assertNotEqual(code, 0)
        self.assertIn("slow step finished", log.read_text())
        self.assertNotIn(qg.STOPPED_NOTE, printed)

    def test_a_run_says_how_long_each_step_took_its_parse_time_shell_unclocked(self):
        makefile = (f"SHELL := {STEP_CLOCK_SH}\n.SHELLFLAGS = $@ -eu -o pipefail -c\nPARSED := $(shell echo parsed)\n"
                    "gate:\n\t@$(MAKE) --no-print-directory -j2 fast slow\n\t@echo 'make gate: $(PARSED)'\n"
                    "fast:\n\t@true\nslow:\n\t@sleep 0.4\n\t@set -o | grep -q 'pipefail.*on'\n")
        code, printed, log = self.run_gate(makefile)
        self.assertEqual((code, printed.strip()), (0, "make gate: parsed"))
        steps = log.with_name("gate.steps").read_text().splitlines()
        self.assertEqual([line.split()[-1] for line in steps[1:]], ["gate", "slow", "fast"])
        self.assertGreaterEqual(float(steps[2].split()[0]), 0.4)

    def test_each_run_is_recorded_with_its_time_and_longest_steps(self):
        makefile = (f"SHELL := {STEP_CLOCK_SH}\n.SHELLFLAGS = $@ -eu -o pipefail -c\n"
                    "gate:\n\t@$(MAKE) --no-print-directory slow\nslow:\n\t@sleep 0.3\n")
        code, printed, log = self.run_gate(makefile)
        self.assertEqual(code, 0)
        self.assertRegex(printed.strip(), r"^make gate: passed in \d+ s$")
        recorded = [json.loads(line) for line in log.with_name("runs.jsonl").read_text().splitlines()]
        self.assertEqual([(r["target"], r["exit"], [step for step, _ in r["steps"]]) for r in recorded],
                         [("gate", 0, ["slow"])])
        self.assertRegex(recorded[0]["tree"], r"^[0-9a-f]{40}$", "the tree it ran on, for the gate audit")

    def test_each_run_is_recorded_with_every_step_a_failed_one_and_one_that_ran_others_too(self):
        """D717 §3: a run's longest step, which ran others, was in no record."""
        makefile = (f"SHELL := {STEP_CLOCK_SH}\n.SHELLFLAGS = $@ -eu -o pipefail -c\n"
                    "gate:\n\t@$(MAKE) --no-print-directory -k outer fine\n"
                    "outer:\n\t@$(MAKE) --no-print-directory inner\ninner:\n\t@sleep 0.2\n\t@false\n"
                    "fine:\n\t@true\n")
        code, _, log = self.run_gate(makefile)
        self.assertNotEqual(code, 0)
        recorded = json.loads(log.with_name("runs.jsonl").read_text().splitlines()[0])
        steps = {target: (seconds, failed) for target, _, seconds, failed in recorded["everyStep"]}
        self.assertEqual({target: failed for target, (_, failed) in steps.items()},
                         {"gate": True, "outer": True, "inner": True, "fine": False})
        self.assertGreaterEqual(steps["outer"][0], 0.2, "the step that ran inner has its own length")
        self.assertEqual([step[0] for step in recorded["everyStep"]][0], "gate", "in the order they started")

    def test_a_failed_runs_record_names_the_step_and_the_test_that_failed(self):
        """A record of times alone could not say what fails most (the test audit of 2026-12-12, A3)."""
        makefile = (f"SHELL := {STEP_CLOCK_SH}\n.SHELLFLAGS = $@ -eu -o pipefail -c\n"
                    "gate:\n\t@$(MAKE) --no-print-directory -k tests lint fine\n"
                    "tests:\n\t@echo '--- FAIL: TestPlays (0.01s)'\n\t@false\n"
                    "lint:\n\t@sleep 0.2\n\t@false\nfine:\n\t@true\n")
        code, _, log = self.run_gate(makefile)
        self.assertNotEqual(code, 0)
        recorded = [json.loads(line) for line in log.with_name("runs.jsonl").read_text().splitlines()]
        self.assertEqual([(r["failedSteps"], r["failedTests"]) for r in recorded],
                         [(["tests", "lint"], ["TestPlays"])], "the step that ran them is not named: its steps are")

    def test_fail_fast_records_the_step_that_failed_and_not_the_ones_it_stopped(self):
        makefile = (f"SHELL := {STEP_CLOCK_SH}\n.SHELLFLAGS = $@ -eu -o pipefail -c\n"
                    "gate:\n\t@$(MAKE) --no-print-directory -j2 fast slow\n"
                    "fast:\n\t@sleep 0.3\n\t@false\nslow:\n\t@sleep 30\n")
        _, _, log = self.run_gate(makefile, fail_fast=True)
        recorded = [json.loads(line) for line in log.with_name("runs.jsonl").read_text().splitlines()]
        self.assertEqual([r["failedSteps"] for r in recorded], [["fast"]])
        # A clocked step's shell can outlive its make by a moment, and the gate then keeps its killer
        # for the grace: it is ended here, so the next test finds no timer of this one's.
        for thread in threading.enumerate():
            if isinstance(thread, threading.Timer):
                thread.cancel()
                thread.join()

    def test_a_passing_runs_record_names_nothing_failed(self):
        code, _, log = self.run_gate("gate:\n\t@true\n")
        self.assertEqual(code, 0)
        recorded = json.loads(log.with_name("runs.jsonl").read_text().splitlines()[0])
        self.assertNotIn("failedSteps", recorded)
        self.assertNotIn("failedTests", recorded)

    def test_a_runs_record_says_the_cpu_its_own_steps_used(self):
        # The step works until its own CPU clock says 0.2 s, as gate_runs' own test of it does: a sum
        # finishes at once on a fast machine. One line, for make: it asks the clock until it says 0.2.
        burns = "import time; any(iter(lambda: time.process_time() >= 0.2, True))"
        makefile = f"gate:\n\t@'{sys.executable}' -c '{burns}'\n"
        code, _, log = self.run_gate(makefile)
        self.assertEqual(code, 0)
        recorded = [json.loads(line) for line in log.with_name("runs.jsonl").read_text().splitlines()]
        self.assertEqual(len(recorded), 1)
        self.assertGreaterEqual(recorded[0]["cpu"]["gate"], 0.2)

    def test_a_types_first_run_of_a_day_says_its_audit_is_due_and_names_itself_to_its_steps(self):
        with mock.patch.object(qg.gate_audit, "in_linked_worktree", lambda: False):
            code, printed, log = self.run_gate(f"gate:\n\t@echo \"run=$${{{qg.gate_audit.RUN}}}\"\n", audit_due=True)
            self.assertEqual(code, 0)
            self.assertIn("Gate audit due: make gate", printed)
            self.assertRegex(log.read_text(), r"run=gate \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ")
            _code, printed, _log = self.run_gate("gate:\n\t@true\n", root=log.parent.parent.parent, audit_due=True)
            self.assertNotIn("Gate audit due", printed, "once a day")

    def test_verbose_prints_everything(self):
        code, _, log = self.run_gate("gate:\n\t@echo 'ok  \tpkg\t1s'\n", verbose=True)
        self.assertEqual(code, 0)
        self.assertFalse(log.exists())  # verbose streams to the terminal, as before


if __name__ == "__main__":
    unittest.main()
