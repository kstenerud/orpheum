#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests the reading of a served key list's version and its wiring into the release workflow.
"""Tests for key_list_version.py."""

from __future__ import annotations

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import key_list_version as klv  # noqa: E402

LIST = "orpheum-signed 1\nid op1-abc\nversion 2\nthreshold 1\nkey k1 abc\nkey k2 def\nissued 2026-11-26T00:00:00Z\n"


class TheVersion(unittest.TestCase):
    def test_a_lists_one_version_line_is_its_version(self):
        self.assertEqual(klv.version_of(LIST), 2)

    def test_a_list_stating_none_several_or_a_bad_one_has_no_version(self):
        for text in ("", LIST.replace("version 2\n", ""), LIST + "version 3\n", LIST.replace("version 2", "version"),
                     LIST.replace("version 2", "version 0"), LIST.replace("version 2", "version -1"),
                     LIST.replace("version 2", "version 2 3"), LIST.replace("version 2", "version two"),
                     "<html>version 2</html>"):
            with self.subTest(text=text[-40:]):
                self.assertIsNone(klv.version_of(text))

    def test_the_command_prints_it_and_fails_with_nothing_printed_when_there_is_none(self):
        script = Path(klv.__file__)
        with tempfile.TemporaryDirectory() as folder:
            served = Path(folder) / "list"
            served.write_text(LIST)
            good = subprocess.run([sys.executable, str(script), str(served)], capture_output=True, text=True)
            self.assertEqual((good.returncode, good.stdout), (0, "2\n"))
            served.write_text("not found\n")
            bad = subprocess.run([sys.executable, str(script), str(served)], capture_output=True, text=True)
            self.assertEqual((bad.returncode, bad.stdout), (1, ""))


class Wiring(unittest.TestCase):
    ROOT = Path(__file__).resolve().parents[2]

    def test_the_release_workflow_writes_the_record_under_the_served_lists_version_and_no_variable(self):
        # v0.8.15's record was signed under version 1 with the list at 2: the workflow carried the
        # record's own number unless a person had changed a repository variable (2026-11-27).
        workflow = (self.ROOT / ".github/workflows/release-image.yml").read_text()
        self.assertIn('"$PLACE/.well-known/orpheum/publisher-root/latest"', workflow)
        self.assertIn('root_version="$(python3 scripts/key_list_version.py key-list)"', workflow)
        self.assertIn('--root-version "$root_version"', workflow)
        self.assertNotIn("PUBLISHER_ROOT_VERSION", workflow)

    def test_the_release_workflow_writes_what_the_release_needs_of_the_discovery_from_its_source(self):
        # D586 §4: a core is offered no release past its discovery, which a record naming no need
        # cannot hold back; the number is the tag's source's, not one a person writes at a release.
        workflow = (self.ROOT / ".github/workflows/release-image.yml").read_text()
        self.assertIn('--pull "$image" --needs-of-source', workflow)
        self.assertNotIn("--needs discovery-core", workflow)


if __name__ == "__main__":
    unittest.main()
