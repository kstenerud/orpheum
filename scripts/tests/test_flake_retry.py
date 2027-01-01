# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the known-flake retry (D907): only a run failed by listed flakes alone is retried,
# ABOUTME: each test once and alone, its pass shown in its own record, its occurrence kept.
import datetime
import io
import json
import os
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import flake_retry  # noqa: E402
from flake_retry import Failed  # noqa: E402

REGISTER = """# Flaky tests

## Entries

### F48 — `play-castee-ends.test.tsx`: a `settleUntil` timed out under load

**Seen as:** `settleUntil: this never held within about 12 s`, in a castee test.

**Occurrences:**
- 2026-12-31 20:19 UTC, `make check`, beside a cross-release run.

**Next step:** find what the wait waits on.

### F39 — `cmd/orpheum/restore_web_test.go`, `TestServe_Restores`

**Seen as:** `restore: the server did not halt`

**Next step:** read its log.

### F7 — a flake with neither list nor step

**Seen as:** `seventh sign`
"""


def failed(failure: str, name: str = "a test > waits", file: str = "src/a.test.tsx") -> Failed:
    return Failed("vitest", file, name, "default", 3, failure)


class Matching(unittest.TestCase):
    def test_a_failure_showing_a_listed_flake_is_known_by_its_entry(self) -> None:
        known = flake_retry.flakes_in([failed("Error: settleUntil: this never held within about 12 s: ()")], REGISTER)
        assert known is not None
        self.assertEqual([each.flake for each in known], ["F48"])

    def test_one_unlisted_failure_among_known_ones_means_none_is_retried(self) -> None:
        self.assertIsNone(flake_retry.flakes_in(
            [failed("settleUntil: this never held within about 12 s"), failed("expected 2 to be 3")], REGISTER))

    def test_a_flakes_string_in_another_tests_failure_does_not_make_this_one_known(self) -> None:
        self.assertIsNone(flake_retry.flakes_in([failed("expected 2 to be 3")], REGISTER))


class Patterns(unittest.TestCase):
    def test_a_name_is_matched_literally_whatever_it_holds(self) -> None:
        import re
        name = "the bar (D722 §6) > holds [its] buttons? 1.5x $5 a|b c/d"
        pattern = f"^{flake_retry.literal_pattern(name)}$"
        self.assertRegex(name, pattern)
        self.assertIsNone(re.search(pattern, name.replace("1.5x", "1x5x")))


class Occurrences(unittest.TestCase):
    def test_an_occurrence_goes_at_the_end_of_its_entrys_list(self) -> None:
        text = flake_retry.add_occurrence(REGISTER, "F48", "- NEW")
        self.assertIn("beside a cross-release run.\n- NEW\n\n**Next step:** find", text)

    def test_an_entry_without_a_list_gets_one_before_its_next_step(self) -> None:
        text = flake_retry.add_occurrence(REGISTER, "F39", "- NEW")
        self.assertIn("did not halt`\n\n**Occurrences:**\n- NEW\n\n**Next step:** read its log.", text)

    def test_an_entry_with_neither_gets_one_at_its_end(self) -> None:
        text = flake_retry.add_occurrence(REGISTER, "F7", "- NEW")
        self.assertTrue(text.endswith("`seventh sign`\n\n**Occurrences:**\n- NEW\n"), text[-80:])

    def test_an_unknown_flake_leaves_the_register_as_it_was(self) -> None:
        self.assertEqual(flake_retry.add_occurrence(REGISTER, "F99", "- NEW"), REGISTER)

    def test_the_occurrence_says_when_where_and_the_line_that_showed_it(self) -> None:
        import datetime
        known = flake_retry.flakes_in([failed("Error\nsettleUntil: this never held within about 12 s: `x`\nat y")],
                                      REGISTER)
        assert known is not None
        bullet = flake_retry.occurrence(known[0], "web-test", "here, load 3.0",
                                        datetime.datetime(2027, 1, 1, 3, 4, tzinfo=datetime.timezone.utc))
        self.assertEqual(bullet, "- 2027-01-01 03:04 UTC, `web-test`, here, load 3.0: failed and passed on its one "
                                 "retry (D907), as `settleUntil: this never held within about 12 s: 'x'`.")


