# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for check_layout_repeats.py: which rules are a layout part again, and that the
# ABOUTME: list of those that stand admits nothing new and must lose what was moved to a part.
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_layout_repeats as check  # noqa: E402

ROW = "display: flex; flex-wrap: wrap; gap: var(--space-3);"
COLUMN = "display: flex; flex-direction: column; gap: var(--space-2);"


class LayoutRepeats(unittest.TestCase):
    """A row a part can say is said by the part (D716 §4)."""

    def test_a_rule_that_sets_a_parts_declarations_and_no_others_is_the_part_again(self) -> None:
        self.assertEqual(check.repeats_a_part(ROW), "Cluster")
        self.assertEqual(check.repeats_a_part(ROW + " align-items: center; justify-content: flex-end"), "Cluster")
        self.assertEqual(check.repeats_a_part(ROW + " min-width: 0;"), "Cluster")
        self.assertEqual(check.repeats_a_part(COLUMN), "Stack")
        self.assertEqual(check.repeats_a_part(COLUMN + " align-items: flex-start;"), "Stack")

    def test_a_rule_that_sets_anything_more_or_what_no_part_takes_passes(self) -> None:
        for body in (
            ROW + " margin-top: var(--space-2);",
            ROW + " justify-content: center;",
            COLUMN + " justify-content: flex-end;",
            COLUMN + " align-items: baseline;",
            "display: flex; gap: var(--space-3);",
            "display: flex; flex-wrap: wrap; gap: 8px;",
            "display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4);",
            "display: grid; gap: var(--space-3);",
            ROW + " gap: var(--space-4);",
        ):
            self.assertEqual(check.repeats_a_part(body), "", body)

    def test_the_rules_are_found_in_web_s_own_stylesheets_and_inside_a_query_never_in_the_parts_own(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / "web" / "apps" / "web" / "src"
            built = root / "web" / "apps" / "web" / "dist"
            source.mkdir(parents=True)
            built.mkdir()
            (source / "layout.css").write_text(f".cluster {{ {ROW} }}\n")
            (built / "a.css").write_text(f".a__buttons{{{ROW}}}")
            (source / "a.css").write_text(
                f"/* a row {{ of }} buttons */\n.a__buttons,\n.a__more {{ {ROW} }}\n"
                f"@media (width < 40rem) {{ .a__list {{ {COLUMN} }} .a__kept {{ {COLUMN} color: red; }} }}\n"
            )
            self.assertEqual(
                check.rules_found(root),
                {"apps/web/src/a.css | .a__buttons, .a__more": "Cluster", "apps/web/src/a.css | .a__list": "Stack"},
            )

    def test_the_list_round_trips_and_admits_no_new_rule_and_keeps_no_line_of_a_rule_that_is_gone(self) -> None:
        found = {"apps/web/src/b.css | .b__row": "Stack", "apps/web/src/a.css | .a__row": "Cluster"}
        text = check.format_allow(found)
        self.assertTrue(text.endswith("apps/web/src/a.css | .a__row\napps/web/src/b.css | .b__row\n"))
        self.assertEqual(check.parse_allow(text), set(found))
        self.assertEqual(check.problems(found, set(found)), [])
        new = check.problems(found, {"apps/web/src/a.css | .a__row"})
        self.assertEqual(len(new), 1)
        self.assertIn("web/apps/web/src/b.css | .b__row: sets exactly what Stack sets", new[0])
        gone = check.problems({}, {"apps/web/src/a.css | .a__row"})
        self.assertEqual(len(gone), 1)
        self.assertIn("remove its line", gone[0])

    def test_the_repository_s_list_is_what_is_found(self) -> None:
        root = Path(__file__).resolve().parent.parent.parent
        allowed = check.parse_allow((root / check.ALLOW).read_text(encoding="utf-8"))
        self.assertEqual(check.problems(check.rules_found(root), allowed), [])


if __name__ == "__main__":
    unittest.main()
