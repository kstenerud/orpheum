# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for check-pr's own tree: it runs on HEAD however the working tree is edited, holds the
# ABOUTME: lock the hooks read while it runs, and lets it go when it ends.
import fcntl
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_pr_snapshot  # noqa: E402
from gitrepo import Repo  # noqa: E402

# The make target a test runs in check-pr's tree: where it ran, what it read, and what the hooks'
# question about the working tree (SOURCE) answered while it ran.
PROBE = (
    "probe:\n"
    "\t@echo \"tree=$$ORPHEUM_CHECK_PR_TREE\"; echo \"film=$$(cat film.txt)\"; "
    f"python3 -c 'import sys; sys.path.insert(0, \"{SCRIPTS}\"); import check_pr_snapshot, pathlib; "
    "print(\"running=\" + str(check_pr_snapshot.running(pathlib.Path(\"$(SOURCE)\"))))'\n"
)


class WhatItSharesWithTheWorkingTree(unittest.TestCase):
    def test_a_map_made_in_its_tree_is_the_working_trees_and_a_folder_in_the_links_place_becomes_the_link(self):
        # 2026-11-28: the browser tier's run removed the map's link, so the map stayed in check-pr's tree.
        with tempfile.TemporaryDirectory() as root:
            source, tree = Path(root) / "source", Path(root) / "tree"
            (source / ".dev/browser-map").mkdir(parents=True)
            (tree / ".dev/browser-map").mkdir(parents=True)
            (tree / ".dev/browser-map/complete").write_text("an older run's\n")
            check_pr_snapshot.link_shared(source, tree)
            self.assertTrue((tree / ".dev/browser-map").is_symlink())
            # The browser tier's recipe that puts a new map in place, as the Makefile has it, run in the tree.
            recipe = re.search(r"(find \$\(BROWSER_MAP_DIR\)/ -mindepth 1 -delete && \\\n\s*find \"\$\$next\".*?\{\} \+)",
                               (SCRIPTS.parent / "Makefile").read_text())
            self.assertIsNotNone(recipe, "the Makefile's recipe for a new browser map was not found")
            (source / ".dev/browser-map/stale.json").write_text("{}")
            (tree / ".dev/browser-map.next").mkdir()
            (tree / ".dev/browser-map.next/complete").write_text("abc\n")
            (tree / ".dev/browser-map.next/test.json").write_text("{}")
            script = recipe.group(1).replace("\\\n", " ").replace("$(BROWSER_MAP_DIR)", ".dev/browser-map")
            subprocess.run(script.replace("$$next", ".dev/browser-map.next"), shell=True, cwd=tree, check=True)
            self.assertTrue((tree / ".dev/browser-map").is_symlink())
            self.assertEqual(sorted(p.name for p in (source / ".dev/browser-map").iterdir()), ["complete", "test.json"])
            self.assertEqual((source / ".dev/browser-map/complete").read_text(), "abc\n")


class ItsOwnTree(unittest.TestCase):
    def test_it_checks_head_in_its_own_tree_holding_the_lock_and_the_working_tree_stays_editable(self):
        repo = Repo({"Makefile": PROBE, "film.txt": "committed\n", ".gitignore": ".tools/\n"})
        head = repo.commit("a film")
        repo.write({"film.txt": "edited, not committed\n", ".tools/bin/ffmpeg": "fetched\n"})
        done = subprocess.run(
            [sys.executable, str(SCRIPTS / "check_pr_snapshot.py"), "probe", f"SOURCE={repo.root}"],
            cwd=repo.root, capture_output=True, text=True, check=True,
        )
        tree = repo.root / ".git" / "check-pr" / "tree"
        self.assertIn(f"tree={tree}", done.stdout)
        # HEAD's file, not the edit made beside it.
        self.assertIn("film=committed", done.stdout)
        self.assertIn(f"'head': '{head}'", done.stdout)
        self.assertEqual((tree / ".tools").resolve(), (repo.root / ".tools").resolve())
        # Every suite's timings, written in its tree, are kept where the working tree reads them.
        self.assertEqual((tree / ".dev" / "test-timings").resolve(), (repo.root / ".dev" / "test-timings").resolve())
        # The browser map too, though the working tree had none (a sandbox remade): the map its full
        # tier makes is the one make check reads.
        self.assertEqual((tree / ".dev" / "browser-map").resolve(), (repo.root / ".dev" / "browser-map").resolve())
        # Ended, it holds nothing: the hooks let tests run again.
        self.assertIsNone(check_pr_snapshot.running(repo.root))
        # The working tree's edit is untouched.
        self.assertEqual((repo.root / "film.txt").read_text(), "edited, not committed\n")

    def test_its_trees_set_up_is_a_step_of_the_runs_clock_where_a_quiet_gate_keeps_one(self):
        """D717 §3: the time before check-pr's first step was in no record."""
        repo = Repo({"Makefile": PROBE, "film.txt": "committed\n"})
        repo.commit("a film")
        clock = repo.root / ".git" / "clock"
        command = [sys.executable, str(SCRIPTS / "check_pr_snapshot.py"), "probe", f"SOURCE={repo.root}"]
        quiet = {k: v for k, v in os.environ.items() if k not in ("STEP_CLOCK", "STEP_CLOCK_STEP")}
        subprocess.run(command, cwd=repo.root, capture_output=True, text=True, check=True,
                       env=quiet | {"STEP_CLOCK": str(clock), "STEP_CLOCK_STEP": "check-pr-verbose"})
        target, began, ended, code, _level, parent = clock.read_text().splitlines()[0].split("\t")
        self.assertEqual((target, code, parent), ("check-pr-opening-own-tree", "0", "check-pr-verbose"))
        self.assertGreater(float(ended), float(began))
        # Outside a quiet gate there is no clock, and nothing is written.
        clock.unlink()
        subprocess.run(command, cwd=repo.root, capture_output=True, text=True, check=True, env=quiet)
        self.assertFalse(clock.exists())

    def test_a_held_lock_is_a_run_except_in_a_tree_kept_in_the_git_directory(self):
        repo = Repo({"film.txt": "x\n"})
        repo.commit("a film")
        self.assertIsNone(check_pr_snapshot.running(repo.root))
        folder = repo.root / ".git" / "check-pr"
        folder.mkdir()
        (folder / "running").write_text(json.dumps({"head": "abc", "target": "check-pr-verbose"}))
        with open(folder / "lock", "a", encoding="utf-8") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            self.assertEqual(check_pr_snapshot.running(repo.root),
                             {"head": "abc", "target": "check-pr-verbose"})
            # check-pr's own tree and revert-red's probes are the gate at work, never refused.
            kept = repo.root / ".git" / "revert-red" / "wt-0"
            repo.git("worktree", "add", "--detach", str(kept), "HEAD")
            self.assertIsNone(check_pr_snapshot.running(kept))
        self.assertIsNone(check_pr_snapshot.running(repo.root))


