# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for status.md's gates: check_status.py's table and plan pointers, and lint_commits.py's
# ABOUTME: Status-Row rule for a feat commit (the owner, 2027-01-01). Each is shown failing (D190).
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_status as cst  # noqa: E402
import lint_commits as lc  # noqa: E402
from gitrepo import Repo  # noqa: E402


class StatusRowLint(unittest.TestCase):
    """A feat commit keeps status.md current (the owner, 2027-01-01)."""

    ROWS = frozenset({"trickplay", "up-next"})

    def lint(self, subject: str, body: str, files: set[str] | None, rows=ROWS) -> list[str]:
        commit = lc.Commit("0" * 40, subject, body, None if files is None else frozenset(files), rows)
        return [p.rule for p in lc.lint([commit]) if p.rule == "status-row"]

    def test_a_feat_commit_touching_no_row_and_naming_none_is_refused(self):
        self.assertEqual(self.lint("feat(web): a thing", "Why.", {"web/a.ts"}), ["status-row"])

    def test_a_feat_commit_changing_status_md_passes(self):
        self.assertEqual(self.lint("feat(web): a thing", "Why.", {"web/a.ts", "docs/contributors/status.md"}), [])

    def test_a_feat_commit_naming_a_row_passes_and_an_unknown_row_is_refused(self):
        self.assertEqual(self.lint("feat(web): a thing", "Why.\n\nStatus-Row: trickplay, `up-next`", {"web/a.ts"}), [])
        self.assertEqual(self.lint("feat(web): a thing", "Why.\n\nStatus-Row: no-such-row", {"web/a.ts"}), ["status-row"])

    def test_a_fix_commit_and_a_commit_from_before_status_md_owe_nothing(self):
        self.assertEqual(self.lint("fix(web): a thing", "Why.", {"web/a.ts"}), [])
        self.assertEqual(self.lint("feat(web): a thing", "Why.", None, None), [])

    def test_a_commit_in_a_range_is_read_with_its_files_and_the_rows_before_it(self):
        repo = Repo({"docs/contributors/status.md": "| `up-next` | Up next | built | — | D1 | `a.ts` |\n",
                     "a.ts": "1\n"})
        repo.commit("docs: base")
        repo.commit("feat(web): a thing\n\nWhy.", {"a.ts": "2\n"})
        with repo.cwd():
            commits = lc.read_commits("HEAD~1", "HEAD")
        self.assertEqual(commits[0].files, frozenset({"a.ts"}))
        self.assertEqual(commits[0].status_rows, frozenset({"up-next"}))
        self.assertEqual([p.rule for p in lc.lint(commits) if p.rule == "status-row"], ["status-row"])


class StatusTable(unittest.TestCase):
    """status.md's rows and the plans pointing to them (check_status.py)."""

    POINTER = "Where it stands: [status.md](../../status.md), row `{}`.\n"

    def tree(self, rows: str, plans: dict[str, str]) -> list[str]:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / cst.PLANS).mkdir(parents=True)
            (root / cst.STATUS).write_text("| Row | Feature | Level | Left | Behind | Proof |\n| --- |\n" + rows)
            (root / "a.ts").write_text("")
            for name, text in plans.items():
                (root / cst.PLANS / name).write_text(text)
            (root / cst.PLANS / "README.md").write_text("# Plans\n")
            return cst.check(root)

    def row(self, id_: str, level: str = "built", proof: str = "`a.ts`", plan: str = "p.md") -> str:
        return f"| `{id_}` | F | {level} | — | [plans/{plan}](design/plans/{plan}) | {proof} |\n"

    def test_a_well_kept_table_passes(self):
        self.assertEqual(self.tree(self.row("p"), {"p.md": "# P\n\n" + self.POINTER.format("p")}), [])

    def test_a_built_row_whose_proof_is_missing_or_not_there_fails(self):
        self.assertEqual(len(self.tree(self.row("p", proof="—"), {"p.md": self.POINTER.format("p")})), 1)
        self.assertIn("does not exist", self.tree(self.row("p", proof="`gone.ts`"), {"p.md": self.POINTER.format("p")})[0])

    def test_a_proposed_row_needs_no_proof_but_an_unknown_level_fails(self):
        self.assertEqual(self.tree(self.row("p", "proposed", "—"), {"p.md": self.POINTER.format("p")}), [])
        self.assertIn("level", self.tree(self.row("p", "half built"), {"p.md": self.POINTER.format("p")})[0])

    def test_a_duplicate_or_unkebabbed_id_fails(self):
        plans = {"p.md": self.POINTER.format("p")}
        self.assertTrue(any("also row" in p for p in self.tree(self.row("p") + self.row("p"), plans)))
        self.assertTrue(any("kebab" in p for p in self.tree(self.row("P_x", plan="p.md"), {"p.md": self.POINTER.format("P_x")})))

    def test_a_plan_no_row_links_or_with_no_pointer_fails(self):
        problems = self.tree(self.row("p"), {"p.md": self.POINTER.format("p"), "q.md": "# Q\n"})
        self.assertEqual(len(problems), 2)
        self.assertTrue(all("q.md" in p for p in problems))

    def test_a_plan_pointing_to_a_missing_row_fails(self):
        self.assertIn("`gone`", self.tree(self.row("p"), {"p.md": self.POINTER.format("gone")})[0])

    def test_a_plan_carrying_its_own_status_fails(self):
        problems = self.tree(self.row("p"), {"p.md": self.POINTER.format("p") + "\n**Status:** built.\n"})
        self.assertEqual(len(problems), 1)
        self.assertIn("status of its own", problems[0])


if __name__ == "__main__":
    unittest.main()
