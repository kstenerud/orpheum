# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the files browser revert-red owes, reverted together in one browser-tier run:
# ABOUTME: a pass settles them all, a failure is halved, a file alone is left to its own probe.
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_revert_red as rr  # noqa: E402
import revert_red_browser_owed as owed  # noqa: E402
import revert_red_known as known_red  # noqa: E402
from revert_red_timings import Timings  # noqa: E402
from gitrepo import Repo  # noqa: E402

FILES = [f"web/apps/web/src/{name}.ts" for name in ("a", "b", "c", "d")]
ADDED = "web/apps/web/src/new.ts"
CLAIMED = "web/apps/web/src/claimed.ts"
SHEET = "web/apps/web/src/look.css"
PART = rr.BROWSER_ONLY


class OwedTogether(unittest.TestCase):
    """The owed files' browser runs, every one reverted in one (the gate audit of 2026-12-23,
    Proposal F): five files took a tier each, 1600 s of one check-pr's probe-tree time."""

    def repo(self) -> tuple[Repo, str]:
        repo = Repo({**{path: "export const n = 1;\n" for path in [*FILES, CLAIMED]},
                     SHEET: ".x { color: var(--old); }\n"})
        base = repo.commit("chore: base")
        repo.commit("docs: queue", {rr.VQ_FILE: "- [x] **VQ7** — seen in a browser\n"})
        repo.commit("feat(web): claimed\n\nIt was not.\n\nVerified-By: VQ7", {CLAIMED: "export const n = 2;\n"})
        repo.commit("fix(web): every file\n\nThey were wrong.",
                    {**{path: "export const n = 2;\n" for path in FILES}, ADDED: "export const m = 1;\n",
                     SHEET: ".x { color: var(--new); }\n"})
        return repo, base

    def changes(self) -> list[rr.Change]:
        return [*(rr.Change(path, "M") for path in [*FILES, CLAIMED, SHEET]), rr.Change(ADDED, "A")]

    def settle(self, repo: Repo, base: str, command: list[str]) -> list[str]:
        with repo.cwd():
            return owed.passed_together(str(repo.root), base, "HEAD", self.changes(), PART, 60, Timings(),
                                        threading.Lock(), command=command)

    def test_a_pass_with_every_owed_file_reverted_settles_them_in_one_run_and_keeps_each_green(self):
        repo, base = self.repo()
        ran = Path(tempfile.mkdtemp()) / "ran"
        # Passes only while every grouped file is as the base has it, and counts its runs.
        every = ["sh", "-c", f"echo x >> {ran}; " + " && ".join(f"grep -q 'n = 1' {path}" for path in FILES)]
        passed = self.settle(repo, base, every)
        self.assertEqual(sorted(passed), FILES)
        self.assertEqual(len(ran.read_text().splitlines()), 1, "one run for every file, not one each")
        self.assertEqual(repo.git("status", "--porcelain"), "", "every file is put back")
        with repo.cwd():
            for path in FILES:
                key = known_red.revert_key(str(repo.root), base, "HEAD", [path])
                kept = known_red.known(str(repo.root), "HEAD", key, owed.OWED_TOGETHER, path)
                self.assertIsNotNone(kept, f"{path}'s green together is kept")
                self.assertEqual(kept["verdict"], "GREEN")
                self.assertIsNone(known_red.known(str(repo.root), "HEAD", key, PART, path),
                                  "a run with others reverted beside it is no green of the file's own probe")
        self.assertEqual(sorted(self.settle(repo, base, every)), FILES, "the next run together takes them")
        self.assertEqual(len(ran.read_text().splitlines()), 1, "and runs nothing")

    def test_a_failing_run_is_halved_and_a_file_alone_is_left_to_its_own_probe(self):
        repo, base = self.repo()
        ran = Path(tempfile.mkdtemp()) / "ran"
        # Fails while the last file is reverted.
        noticing = ["sh", "-c", f"echo x >> {ran}; ! grep -q 'n = 1' {FILES[-1]}"]
        passed = self.settle(repo, base, noticing)
        self.assertEqual(sorted(passed), FILES[:2], "the half that passed is settled; the other half's files "
                         "go to their own probes, which check a red")
        self.assertEqual(len(ran.read_text().splitlines()), 3, "all four, then each half; no file alone")
        self.assertEqual(repo.git("status", "--porcelain"), "")

    def test_only_a_changed_typescript_file_with_nothing_else_deciding_it_goes_into_the_run(self):
        repo, base = self.repo()
        with repo.cwd():
            grouped = [c.path for c in self.changes() if owed.groupable(str(repo.root), base, "HEAD", c, PART)]
        self.assertEqual(grouped, FILES, "a claimed file, a stylesheet and a new file take their own")

    def test_one_owed_file_is_not_run_together(self):
        repo, base = self.repo()
        ran = Path(tempfile.mkdtemp()) / "ran"
        with repo.cwd():
            passed = owed.passed_together(str(repo.root), base, "HEAD", [rr.Change(FILES[0], "M")], PART, 60,
                                          Timings(), threading.Lock(), command=["sh", "-c", f"echo x >> {ran}"])
        self.assertEqual(passed, [])
        self.assertFalse(ran.exists())

    def test_a_run_that_times_out_settles_nothing(self):
        repo, base = self.repo()
        with repo.cwd():
            passed = owed.passed_together(str(repo.root), base, "HEAD", self.changes(), PART, 1, Timings(),
                                          threading.Lock(), command=["sleep", "5"])
        self.assertEqual(passed, [])
        self.assertEqual(repo.git("status", "--porcelain"), "")