class InCI(unittest.TestCase):
    def test_in_ci_the_occurrence_is_kept_for_the_artifact_and_the_register_left_alone(self) -> None:
        known = flake_retry.flakes_in([failed("settleUntil: this never held within about 12 s")], REGISTER)
        assert known is not None
        with tempfile.TemporaryDirectory() as directory:
            register = Path(directory) / "flakes.md"
            register.write_text(REGISTER)
            with mock.patch.dict(os.environ, {flake_retry.CI_RUN: "https://ci/runs/11"}), \
                    mock.patch.object(flake_retry, "common_dir", return_value=Path(directory) / ".git"):
                flake_retry.record(known[0], "web-test", register)
            self.assertEqual(register.read_text(), REGISTER)
            text = (Path(directory) / ".dev" / "flake-retries" / "F48-web-test.txt").read_text()
        self.assertIn("`web-test`, CI run https://ci/runs/11: failed and passed", text)
        self.assertIn("src/a.test.tsx › a test > waits", text)
        self.assertIn("settleUntil: this never held", text)


class Budget(unittest.TestCase):
    def test_a_gate_run_retries_at_most_its_budget_across_its_steps(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            where = Path(directory)
            self.assertTrue(flake_retry.take_retries(1, where, "run-1"))
            self.assertFalse(flake_retry.take_retries(flake_retry.MAX_PER_RUN, where, "run-1"))
            self.assertTrue(flake_retry.take_retries(flake_retry.MAX_PER_RUN - 1, where, "run-1"))
            self.assertFalse(flake_retry.take_retries(1, where, "run-1"))
            self.assertTrue(flake_retry.take_retries(1, where, "run-2"), "another run's budget is its own")


class Retried(unittest.TestCase):
    def setUp(self) -> None:
        self.kept: list[str] = []
        self.reruns: list[str] = []

    def retried(self, tests: list[Failed], clean: bool = True, passes: bool = True,
                budget: bool = True) -> tuple[bool, str]:
        def rerun(test: Failed) -> bool:
            self.reruns.append(test.name)
            return passes

        shown = io.StringIO()
        with redirect_stdout(shown):
            let = flake_retry.retried("web-test", tests, clean, rerun, REGISTER, lambda _count: budget,
                                      lambda known, _step: self.kept.append(known.flake))
        return let, shown.getvalue()

    def test_a_known_flake_passing_on_its_retry_lets_the_run_through_and_is_kept(self) -> None:
        let, shown = self.retried([failed("settleUntil: this never held within about 12 s")])
        self.assertTrue(let)
        self.assertEqual(self.reruns, ["a test > waits"])
        self.assertEqual(self.kept, ["F48"])
        self.assertIn("flake-retry: F48 — ", shown)
        self.assertIn("    settleUntil: this never held", shown)

    def test_a_known_flake_failing_again_fails_the_run_and_keeps_nothing(self) -> None:
        let, shown = self.retried([failed("settleUntil: this never held within about 12 s")], passes=False)
        self.assertFalse(let)
        self.assertEqual(self.kept, [])
        self.assertIn("failed again on its retry", shown)

    def test_an_unknown_failure_is_never_retried(self) -> None:
        let, shown = self.retried([failed("expected 2 to be 3")])
        self.assertEqual((let, self.reruns, shown), (False, [], ""))

    def test_a_failure_outside_a_test_is_never_retried(self) -> None:
        let, _ = self.retried([failed("settleUntil: this never held within about 12 s")], clean=False)
        self.assertEqual((let, self.reruns), (False, []))

    def test_a_run_whose_retries_are_spent_is_not_retried(self) -> None:
        let, shown = self.retried([failed("settleUntil: this never held within about 12 s")], budget=False)
        self.assertEqual((let, self.reruns), (False, []))
        self.assertIn("spent its", shown)

    def test_a_revert_red_probe_retries_nothing(self) -> None:
        with mock.patch.dict(os.environ, {flake_retry.DISABLED: "1"}):
            let, _ = self.retried([failed("settleUntil: this never held within about 12 s")])
        self.assertEqual((let, self.reruns), (False, []))


def run_record(status: str, tests: list[dict], **more: object) -> dict:
    return {"suite": "vitest", "pass": "run", "status": status, "tests": tests, **more}


def timing(name: str, status: str, failure: list[str] | None = None) -> dict:
    return {"test": name, "project": "default", "file": "src/a.test.tsx", "line": 3, "status": status,
            **({"failure": failure} if failure else {})}


class Records(unittest.TestCase):
    def test_a_records_failed_tests_carry_their_own_failure(self) -> None:
        tests, clean = flake_retry.failed_in(
            [run_record("failed", [timing("a", "passed"), timing("b", "failed", ["one", "two"])])], "vitest")
        self.assertTrue(clean)
        self.assertEqual([(each.name, each.failure) for each in tests], [("b", "one\ntwo")])

    def test_an_error_no_test_holds_makes_the_run_unclean(self) -> None:
        _, clean = flake_retry.failed_in([run_record("failed", [timing("b", "failed", ["x"])], errors=1)], "vitest")
        self.assertFalse(clean)

    def test_a_failed_run_with_no_failed_test_is_unclean(self) -> None:
        _, clean = flake_retry.failed_in([run_record("failed", [timing("a", "passed")])], "vitest")
        self.assertFalse(clean)

    def test_a_retry_that_ran_nothing_is_no_pass(self) -> None:
        test = failed("x", name="b")
        self.assertFalse(flake_retry.passed_in([run_record("passed", [])], test), "a filter matching nothing")
        self.assertFalse(flake_retry.passed_in([run_record("passed", [timing("c", "passed")])], test))
        self.assertTrue(flake_retry.passed_in([run_record("passed", [timing("b", "passed")])], test))

    def test_only_the_records_written_since_a_run_began_are_its(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "vitest").mkdir()
            old = root / "vitest" / "old.json"
            old.write_text(json.dumps(run_record("failed", [])))
            os.utime(old, (time.time() - 100, time.time() - 100))
            (root / "vitest" / "new.json").write_text(json.dumps(run_record("passed", [])))
            found = flake_retry.records_since(time.time() - 10, "vitest", root=root)
        self.assertEqual([each["status"] for each in found], ["passed"])

    def test_a_run_that_began_before_is_not_the_retrys_though_its_record_was_written_just_now(self) -> None:
        # CI, 2027-01-01: the whole run's record, written as it ended, a moment before its flake's
        # retry began, was read as the retry's, so F41's retry that passed was taken as failed again.
        def stamp(seconds_ago: float) -> str:
            at = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(seconds=seconds_ago)
            return at.isoformat().replace("+00:00", "Z")

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "vitest").mkdir()
            whole = run_record("failed", [timing("b", "failed")], startedAt=stamp(300))
            (root / "vitest" / "whole.json").write_text(json.dumps(whole))
            retry = run_record("passed", [timing("b", "passed")], startedAt=stamp(0.2))
            (root / "vitest" / "retry.json").write_text(json.dumps(retry))
            found = flake_retry.records_since(time.time() - 1, "vitest", root=root)
        self.assertEqual([each["status"] for each in found], ["passed"])
        self.assertTrue(flake_retry.passed_in(found, failed("x", name="b")))


class Playwright(unittest.TestCase):
    def test_a_narrowed_runs_arguments_give_way_to_the_one_test(self) -> None:
        self.assertEqual(flake_retry.without_tail(["npx", "playwright", "--grep", "stay in step"],
                                                  ["--grep", "stay in step"]), ["npx", "playwright"])

    def test_the_command_is_what_follows_the_dashes_and_the_options_before_them_are_the_wrappers(self) -> None:
        for narrowed, tail in (("", []), ("--grep 'stay in step'", ["--grep", "stay in step"])):
            with mock.patch.object(flake_retry, "playwright", return_value=0) as run:
                flake_retry.main(["playwright", f"--narrowed={narrowed}", "--", "env", "npx", "playwright", "--x"])
            run.assert_called_once_with(["env", "npx", "playwright", "--x"], tail)

    def test_a_run_stopped_at_its_first_failure_is_never_retried(self) -> None:
        with mock.patch.object(flake_retry.subprocess, "run") as run, \
                mock.patch.object(flake_retry, "retried") as retried:
            run.return_value.returncode = 1
            code = flake_retry.playwright(["playwright", "test", "--max-failures=1"], [])
        self.assertEqual(code, 1)
        retried.assert_not_called()


if __name__ == "__main__":
    unittest.main()
