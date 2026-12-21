# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests of check-pr's wiring in the Makefile: its tiers' order, revert-red after every other
# ABOUTME: tier, every tier run to its end whatever failed (D679), and one way to its base.
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent.parent

def expand_variables(makefile: str, text: str) -> str:
    """`text` with the Makefile's simple variables expanded, `$(NAME)` and `$(NAME:%=prefix%)`."""
    values = dict(re.findall(r"(?m)^([A-Z_]+) := (.*)$", makefile))

    def expand(match: re.Match[str]) -> str:
        words = values.get(match.group(1))
        if words is None:
            return match.group(0)
        prefix = match.group(2) or ""
        return " ".join(prefix + word for word in words.split())
    return re.sub(r"\$\(([A-Z_]+)(?::%=([^%)]*)%)?\)", expand, text)


def revert_red_waits_for_the_tiers(makefile: str) -> bool:
    """Whether check-pr runs check-revert-red in a make of its own after the parallel one. The
    steps are check-pr-verbose's; check-pr runs it quietly (scripts/quiet_gate.py)."""
    recipe = re.search(r"^check-pr-verbose:.*\n((?:\t.*\n)+)", makefile, re.M)
    if recipe is None:
        return False
    body = expand_variables(makefile, recipe.group(1).replace("\\\n", " "))
    parallel = body.find("-j")
    tiers = body.find("test-integration")
    revert = body.find("check-revert-red")
    return 0 <= parallel < tiers < revert and "$(MAKE)" in body[tiers:revert]


def run_the_tiers(makefile: str, failing: str) -> tuple[list[str], str]:
    """check-pr-verbose's tiers run by bash with a make that records each step it is asked for and
    fails the one named `failing`: the steps asked for, in order, and the run's last line."""
    recipe = re.search(r"^check-pr-verbose:.*\n((?:\t.*\n)+)", makefile, re.M)
    assert recipe is not None, "no check-pr-verbose recipe"
    body = recipe.group(1).replace("\\\n", " ")
    block = re.search(r"\{ failed=0;.*?exit 1; \};", body, re.S)
    assert block is not None, "no tier block in check-pr-verbose"
    script = expand_variables(makefile, block.group(0)).replace("$$", "$")
    script = script.replace("$(MAKE)", "fake_make").replace("$(CHECK_JOBS)", "4").replace("$(PYTHON) ", "python3 ")
    script = script.replace("python3 scripts/check_pr_steps.py passed ", "step_passed ").replace("python3 ", "true ")
    with tempfile.TemporaryDirectory() as tmp:
        asked = Path(tmp) / "asked"
        stub = ('fake_make() { for a in "$@"; do case "$a" in pr-step-*) echo "${a#pr-step-}" >> "$ASKED";'
                ' [ "${a#pr-step-}" = "$FAILING" ] && bad=1;; esac; done; [ -z "${bad:-}" ]; }\n'
                'step_passed() { [ "$1" != "$FAILING" ]; }\n')
        result = subprocess.run(["bash", "-c", stub + "base=b; " + script],
                                env={"ASKED": str(asked), "FAILING": failing, "PATH": "/usr/bin:/bin"},
                                capture_output=True, text=True, check=False)
        steps = asked.read_text().split() if asked.exists() else []
    lines = result.stdout.strip().splitlines()
    return steps, lines[-1] if lines else ""


def run_the_browser_tier(makefile: str, arguments: str, base: str, config: str = "web/e2e/playwright.config.ts",
                         passes: bool = True) -> tuple[bool, bool]:
    """test-browser's recipe run by bash in a folder holding a complete browser map, with a make that
    records whether it was given a map to write, and passes or fails: whether the kept map is still
    there, and whether the run was given one."""
    recipe = re.search(r"^test-browser:.*\n((?:\t.*\n)+)", makefile, re.M)
    assert recipe is not None, "no test-browser recipe"
    script = recipe.group(1).replace("\\\n", " ").replace("\t@", "", 1).replace("$$", "$")
    for name, value in (("BASE", base), ("E2E_ARGS", arguments), ("ORPHEUM_E2E_ONLY", ""), ("E2E_CONFIG", config),
                        ("BROWSER_MAP_DIR", "map"), ("CURDIR", "."), ("MAKE", "fake_make"), ("PYTHON", "fake_python")):
        script = script.replace(f"$({name})", value)
    stub = ('fake_make() { [ -n "${ORPHEUM_BROWSER_MAP_DIR:-}" ] && touch given; ' + ("true" if passes else "false")
            + '; }\nfake_python() { case "$1" in *impact.py) echo all;; esac; }\ngit() { true; }\n')
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / "map").mkdir()
        (Path(tmp) / "map/complete").write_text("abc\n")
        done = subprocess.run(["bash", "-c", stub + script], cwd=tmp, env={"PATH": "/usr/bin:/bin"}, check=False)
        assert (done.returncode == 0) == passes, f"the run's exit {done.returncode} hides its outcome"
        kept = Path(tmp) / "map/complete"
        return kept.exists() and kept.read_text() == "abc\n", (Path(tmp) / "given").exists()


