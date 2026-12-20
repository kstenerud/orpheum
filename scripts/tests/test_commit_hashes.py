# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for commit_hashes.py and the two gates that use it: a commit message or a
# ABOUTME: document citing a commit by a bare hash fails, here or not; other hex passes; and
# ABOUTME: a commit message naming its Claude Code session fails.
import contextlib
import os
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_docs as cd  # noqa: E402
import commit_hashes as ch  # noqa: E402
import lint_commits as lc  # noqa: E402
from gitrepo import git_repo  # noqa: E402

ENV = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t",
       "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@t"}


def short_hash() -> str:
    """HEAD's 8-digit hash, in the repository entered."""
    return subprocess.run(["git", "rev-parse", "--short=8", "HEAD"], capture_output=True, text=True,
                          check=True).stdout.strip()


@contextlib.contextmanager
def repo_with_a_commit():
    """A throwaway repository with one commit, entered; yields that commit's 8-digit hash."""
    root = git_repo({"a.txt": "a\n"})
    cwd = Path.cwd()
    try:
        os.chdir(root)
        subprocess.run(["git", "add", "-A"], check=True, env=ENV)
        subprocess.run(["git", "commit", "-qm", "feat(a): the first thing"], check=True, env=ENV)
        short = short_hash()
        # An all-digit hash reads as a number and one with no digit as a word (candidates), so the
        # commit is made again until its hash has both, else about one run in 40 fails.
        attempt = 0
        while short.isdigit() or not any(c.isdigit() for c in short):
            attempt += 1
            # A second later each time, so each attempt's hash differs.
            subprocess.run(["git", "commit", "-q", "--amend", "--no-edit"], check=True,
                           env={**ENV, "GIT_COMMITTER_DATE": f"{1_700_000_000 + attempt} +0000"})
            short = short_hash()
        yield short
    finally:
        os.chdir(cwd)
        shutil.rmtree(root)


class Candidates(unittest.TestCase):
    def test_a_lone_hash_is_a_candidate_and_other_hex_is_not(self):
        text = ("built at 1a2b3c4d (and `5e6f7a8b9`); colour #ffaa0080, image app-9cbe6f0d, "
                "digest sha256:0123abcd0123, the number 12345678, the word deadbeef, a URL "
                "https://x.org/c/0a1b2c3d, a UUID 0a1b2c3d-1111-2222-3333-444455556666")
        self.assertEqual(ch.candidates(text), ["1a2b3c4d", "5e6f7a8b9"])

    def test_an_upstream_commit_named_with_its_project_is_no_candidate(self):
        text = "fixed in jellyfin-ffmpeg@1a2b3c4d and https://github.com/x/y/commit/5e6f7a8b"
        self.assertEqual(ch.candidates(text), [])


class InARepository(unittest.TestCase):
    def test_the_commit_lint_refuses_a_cited_hash_and_names_the_subject(self):
        with repo_with_a_commit() as short:
            problems = lc.lint([lc.Commit("0" * 40, "docs: x", f"Fixes what {short} broke.")])
            self.assertEqual([p.rule for p in problems], ["commit-hash"])
            self.assertIn('"feat(a): the first thing"', problems[0].detail)

    def test_the_commit_lint_refuses_a_hash_that_names_no_commit_here(self):
        # One written in the sandbox and replayed by `yoloai apply` names nothing in CI (2026-12-20).
        with repo_with_a_commit():
            problems = lc.lint([lc.Commit("0" * 40, "docs: x", "Fixes what 1a2b3c4e broke.")])
            self.assertEqual([p.rule for p in problems], ["commit-hash"])
            self.assertIn("`project@1a2b3c4e`", problems[0].detail)
            self.assertEqual(lc.lint([lc.Commit("0" * 40, "docs: x", "Fixed upstream in hls.js@1a2b3c4e.")]), [])

    def test_the_commit_lint_lets_a_listed_word_stand(self):
        # `ed25519` is listed as `* ed25519` in scripts/commit_hashes.allow.
        self.assertEqual(lc.check_hashes(lc.Commit("0" * 40, "docs: x", "Keys are ed25519.")), [])

    def test_the_line_git_revert_writes_is_allowed(self):
        with repo_with_a_commit() as short:
            body = f"This reverts commit {short}.\n\nIt broke the scan."
            self.assertEqual(lc.lint([lc.Commit("0" * 40, 'Revert "feat(a): the first thing"', body)]), [])

    def test_a_document_citing_a_commit_by_hash_fails(self):
        with repo_with_a_commit() as short:
            files = {"docs/a.md": f"# A\n\nBuilt in {short}.\n", "docs/b.md": "# B\n\nUpstream at x@1a2b3c4e.\n"}
            errors = cd.cited_hash_errors(sorted(files), files, allowed=set())
            self.assertEqual(len(errors), 1, errors)
            self.assertTrue(errors[0].startswith(f"docs/a.md:3: cites commit {short}"), errors)
            self.assertIn('"feat(a): the first thing"', errors[0])

    def test_a_document_citing_a_hash_that_names_no_commit_here_fails(self):
        with repo_with_a_commit():
            files = {"docs/a.md": "# A\n\nBuilt in 1a2b3c4e.\n"}
            errors = cd.cited_hash_errors(sorted(files), files, allowed=set())
            self.assertEqual(len(errors), 1, errors)
            self.assertTrue(errors[0].startswith("docs/a.md:3: cites commit 1a2b3c4e"), errors)

    def test_an_allowed_token_stands_and_a_stale_entry_fails(self):
        files = {"docs/a.md": "# A\n\nOld at 1a2b3c4e, a key ed25519.\n"}
        allowed = {("docs/a.md", "1a2b3c4e"), ("*", "ed25519"), ("docs/gone.md", "5e6f7a8b")}
        errors = cd.cited_hash_errors(sorted(files), files, allowed=allowed)
        self.assertEqual(errors, ["scripts/commit_hashes.allow: docs/gone.md 5e6f7a8b is no longer in "
                                  "that file; remove the entry"])


class SessionLine(unittest.TestCase):
    def test_a_claude_session_line_is_refused_and_co_authored_by_is_not(self):
        body = "Why.\n\nCo-Authored-By: Claude <noreply@anthropic.com>"
        self.assertEqual(lc.check_session_line(lc.Commit("0" * 40, "docs: x", body)), [])
        problems = lc.check_session_line(
            lc.Commit("0" * 40, "docs: x", body + "\nClaude-Session: https://claude.ai/code/x"))
        self.assertEqual([p.rule for p in problems], ["session-line"])


if __name__ == "__main__":
    unittest.main()
