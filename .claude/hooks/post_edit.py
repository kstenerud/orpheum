#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: PostToolUse hook for file edits: formats the file with the gate's formatters, and records that
# ABOUTME: the tree changed, so the Stop hook runs the gate — the whole of it for code, the docs gate for docs;
# ABOUTME: and says so at once when the file nears the lint's cap on a file's lines.
from __future__ import annotations

import json
import sys
from pathlib import Path

import hooklib
from documentation_only import is_documentation
from format_files import format_files
from gate_paths import relative


# The lints' caps on a file's lines: eslint's max-lines (web/eslint.config.js), every line counted, and
# revive's file-length-limit (.golangci.yml), blank and comment lines not. A file at WARN_AT or more is
# said at its edit, not found by the gate a commit's whole spot later (the owner, 2026-12-31).
LINE_CAP = 800
WARN_AT = 780


def counted_lines(rel: str, text: str) -> int | None:
    """The lines a lint counts against LINE_CAP; None for a file no cap applies to."""
    lines = text.splitlines()
    if rel.startswith("web/") and rel.endswith((".ts", ".tsx")) and "/node_modules/" not in rel:
        return len(lines)
    if rel.endswith(".go"):
        # Line comments and blank lines; a block comment's lines count, so this errs high, never low.
        return sum(1 for line in lines if line.strip() and not line.strip().startswith("//"))
    return None


def nearing_the_cap(rel: str, path: Path) -> str | None:
    """What to tell the editor of a file at WARN_AT lines or more, else None."""
    try:
        count = counted_lines(rel, path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError):
        return None
    if count is None or count < WARN_AT:
        return None
    lint = "eslint's max-lines" if rel.startswith("web/") else "revive's file-length-limit"
    where = "over" if count > LINE_CAP else "at or near"
    return (f"{rel}: {count} lines, {where} the cap of {LINE_CAP} that {lint} sets; the gate fails past it. "
            "Split the file, or move what grows to a file of its own, before it does.")


def main() -> None:
    event = hooklib.read_event()
    tool_input = event.get("tool_input") or {}
    path = tool_input.get("file_path") or tool_input.get("notebook_path") or ""
    if not path:
        return
    # The checkout the file is in, whose gate is owed: ROOT, or an agent's worktree (hooklib.root_of).
    root = hooklib.root_of(path)
    rel = relative(str(path), root)
    if rel is None or rel.startswith((".git/", ".claude/.cache/")):
        return
    # A formatting slip is fixed where it is made, not found by the gate after (the owner, 2026-10-20).
    format_files([rel], root)
    pending = root / ".claude" / ".cache"
    pending.mkdir(parents=True, exist_ok=True)
    kind = "docs" if is_documentation(rel) else "code"
    (pending / f"check-pending-{kind}").touch()
    if (said := nearing_the_cap(rel, root / rel)) is not None:
        json.dump({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": said}}, sys.stdout)


if __name__ == "__main__":
    main()