class CheckPrWiring(unittest.TestCase):
    MAKEFILE = (REPO / "Makefile").read_text()

    def test_revert_red_runs_after_the_timing_tiers_not_beside_them(self):
        self.assertTrue(revert_red_waits_for_the_tiers(self.MAKEFILE))
        beside = ("check-pr-verbose:\n\t@$(MAKE) -j4 test-integration test-browser check-revert-red lint-commits\n")
        self.assertFalse(revert_red_waits_for_the_tiers(beside))

    def test_check_pr_runs_every_tier_to_its_end_and_revert_red_waits_only_for_the_tier_it_probes_with(self):
        every = ["test-acceptance-home", "test-browser", "check-revert-red-code", "check-revert-red-browser"]
        # D679 §1: a failed lint holds nothing back, so the one run names every other failure too.
        steps, last = run_the_tiers(self.MAKEFILE, "web-lint-full")
        self.assertEqual(steps[-4:], every)
        self.assertIn("every tier ran to its end", last)
        # The acceptance run's failure holds nothing back either.
        steps, last = run_the_tiers(self.MAKEFILE, "test-acceptance-home")
        self.assertEqual(steps[-4:], every)
        # D679 §2: revert-red's code part probes with the integration tier, so it waits for that
        # tier alone; a test already red would be counted as a revert's red.
        steps, last = run_the_tiers(self.MAKEFILE, "test-integration")
        self.assertEqual(steps[-3:], ["test-acceptance-home", "test-browser", "check-revert-red-browser"])
        self.assertNotIn("check-revert-red-code", steps)
        self.assertIn("check-revert-red-code, whose probes run the red test-integration", last)
        # Its browser part probes with the browser tier, and the code part still runs beside a red one.
        steps, last = run_the_tiers(self.MAKEFILE, "test-browser")
        self.assertEqual(steps[-3:], ["test-acceptance-home", "test-browser", "check-revert-red-code"])
        self.assertNotIn("check-revert-red-browser", steps)
        self.assertIn("check-revert-red-browser, whose probes run the red test-browser", last)
        # The integration tier stays a quick one, beside the lint: beside the browser tier it saved
        # nothing (D607 §1).
        self.assertRegex(self.MAKEFILE, r"(?m)^PR_MEDIUM_STEPS := test-integration web-lint-full$")
        self.assertRegex(self.MAKEFILE, r"(?m)^PR_SLOW_STEPS := test-browser$")
        # A failed code part still lets the browser part run.
        steps, last = run_the_tiers(self.MAKEFILE, "check-revert-red-code")
        self.assertEqual(steps[-4:], every)

    def test_every_branch_gate_resolves_its_base_the_one_way(self):
        self.assertRegex(self.MAKEFILE, r"(?m)^check-pr-locked:.*\n\t.*quiet_gate\.py .*check-pr-verbose")
        for target in ("check-pr-verbose", "check-pr-failed", "check-revert-red", "check-revert-red-failed",
                       "check-test-weakening", "check-decision-status", "lint-commits"):
            recipe = re.search(rf"^{target}:.*\n\t(.*)", self.MAKEFILE, re.M)
            self.assertIsNotNone(recipe, target)
            self.assertIn("$(RESOLVE_BASE)", recipe.group(1), target)
        self.assertRegex(self.MAKEFILE, r"(?m)^RESOLVE_BASE = .*scripts/branch_base\.py")
        self.assertRegex(self.MAKEFILE, r"(?m)^mark-applied:.*\n\t.*branch_base\.py --mark")


    def test_a_browser_run_the_caller_narrowed_leaves_the_kept_browser_map_alone(self) -> None:
        # A loop on one failing test emptied the map and could make none, so the next check-pr ran
        # every browser test for want of one (2026-12-12).
        for base in ("", "v1"):
            self.assertEqual(run_the_browser_tier(self.MAKEFILE, "--grep one", base), (True, False), base)
            self.assertEqual(run_the_browser_tier(self.MAKEFILE, "", base, "web/e2e/other.config.ts"), (True, False), base)
            # The whole tier makes the map anew.
            self.assertEqual(run_the_browser_tier(self.MAKEFILE, "", base), (False, True), base)

    def test_a_whole_browser_run_that_fails_leaves_the_last_complete_map_standing(self) -> None:
        # Emptied before the run, one failed test cost the next run, and the one after, the whole tier
        # (check-pr-verdict-audit-2026-12-20.md, proposal C).
        for base in ("", "v1"):
            self.assertEqual(run_the_browser_tier(self.MAKEFILE, "", base, passes=False), (True, True), base)


if __name__ == "__main__":
    unittest.main()
