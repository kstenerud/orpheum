# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for check_storage_keys.py: a storage key not dotted camelCase, or a constant not its
# ABOUTME: key's last segment plus Key, fails make check (naming.md §6, D783 §6).
from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_storage_keys as csk  # noqa: E402


class StorageKeys(unittest.TestCase):
    """D783 §6: the owner's go, 2026-12-22, for a gate on a storage key's constant and its dots."""

    def test_a_dotted_camel_case_key_in_a_constant_named_for_its_last_segment_passes(self):
        source = ('export const limitedNetworkCapKbpsKey = "orpheum.dataCap.limitedNetworkCapKbps";\n'
                  'const deviceIdKey: string = "orpheum.deviceId";\n'
                  'const keys = ["orpheum.together.host"];\n'
                  'export const ownOriginPrefix = "orpheum.";\nconst kept = ["orpheum.core.", "orpheum.loader."];\n'
                  'return `orpheum.core.${coreId}.`;\n')
        self.assertEqual(csk.problems_in("web/a.ts", source), [])

    def test_a_constant_not_named_for_its_last_segment_fails_naming_the_name_it_wants(self):
        self.assertEqual(csk.problems_in("web/a.ts", 'const\n  switchKey = "orpheum.debug.toolsShown";\n'),
                         ["web/a.ts:2: switchKey holds 'orpheum.debug.toolsShown'; it is toolsShownKey, the key's "
                          "last segment plus Key (naming.md §6, K1)"])

    def test_a_key_with_a_separator_other_than_a_dot_fails_wherever_it_is_written(self):
        found = csk.problems_in("web/a.ts", 'const x = 1;\nstorage.get("orpheum.together-sound");\n'
                                'const loaderCoreKey = "orpheum.loader_core";\n')
        self.assertEqual(len(found), 3)
        self.assertTrue(found[0].startswith("web/a.ts:2: 'orpheum.together-sound'"))

    def test_a_prefixs_written_segments_are_read(self):
        self.assertEqual(len(csk.problems_in("web/a.ts", 'const p = "orpheum.core_kept.";\n'
                                             'return `orpheum.core-kept.${id}.`;\n')), 2)

    def test_a_movers_former_key_and_a_comment_are_not_read(self):
        source = ('const formerLimitKey = "orpheum.limited-kbps";\n'
                  '// the old "orpheum.links_shown" key\n/* "orpheum.a-b" */\n')
        found = csk.problems_in("web/a.ts", source)
        self.assertEqual(found, ["web/a.ts:1: 'orpheum.limited-kbps' is not `orpheum` and camelCase words joined "
                                 "by dots (naming.md §6, K3)"])

    def test_declarations_tests_and_e2e_specs_are_not_read(self):
        self.assertTrue(csk.is_read("web/apps/web/src/data-cap.ts"))
        self.assertTrue(csk.is_read("web/apps/web/src/play.tsx"))
        for path in ("web/apps/web/src/data-cap.d.ts", "web/apps/web/src/data-cap.test.ts",
                     "web/e2e/cast.spec.ts", "docs/a.ts"):
            self.assertFalse(csk.is_read(path), path)


if __name__ == "__main__":
    unittest.main()
