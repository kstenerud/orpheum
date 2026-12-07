# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests of the scan that keeps the cast receiver's bundle to what Chromium 90 runs.
"""Tests for check_receiver_engine.py."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import check_receiver_engine as scan

FILLS = 'fill(prototype, "at", at);\n  fill(AbortSignal, "timeout", timeout);\n'


class TestUnfilled(unittest.TestCase):
    def test_a_newer_method_nothing_fills_is_found_with_its_release(self) -> None:
        self.assertEqual(scan.unfilled("a.signal.throwIfAborted(),b()", FILLS, ""), {"throwIfAborted": 100})

    def test_a_filled_method_and_a_filled_function_pass(self) -> None:
        self.assertEqual(scan.unfilled("x.at(-1);AbortSignal.timeout(5)", FILLS, ""), {})

    def test_a_function_named_whole_is_found_and_a_method_of_the_same_name_is_not(self) -> None:
        self.assertEqual(scan.unfilled("structuredClone(a);URL.canParse(b)", FILLS, ""), {
            "structuredClone": 98, "canParse": 120,
        })
        self.assertEqual(scan.unfilled("this.canParse(e,r);JSON.parse(t);my.structuredClone(a)", FILLS, ""), {})

    def test_an_allowed_name_passes_and_its_comment_is_not_a_name(self) -> None:
        allow = "# why\nrandomUUID  # guarded by a try\n"
        self.assertEqual(scan.unfilled("crypto.randomUUID()", FILLS, allow), {})
        self.assertEqual(scan.allowed(allow), {"randomUUID"})

    def test_what_the_engine_has_is_not_found(self) -> None:
        self.assertEqual(scan.unfilled("a.flatMap(b).includes(c);Promise.allSettled(d)", FILLS, ""), {})


class TestMain(unittest.TestCase):
    def _root(self, bundle: str | None) -> Path:
        root = Path(tempfile.mkdtemp())
        (root / scan.FILLS.parent).mkdir(parents=True)
        (root / scan.FILLS).write_text(FILLS, encoding="utf-8")
        if bundle is not None:
            (root / scan.BUNDLE).mkdir(parents=True)
            (root / scan.BUNDLE / "index-abc.js").write_text(bundle, encoding="utf-8")
        return root

    def test_fails_on_an_unfilled_call_and_passes_without(self) -> None:
        self.assertEqual(scan.main(["scan", str(self._root("e.toSorted()"))]), 1)
        self.assertEqual(scan.main(["scan", str(self._root("e.at(0)"))]), 0)

    def test_fails_when_no_receiver_is_built(self) -> None:
        self.assertEqual(scan.main(["scan", str(self._root(None))]), 1)


if __name__ == "__main__":
    unittest.main()
