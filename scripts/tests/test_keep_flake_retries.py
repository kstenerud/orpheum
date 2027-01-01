# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Runs the step naming a CI job's retried flakes (.github/actions/keep-flake-retries) as
# ABOUTME: GitHub runs it, bash with -e and pipefail, in a job that retried none and in one that did.
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

ACTION = Path(__file__).resolve().parents[2] / ".github" / "actions" / "keep-flake-retries" / "action.yml"


def naming_script() -> str:
    """The run block of the step whose id is flakes, its indentation taken off."""
    text = ACTION.read_text(encoding="utf-8")
    step = re.search(r"id: flakes\n(?:.*\n)*?\s+run: \|\n((?:\s{8}.*\n|\n)+)", text)
    assert step is not None, "no run block for the step named flakes"
    return "".join(line[8:] + "\n" for line in step.group(1).splitlines())


def named(flakes: list[str]) -> str:
    """What the step writes to GITHUB_OUTPUT in a tree holding these retried flakes' files."""
    with tempfile.TemporaryDirectory() as tree:
        if flakes:
            os.makedirs(Path(tree, ".dev", "flake-retries"))
            for name in flakes:
                Path(tree, ".dev", "flake-retries", name).write_text("x", encoding="utf-8")
        output = Path(tree, "github-output")
        subprocess.run(
            ["bash", "--noprofile", "--norc", "-e", "-o", "pipefail", "-c", naming_script()],
            cwd=tree, env={"PATH": os.environ["PATH"], "GITHUB_OUTPUT": str(output)}, check=True,
        )
        return output.read_text(encoding="utf-8")


class NameTheRetriedFlakes(unittest.TestCase):
    def test_a_job_that_retried_none_names_none_and_passes(self):
        self.assertEqual(named([]), "ids=\n")

    def test_a_job_that_retried_some_names_each_once(self):
        self.assertEqual(named(["F48-web.txt", "F2-web.txt", "F48-quick.txt"]), "ids=F2_F48\n")


if __name__ == "__main__":
    unittest.main()
