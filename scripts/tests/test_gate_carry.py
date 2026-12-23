# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for gate_carry.py: the gate's pass records and browser map kept in the home come back
# ABOUTME: to a remade checkout, never over one it has, the map naming the commit with its tree.
import shutil
import sys
import tempfile
import unittest
from unittest import mock
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import gate_carry  # noqa: E402
from gitrepo import Repo  # noqa: E402


class Carry(unittest.TestCase):
    def setUp(self) -> None:
        self.repo = Repo({"a.txt": "a\n"})
        self.repo.commit("chore: base")
        self.common = self.repo.root / ".git"
        self.store = Path(tempfile.mkdtemp()) / "store"

    def lose_every_record(self) -> None:
        """What a sandbox's reset does to the checkout: every ignored file gone."""
        for name in gate_carry.COMMON_RECORDS:
            path = self.common / name
            shutil.rmtree(path) if path.is_dir() else path.unlink(missing_ok=True)
        shutil.rmtree(self.repo.root / gate_carry.BROWSER_MAP, ignore_errors=True)

    # A reset lost every pass record, and the first check-turn after it ran every step cold, about
    # 4 minutes (gate-audit-log.md, 2026-12-23).
    def test_the_pass_records_lost_come_back_from_the_home(self) -> None:
        (self.common / "orpheum-area-stamps").mkdir()
        (self.common / "orpheum-area-stamps" / "web-lint").write_text("tree1\n")
        (self.common / "orpheum-check-turn-passed").write_text("tree1\n")
        gate_carry.save(self.common, self.repo.root, self.store)
        self.lose_every_record()
        restored = gate_carry.restore(self.common, self.repo.root, self.store)
        self.assertEqual(restored, ["orpheum-area-stamps", "orpheum-check-turn-passed"])
        self.assertEqual((self.common / "orpheum-area-stamps" / "web-lint").read_text(), "tree1\n")
        self.assertEqual((self.common / "orpheum-check-turn-passed").read_text(), "tree1\n")

    def test_a_record_the_checkout_has_is_never_overwritten(self) -> None:
        (self.common / "orpheum-area-stamps").mkdir()
        (self.common / "orpheum-area-stamps" / "web-lint").write_text("old\n")
        (self.common / "orpheum-area-stamps" / "go-fmt").write_text("old\n")
        gate_carry.save(self.common, self.repo.root, self.store)
        (self.common / "orpheum-area-stamps" / "go-fmt").unlink()
        (self.common / "orpheum-area-stamps" / "web-lint").write_text("new\n")
        self.assertEqual(gate_carry.restore(self.common, self.repo.root, self.store), ["orpheum-area-stamps"])
        self.assertEqual((self.common / "orpheum-area-stamps" / "web-lint").read_text(), "new\n")
        self.assertEqual((self.common / "orpheum-area-stamps" / "go-fmt").read_text(), "old\n")
        self.assertEqual(gate_carry.restore(self.common, self.repo.root, self.store), [])

    def make_map(self, commit: str) -> Path:
        map_dir = self.repo.root / gate_carry.BROWSER_MAP
        (map_dir / "spec").mkdir(parents=True)
        (map_dir / "spec" / "test.json").write_text('{"test": "t", "tokens": null}\n')
        (map_dir / gate_carry.COMPLETE).write_text(commit + "\n")
        return map_dir

    # `yoloai apply` gives every commit a new hash (agent-failures A64): the remade checkout has the
    # map's source under another commit, which browser_scope needs behind HEAD.
    def test_the_browser_map_comes_back_naming_the_commit_with_its_tree(self) -> None:
        self.repo.write({"b.txt": "b\n"})
        mapped = self.repo.commit("feat: mapped")
        map_dir = self.make_map(mapped)
        self.assertEqual(gate_carry.save(self.common, self.repo.root, self.store), ["browser-map"])
        self.lose_every_record()
        self.repo.git("reset", "-q", "--soft", "HEAD~1")
        rehashed = self.repo.commit("feat: mapped, its hash another")
        self.assertNotEqual(rehashed, mapped)
        self.assertEqual(gate_carry.restore(self.common, self.repo.root, self.store), ["browser-map"])
        self.assertEqual((map_dir / gate_carry.COMPLETE).read_text().strip(), rehashed)
        self.assertTrue((map_dir / "spec" / "test.json").is_file())
        self.assertFalse((map_dir / gate_carry.MAP_TREE).exists())

    def test_a_browser_map_whose_tree_no_commit_has_is_not_put_back(self) -> None:
        self.repo.write({"b.txt": "b\n"})
        map_dir = self.make_map(self.repo.commit("feat: mapped"))
        gate_carry.save(self.common, self.repo.root, self.store)
        self.lose_every_record()
        self.repo.git("reset", "-q", "--hard", "HEAD~1")
        self.repo.write({"b.txt": "other\n"})
        self.repo.commit("feat: other source")
        self.assertEqual(gate_carry.restore(self.common, self.repo.root, self.store), [])
        self.assertFalse(map_dir.exists())

    def test_the_home_is_one_place_a_repository_under_the_state_directory(self) -> None:
        self.assertEqual(gate_carry.store_for(Path("/r/.git"), {"XDG_STATE_HOME": "/s"}).parent,
                         Path("/s/orpheum-gate"))
        self.assertEqual(gate_carry.store_for(Path("/r/.git"), {"HOME": "/h"}).parent,
                         Path("/h/.local/state/orpheum-gate"))
        self.assertNotEqual(gate_carry.store_for(Path("/r/.git"), {"HOME": "/h"}),
                            gate_carry.store_for(Path("/q/.git"), {"HOME": "/h"}))

    def test_a_record_it_cannot_copy_never_fails_the_gate(self) -> None:
        (self.common / "orpheum-check-passed").write_text("tree1\n")
        blocked = Path(tempfile.mkdtemp()) / "file"
        blocked.write_text("not a directory\n")
        with mock.patch.object(gate_carry, "store_for", return_value=blocked / "store"):
            gate_carry.carry("save", self.repo.root)  # raises nothing


if __name__ == "__main__":
    unittest.main()