class ProbeAllTakesThem(unittest.TestCase):
    """The browser part's run probes alone only the owed files the run together did not pass."""

    def run_part(self, browser: str) -> tuple[list[str], dict[str, str]]:
        probed: list[str] = []

        def probe(_tree, _base, _head, change, _timeout, _browser):
            probed.append(change.path)
            return rr.Outcome(change.path, "RED_TEST", "its own")

        changes = [rr.Change(path, "M") for path in FILES[:3]]
        verdicts: dict[str, str] = {}
        with mock.patch.object(rr, "probe_trees", lambda _head, _jobs: ["/a/tree"]), \
                mock.patch.object(rr, "probe", probe), \
                mock.patch.object(rr.browser_owed, "passed_together", lambda *_a, **_k: FILES[:2]), \
                mock.patch.object(rr, "stylesheets_together", lambda *_a, **_k: {}), \
                mock.patch.object(rr, "unprobed", lambda *_a: []), \
                mock.patch.object(rr, "keep_timings", lambda *_a: None), \
                mock.patch.object(rr, "report", lambda outcomes: verdicts.update(
                    {o.path: o.verdict for o in outcomes}) or ""), \
                mock.patch.object(rr.reruns, "finish", lambda *_a, **_k: None), \
                mock.patch.object(rr.reruns, "owe_browser", lambda *_a: None), \
                mock.patch.object(rr.reruns, "noted", lambda _base, _head, outcome: outcome):
            rr.probe_all("base", "head", changes, 0, 1, 60, None, True, browser)
        return probed, verdicts

    def test_the_files_passed_together_are_green_and_only_the_rest_are_probed_alone(self):
        probed, verdicts = self.run_part(rr.BROWSER_ONLY)
        self.assertEqual(probed, [FILES[2]])
        self.assertEqual(verdicts, {FILES[0]: "GREEN", FILES[1]: "GREEN", FILES[2]: "RED_TEST"})

    def test_the_code_part_runs_no_browser_tier_together(self):
        probed, _ = self.run_part(rr.BROWSER_DEFERRED)
        self.assertEqual(sorted(probed), FILES[:3])


if __name__ == "__main__":
    unittest.main()
