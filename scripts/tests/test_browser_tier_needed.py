# SPDX-License-Identifier: AGPL-3.0-or-later
"""browser_tier_needed: which changes the browser tier, and M4's acceptance under home, check."""

import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import browser_tier_needed as needed  # noqa: E402


class Acceptance(unittest.TestCase):
    def test_runs_for_what_keeps_two_browsers_in_step_and_talking_and_for_nothing_else(self):
        for path in ("internal/core/together/hub.go", "internal/core/rtcapi/rtcapi.go",
                     "web/packages/player/src/abr.ts", "web/packages/sdk/src/together-voice.ts",
                     "web/packages/sdk/src/rtc-transport.ts", "web/apps/web/src/together-join.tsx",
                     "web/apps/web/src/film-player.tsx", "web/e2e/acceptance.spec.ts"):
            self.assertTrue(needed.is_in_the_acceptance(path), path)
        for path in ("internal/core/identify/match.go", "web/apps/web/src/title.tsx", "docs/x.md",
                     "web/packages/sdk/src/together-voice.test.ts", "internal/core/together/hub_test.go",
                     "scripts/browser_tier_needed.py"):
            self.assertFalse(needed.is_in_the_acceptance(path), path)


COMMAND = Path(__file__).resolve().parents[2] / "cmd" / "orpheum"
DECLARED = re.compile(r"^func (?:\([^)]*\) )?(\w+)", re.MULTILINE)


class RunByAPersonAlone(unittest.TestCase):
    """A subcommand only a person runs reaches no browser spec (D890 §3): the tier never runs it."""

    def test_a_change_to_a_subcommand_only_a_person_runs_is_outside_the_tier_and_the_server_is_not(self):
        for path in needed.RUN_BY_A_PERSON_ALONE:
            self.assertTrue(needed.is_outside_the_tier(path), path)
        for path in ("cmd/orpheum/main.go", "cmd/orpheum/serve.go", "cmd/orpheum/node.go", "cmd/orpheum/build_dev.go"):
            self.assertFalse(needed.is_outside_the_tier(path), path)

    def test_nothing_the_tier_runs_calls_into_them_but_main_gos_subcommand_table(self):
        alone = {COMMAND.parents[1] / path for path in needed.RUN_BY_A_PERSON_ALONE}
        declared = {name for file in alone for name in DECLARED.findall(file.read_text(encoding="utf-8"))}
        self.assertIn("commandDoctor", declared)
        for file in sorted(COMMAND.glob("*.go")):
            if file in alone or file.name.endswith("_test.go"):
                continue
            text = file.read_text(encoding="utf-8")
            for name in sorted(declared):
                if not re.search(rf"\b{name}\b", text):
                    continue
                with self.subTest(file=file.name, name=name):
                    self.assertTrue(file.name == "main.go" and name.startswith("command"),
                                    f"{file.name} calls {name}: the tier may run it, so its file is in the tier")


if __name__ == "__main__":
    unittest.main()
