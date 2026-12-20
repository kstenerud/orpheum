#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Finds the commit-like hashes a text cites bare. A commit message or a document cites a
# ABOUTME: commit by its subject instead, since no hash outlives the sandbox.
"""The commit-like hashes a text cites bare.

A commit made in a yoloAI sandbox reaches the owner's repository through `git am`, which gives
it a new committer date and so a new hash, and a public copy rewritten by git-filter-repo
changes every hash again (agent-failures A64). A hash cited in a commit message or a document
is therefore wrong everywhere but where it was written. Cite the commit's subject, or the
decision it carries, instead.

Every commit-like token counts, whether it resolves here or not: a hash written in the sandbox
resolves there and nowhere else, so a check that asked the repository passed in the sandbox and
failed in CI (the owner, 2026-12-20). An upstream project's commit, which lasts, is named with its
project: by its URL, or as `project@hash`. A hex colour, a digest or a UUID is no commit at all.
"""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

# 7 to 40 hex digits, standing alone: not part of a word, a path, a URL, a colour (`#…`), an
# image tag (`name-1a2b3c4d`), a digest (`sha256:…`) or a larger hex run.
HASH_RE = re.compile(r"(?<![\w#/.:@-])([0-9a-f]{7,40})(?![\w-])")


def candidates(text: str) -> list[str]:
    """The tokens in text shaped like an abbreviated or full commit hash, in order, once each."""
    seen: dict[str, None] = {}
    for m in HASH_RE.finditer(text):
        token = m.group(1)
        # A run of digits alone is a number, and of letters alone a word.
        if re.search(r"\d", token) and re.search(r"[a-f]", token):
            seen.setdefault(token, None)
    return list(seen)


def problem(token: str) -> str:
    """What is wrong with citing token bare, and what to cite instead."""
    subject = subject_of(token)
    instead = f'its subject: "{subject}"' if subject else "its subject"
    return (f"cites commit {token} by its hash, which `yoloai apply` and any rewrite change; cite "
            f"{instead}, or name an upstream project's commit by its URL or as `project@{token}`")


def subject_of(token: str) -> str:
    """The subject of the commit token names here, to cite in its place; empty when it names none."""
    return subprocess.run(
        ["git", "log", "-1", "--format=%s", f"{token}^{{commit}}", "--"],
        capture_output=True, text=True, check=False,
    ).stdout.strip()


def hashes_allowed(root: Path) -> set[tuple[str, str]]:
    """The (path, token) pairs ``scripts/commit_hashes.allow`` under root lets stand, each line
    `<path> <token>`, a path of `*` for a word anywhere; none without the list, where every token
    then fails."""
    allow = root / "scripts" / "commit_hashes.allow"
    if not allow.exists():
        return set()
    pairs: set[tuple[str, str]] = set()
    for line in allow.read_text(encoding="utf-8").splitlines():
        line = line.split("#", 1)[0].strip()
        if line:
            path, token = line.split()
            pairs.add((path, token))
    return pairs


def words(root: Path) -> set[str]:
    """The tokens that only look like a hash, allowed anywhere (`* <token>`)."""
    return {token for path, token in hashes_allowed(root) if path == "*"}
