# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for check_views.py: what it reads from the lint's report, and that the list of
# ABOUTME: components that reach admits nothing new and must lose what came clean.
from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_views  # noqa: E402


def report(path: str, *messages: str) -> dict:
    return {"filePath": f"/repo/web/{path}", "messages": [{"message": m} for m in messages]}


class Views(unittest.TestCase):
    """A component is a view (the owner, 2026-12-08)."""

    def test_each_kind_is_read_from_before_the_colon_and_a_clean_file_is_skipped(self) -> None:
        found = check_views.kinds_found(
            [
                report(
                    "apps/web/src/a.tsx",
                    "Unexpected use of 'document'. page: a view does not reach for document; …",
                    "effect: a view holds no effect; …",
                    "effect: a view holds no effect; …",
                ),
                report("apps/web/src/b.tsx", "hook: a view declares no hook; …"),
                report("apps/web/src/clean.tsx"),
                report("apps/web/src/other.tsx", "Parsing error: something else"),
            ],
            "/repo/web",
        )
        self.assertEqual(found, {"apps/web/src/a.tsx": {"page", "effect"}, "apps/web/src/b.tsx": {"hook"}})

    def test_the_list_round_trips_through_its_file(self) -> None:
        found = {"apps/web/src/b.tsx": {"timer", "effect"}, "apps/web/src/a.tsx": {"server"}}
        text = check_views.format_allow(found)
        self.assertEqual(
            text.splitlines()[-2:],
            ["apps/web/src/a.tsx | server", "apps/web/src/b.tsx | effect timer"],
        )
        self.assertEqual(check_views.parse_allow(text), found)

    def test_no_problem_where_the_list_is_what_is_found(self) -> None:
        found = {"apps/web/src/a.tsx": {"effect"}}
        self.assertEqual(check_views.problems(found, {"apps/web/src/a.tsx": {"effect"}}), [])

    def test_a_new_file_and_a_new_kind_in_a_listed_file_are_problems(self) -> None:
        found = {"apps/web/src/a.tsx": {"effect", "timer"}, "apps/web/src/new.tsx": {"page"}}
        out = check_views.problems(found, {"apps/web/src/a.tsx": {"effect"}})
        self.assertEqual(len(out), 2)
        self.assertTrue(out[0].startswith("web/apps/web/src/a.tsx: a view does not reach for this (timer)"))
        self.assertTrue(out[1].startswith("web/apps/web/src/new.tsx: a view does not reach for this (page)"))

    def test_a_kind_or_a_file_that_came_clean_must_leave_the_list(self) -> None:
        found = {"apps/web/src/a.tsx": {"effect"}}
        allowed = {"apps/web/src/a.tsx": {"effect", "ref"}, "apps/web/src/gone.tsx": {"server"}}
        self.assertEqual(
            check_views.problems(found, allowed),
            [
                "scripts/views.allow: apps/web/src/a.tsx no longer has: ref: remove from its line",
                "scripts/views.allow: apps/web/src/gone.tsx no longer reaches for anything, or is gone: remove its line",
            ],
        )


if __name__ == "__main__":
    unittest.main()
