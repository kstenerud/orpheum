# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the debt-kind catalogue's gates (D918): the card ids debt_kinds.py reads, and
# ABOUTME: lint_commits.py's Debt-Kind trailer on fix and refactor commits. Each is shown failing (D190).
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import debt_kinds as dk  # noqa: E402
import lint_commits as lc  # noqa: E402
from gitrepo import Repo  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CARDS = "# Kinds\n\n### K1 — Two owners for one fact\n\nText.\n\n### K2 — Two ways to one job\n"


class TheCatalogue(unittest.TestCase):
    def test_a_cards_id_is_read_from_its_heading_alone(self):
        self.assertEqual(dk.kinds_of(CARDS + "A K3 named in prose.\n## K4 — a higher heading\n"),
                         frozenset({"K1", "K2"}))

    def test_the_repositorys_catalogue_has_cards(self):
        self.assertIn("K1", dk.kinds_of((ROOT / dk.DOC).read_text(encoding="utf-8")))

    def test_every_code_debt_row_names_kinds_the_catalogue_has_or_a_dash(self):
        known = dk.kinds_of((ROOT / dk.DOC).read_text(encoding="utf-8"))
        self.assertEqual(dk.unknown_kinds_in_code_debt((ROOT / dk.CODE_DEBT).read_text(encoding="utf-8"), known), [])
        table = "| Debt | Kind | Tax |\n| --- | --- | --- |\n| a | K1 K2 | t |\n| b | — | t |\n| c | K9 | t |\n| d |  | t |\n"
        self.assertEqual(dk.unknown_kinds_in_code_debt(table, frozenset({"K1", "K2"})), ["c: K9", "d: (none)"])


class DebtKindLint(unittest.TestCase):
    """A fix or refactor commit names the kind of debt it removes or mends (the owner, 2027-01-01)."""

    KINDS = frozenset({"K1", "K2"})

    def lint(self, subject: str, body: str, kinds=KINDS) -> list[str]:
        commit = lc.Commit("0" * 40, subject, body, None, None, kinds)
        return [p.rule for p in lc.lint([commit]) if p.rule == "debt-kind"]

    def test_a_fix_or_refactor_naming_no_kind_is_refused(self):
        self.assertEqual(self.lint("fix(web): a thing", "Why."), ["debt-kind"])
        self.assertEqual(self.lint("refactor(web): a thing", "Why."), ["debt-kind"])

    def test_a_known_kind_or_none_passes(self):
        self.assertEqual(self.lint("fix(web): a thing", "Why.\n\nDebt-Kind: K1, `K2`"), [])
        self.assertEqual(self.lint("refactor(web): a thing", "Why.\n\nDebt-Kind: none"), [])

    def test_an_unknown_kind_and_none_beside_a_kind_are_refused(self):
        self.assertEqual(self.lint("fix(web): a thing", "Why.\n\nDebt-Kind: K9"), ["debt-kind"])
        self.assertEqual(self.lint("fix(web): a thing", "Why.\n\nDebt-Kind: none, K1"), ["debt-kind"])

    def test_other_types_and_commits_before_the_catalogue_owe_nothing(self):
        self.assertEqual(self.lint("feat(web): a thing", "Why."), [])
        self.assertEqual(self.lint("docs: a thing", ""), [])
        self.assertEqual(self.lint("fix(web): a thing", "Why.", None), [])

    def test_a_commit_in_a_range_is_read_with_the_kinds_of_its_own_tree(self):
        repo = Repo({"a.ts": "1\n"})
        repo.commit("docs: base")
        repo.commit("fix(web): before the catalogue\n\nWhy.", {"a.ts": "2\n"})
        repo.commit("fix(web): a new kind and its first case\n\nWhy.\n\nDebt-Kind: K1",
                    {dk.DOC: "### K1 — Two owners for one fact\n", "a.ts": "3\n"})
        repo.commit("fix(web): after it\n\nWhy.", {"a.ts": "4\n"})
        with repo.cwd():
            commits = lc.read_commits("HEAD~3", "HEAD")
        self.assertEqual([c.debt_kinds for c in commits], [frozenset({"K1"}), frozenset({"K1"}), None])
        self.assertEqual([p.subject for p in lc.lint(commits) if p.rule == "debt-kind"], ["fix(web): after it"])


if __name__ == "__main__":
    unittest.main()
