# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for check_base_packages_age.py: a base whose packages are a month old passes, an older
# ABOUTME: one fails naming the day to set, and the real Containerfile carries the line it reads.
import datetime
import sys
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SCRIPTS))
import check_base_packages_age as age  # noqa: E402

TEXT = "FROM base AS runtime-base\nARG RUNTIME_BASE_PACKAGES_AS_OF=2026-12-10\nRUN true\n"


class PackagesAge(unittest.TestCase):
    def test_passes_until_the_packages_are_older_than_the_limit(self):
        last_day = datetime.date(2026, 12, 10) + datetime.timedelta(days=age.MAX_AGE_DAYS)
        self.assertIsNone(age.problem(TEXT, last_day))

    def test_fails_a_day_later_naming_the_day_to_set(self):
        day = datetime.date(2026, 12, 10) + datetime.timedelta(days=age.MAX_AGE_DAYS + 1)
        why = age.problem(TEXT, day)
        self.assertIsNotNone(why)
        self.assertIn(f"ARG RUNTIME_BASE_PACKAGES_AS_OF={day.isoformat()}", why)
        self.assertIn("2026-12-10", why)

    def test_fails_when_the_line_is_gone(self):
        self.assertIn("no `ARG", age.problem("FROM base AS runtime-base\n", datetime.date(2026, 12, 10)))

    def test_the_containerfile_carries_the_line(self):
        self.assertIsNotNone(age.packages_as_of(age.CONTAINERFILE.read_text(encoding="utf-8")))


if __name__ == "__main__":
    unittest.main()