class TheMakefileHandsItOver(unittest.TestCase):
    # Read, never run: make runs a recipe line naming $(MAKE) even under -n, and this one runs check-pr.
    MAKEFILE = (SCRIPTS.parent / "Makefile").read_text()

    def test_check_pr_and_its_rerun_hand_themselves_to_their_own_tree(self):
        for target in ("check-pr-verbose", "check-pr-failed"):
            recipe = re.search(rf"^{target}:.*\n\t(.*)", self.MAKEFILE, re.M)
            self.assertIsNotNone(recipe, target)
            self.assertIn(f"$(CHECK_PR_IN_ITS_TREE) {target} BASE=", recipe.group(1), target)

    def test_what_check_pr_runs_before_its_first_step_is_each_timed_under_its_own_name(self):
        """D717 §3: 51 s of a run before its first step were one line to the clock."""
        recipe = self.MAKEFILE.split("\ncheck-pr-verbose:", 1)[1].split("\n\n", 1)[0]
        opening = recipe.split("check_pr_steps.py start", 1)[0]
        ran = re.findall(r"scripts/(\w+)\.py", opening.split("documentation_only.py", 1)[1])
        self.assertEqual(ran, ["revert_red_untested", "disk_guard", "check_vulns", "check_base_packages_age",
                               "tree_state"])
        timed = re.findall(r"\$\(PR_OPENING\) (check-pr-opening-[\w-]+) -c '\$\(PYTHON\) scripts/(\w+)\.py", opening)
        self.assertEqual([script for _, script in timed], ran, "each of them runs through the clock")
        self.assertEqual(len({name for name, _ in timed}), len(ran), "under a name of its own")

    def test_check_pr_fails_on_a_file_a_probe_found_untested_before_any_step_runs(self):
        """D717 §1: 440 s of a run went on proving two files untested, which a probe had found."""
        recipe = self.MAKEFILE.split("\ncheck-pr-verbose:", 1)[1].split("\n\n", 1)[0]
        first = recipe.split("documentation_only.py", 1)[1].split("scripts/disk_guard.py", 1)[0]
        self.assertIn("""check-pr-opening-untested -c '$(PYTHON) scripts/revert_red_untested.py --base "$$1"' - "$$base";""",
                      first, "the first thing a run of code does, on the run's own base, ending the recipe on its failure")

    def test_the_clock_called_as_a_command_times_it_under_its_name_and_hands_it_its_argument(self):
        with tempfile.TemporaryDirectory() as folder:
            clock = Path(folder) / "clock"
            done = subprocess.run([str(SCRIPTS / "step_clock.sh"), "check-pr-opening-tree-state", "-c",
                                   'echo "saved $1"; exit 3', "-", "a state"], capture_output=True, text=True,
                                  check=False, env={"PATH": os.environ["PATH"], "STEP_CLOCK": str(clock)})
            self.assertEqual((done.returncode, done.stdout), (3, "saved a state\n"))
            self.assertEqual(clock.read_text().split("\t")[0::3][:2], ["check-pr-opening-tree-state", "3"])

    def test_the_hand_over_runs_outside_its_tree_and_not_inside_under_makes_shell_flags(self):
        defined = re.search(r"^CHECK_PR_IN_ITS_TREE = (.*)$", self.MAKEFILE, re.M)
        self.assertIsNotNone(defined)
        line = defined.group(1).replace("$$", "$").replace("$(PYTHON)", "echo") + " handed; fi; echo stayed"
        environment = {"PATH": os.environ["PATH"]}
        outside = subprocess.run(["bash", "-eu", "-o", "pipefail", "-c", line], env=environment,
                                 capture_output=True, text=True, check=False)
        self.assertEqual((outside.returncode, outside.stdout), (0, "scripts/check_pr_snapshot.py handed\n"),
                         outside.stderr)
        inside = subprocess.run(["bash", "-eu", "-o", "pipefail", "-c", line],
                                env=environment | {"ORPHEUM_CHECK_PR_TREE": "/tree"},
                                capture_output=True, text=True, check=False)
        self.assertEqual((inside.returncode, inside.stdout), (0, "stayed\n"), inside.stderr)


if __name__ == "__main__":
    unittest.main()
