# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for revert_red_typescript.py: dropping top-level web functions nothing names is
# ABOUTME: reported UNREACHABLE, and every change that might reach something is still probed.
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_revert_red as rr  # noqa: E402
import revert_red_typescript as typescript  # noqa: E402
from gitrepo import Repo  # noqa: E402

KEPT = '''import { other } from "./other.ts";

/** keep is used. */
export function keep(text: string): string {
  return other(text);
}
'''

SHORTEN = '''
/**
 * text shortened in its middle.
 */
export function shortened(text: string, most: number): string {
  const characters = Array.from(text);
  return characters.slice(0, most).join("");
}
'''

BEFORE = KEPT + SHORTEN + "\nfunction tiny(): void {}\n"


class DroppedFunctions(unittest.TestCase):
    def test_dropping_whole_functions_with_their_doc_is_found(self):
        self.assertEqual(typescript.dropped_functions(BEFORE, KEPT), ["shortened", "tiny"])

    def test_a_kept_function_that_changed_declines(self):
        self.assertIsNone(typescript.dropped_functions(BEFORE, KEPT.replace("other(text)", "text")))

    def test_a_dropped_import_or_constant_declines(self):
        self.assertIsNone(typescript.dropped_functions(BEFORE, KEPT.split("\n", 1)[1]))
        with_constant = BEFORE + "\nexport const limit = 3;\n"
        self.assertIsNone(typescript.dropped_functions(with_constant, KEPT))

    def test_adding_anything_or_dropping_nothing_declines(self):
        self.assertIsNone(typescript.dropped_functions(KEPT, BEFORE))
        self.assertIsNone(typescript.dropped_functions(BEFORE, BEFORE))

    def test_a_function_whose_parameters_prettier_wrapped_is_read_whole(self):
        wrapped = "\nfunction wide(\n  first: string,\n  second: string,\n): string {\n  return first;\n}\n"
        self.assertEqual(typescript.dropped_functions(BEFORE + wrapped, KEPT), ["shortened", "tiny", "wide"])

    def test_a_column_0_line_inside_a_function_declines(self):
        literal = "function f(): string {\n  return `\nx\n`;\n}\n"
        self.assertIsNone(typescript.dropped_functions(KEPT + literal, KEPT))


class Probe(unittest.TestCase):
    CODE = "web/apps/web/src/a.ts"
    OTHER = "web/apps/web/src/b.ts"

    def outcome(self, repo: Repo, base: str) -> rr.Outcome:
        with repo.cwd():
            return rr.probe(str(repo.root), base, "HEAD", rr.Change(self.CODE, "M"), timeout=60)

    def test_a_function_no_web_source_names_is_unreachable(self):
        repo = Repo({self.CODE: BEFORE, self.OTHER: "export const other = (s: string) => s;\n"})
        base = repo.commit("chore: base")
        repo.commit("feat(web): no shortening\n\nIt shortened.", {self.CODE: KEPT})
        outcome = self.outcome(repo, base)
        self.assertEqual((outcome.verdict, outcome.detail),
                         ("UNREACHABLE", "only removed shortened, tiny, which nothing uses"))

    def test_a_function_another_source_still_names_is_probed(self):
        repo = Repo({self.CODE: BEFORE,
                     self.OTHER: "// shortened is kept in mind\nexport const other = (s: string) => s;\n"})
        base = repo.commit("chore: base")
        repo.commit("feat(web): no shortening\n\nIt shortened.", {self.CODE: KEPT})
        self.assertNotEqual(self.outcome(repo, base).verdict, "UNREACHABLE")


if __name__ == "__main__":
    unittest.main()
