# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Each name web/eslint.config.js bans importing from a workspace module is one that module
# ABOUTME: exports: a ban naming a path nothing resolves matches no import, and passes everything.
"""no-restricted-imports matches an import's path exactly. When the SDK's barrel was retired
(2026-12-20), its bans on `@orpheum/sdk` named a path no file imports any more, and they banned
nothing without a word (dependency-graph-audit-2026-12-20.md, step 4)."""

from __future__ import annotations

import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import revert_red_web  # noqa: E402

WEB = Path(__file__).resolve().parents[2] / "web"
BAN = re.compile(r"""name:\s*"(@orpheum/([\w-]+)((?:/[\w./-]+)?))",\s*importNames:\s*\[([^\]]*)\]""")


class EslintBans(unittest.TestCase):
    def test_each_banned_name_is_exported_by_the_module_the_ban_names(self):
        bans = BAN.findall((WEB / "eslint.config.js").read_text(encoding="utf-8"))
        self.assertTrue(bans, "eslint.config.js bans names from a workspace module")
        for specifier, package, subpath, names in bans:
            for name in re.findall(r'"(\w+)"', names):
                with self.subTest(specifier=specifier, name=name):
                    module = revert_red_web.workspace_module(WEB, package, subpath)
                    self.assertIsNotNone(module, f"{specifier} resolves to no module: the ban matches no import")
                    assert module is not None
                    text = module.read_text(encoding="utf-8")
                    self.assertRegex(text, rf"export\s+(?:async\s+)?(?:function|const|class|let)\s+{name}\b",
                                     f"{specifier} does not export {name}")


if __name__ == "__main__":
    unittest.main()
