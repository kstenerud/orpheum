#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The technical sweep's counts (D918): for each debt kind held by a count, how many cases the
# ABOUTME: tree has now against the last sweep's, and the fixes per area and per kind since a base.
"""Counts the cases of the debt kinds held by a count (docs/contributors/debt-kinds.md, rung 2 of its
ratchet), and compares them with the last sweep's, kept in COUNTS. A rising count is a finding, whoever
raised it; a falling one is a case closed. A count that becomes a gate leaves this script.

    python3 scripts/sweep_counts.py                # the counts and their change since the last sweep
    python3 scripts/sweep_counts.py --since <ref>  # and the fix and refactor commits since ref
    python3 scripts/sweep_counts.py --write        # keep these counts as the last sweep's

A count is a grep, not a parse: it finds candidates for a reader, and its worth is its trend.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

from check_source import FAIL_LINES, WARN_LINES, is_generated, is_source, tracked_files
from debt_kinds import DOC, NONE, kinds_of

ROOT = Path(__file__).resolve().parent.parent
COUNTS = "docs/contributors/design/research/sweep-counts.json"
DEBT_KIND_RE = re.compile(r"^Debt-Kind:\s*(.*?)\s*$", re.MULTILINE)


@dataclass(frozen=True)
class Count:
    key: str
    kind: str
    what: str
    # Which tracked files it reads, and the pattern a line matches to be a case.
    files: re.Pattern[str]
    line: re.Pattern[str]


WEB_CODE = re.compile(r"^web/(apps|packages)/.*(?<!\.test)(?<!\.spec)\.tsx?$")
GO_CODE = re.compile(r"^(cmd|internal|pkg)/.*(?<!_test)\.go$")

COUNTS_KEPT: tuple[Count, ...] = (
    Count("web-direct-focus", "K7", "direct .focus() calls in the web", WEB_CODE, re.compile(r"\.focus\(")),
    Count("web-browser-storage", "K7", "browserStorage() calls in the web", WEB_CODE,
          re.compile(r"\bbrowserStorage\(")),
    Count("web-swallowed-catch", "K19", "empty catch blocks and .catch(() => …) in the web", WEB_CODE,
          re.compile(r"catch\s*(\([^)]*\))?\s*\{\s*\}|\.catch\(\s*\(\)\s*=>")),
    Count("web-intervals", "K10", "setInterval calls in the web", WEB_CODE, re.compile(r"\bsetInterval\(")),
    Count("go-tickers", "K10", "tickers in Go", GO_CODE, re.compile(r"\btime\.(NewTicker|Tick)\(")),
    Count("go-read-all", "K20", "io.ReadAll calls in Go", GO_CODE, re.compile(r"\bio\.ReadAll\(")),
    Count("go-exec-no-context", "K20", "exec.Command calls without a context in Go", GO_CODE,
          re.compile(r"\bexec\.Command\(")),
    # Not "compat": the protocol's compatibility answer is a mechanism, not a shim.
    Count("legacy-names", "K12", "legacy and deprecated marks in code", re.compile(f"{WEB_CODE.pattern}|{GO_CODE.pattern}"),
          re.compile(r"(?i)\w*legacy\w*|@deprecated|\bDeprecated:")),
    # A reader promised to go after a release; each is a finding once that release has shipped.
    Count("expiring-readers", "K12", "readers marked to go after a release", re.compile(f"{WEB_CODE.pattern}|{GO_CODE.pattern}"),
          re.compile(r"(?i)(goes|removed) after (one|a|the next) release")),
    Count("go-http-clients", "K20", "http.Clients built in Go: each asks what bounds a call", GO_CODE,
          re.compile(r"&http\.Client\{")),
)


def source_lines(path: Path) -> list[str]:
    try:
        return path.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeDecodeError):
        return []


def count(root: Path, files: list[str]) -> dict[str, int]:
    """Each count's cases in files; files near and over the size ceiling; the views the allowlist keeps."""
    found = Counter({c.key: 0 for c in COUNTS_KEPT})
    near = over = 0
    for path in files:
        lines = source_lines(root / path)
        for c in COUNTS_KEPT:
            if c.files.match(path):
                found[c.key] += sum(1 for line in lines if c.line.search(line))
        if is_source(path) and not is_generated("\n".join(lines[:5])):
            near += WARN_LINES < len(lines) <= FAIL_LINES
            over += len(lines) > FAIL_LINES
    found["files-near-size-ceiling"] = near
    found["files-over-size-ceiling"] = over
    allow = source_lines(root / "scripts/views.allow")
    found["views-allowed-to-act"] = sum(1 for line in allow if line.strip() and not line.startswith("#"))
    return dict(found)


WHAT = {c.key: (c.kind, c.what) for c in COUNTS_KEPT} | {
    "files-near-size-ceiling": ("K27", f"source files over {WARN_LINES} lines"),
    "files-over-size-ceiling": ("K27", f"source files over {FAIL_LINES} lines (allowlisted)"),
    "views-allowed-to-act": ("K14", "views scripts/views.allow lets act"),
}


def report(now: dict[str, int], last: dict[str, int] | None) -> str:
    rows = ["| Kind | Count | Now | Last sweep | Change |", "| --- | --- | ---: | ---: | ---: |"]
    for key, value in now.items():
        kind, what = WHAT.get(key, ("?", key))
        before = None if last is None else last.get(key)
        change = "" if before is None else f"{value - before:+d}"
        rows.append(f"| {kind} | {what} | {value} | {'—' if before is None else before} | {change} |")
    return "\n".join(rows)


def commits_since(root: Path, base: str) -> list[tuple[str, str, list[str]]]:
    """The fix and refactor commits since base: subject, body and files."""
    sep, rec = "\x1f", "\x1e"
    out = subprocess.run(["git", "log", "--no-merges", f"--format={rec}%s{sep}%b{sep}", "--name-only",
                          f"{base}..HEAD"], cwd=root, capture_output=True, text=True, check=True).stdout
    commits = []
    for chunk in out.split(rec)[1:]:
        subject, body, files = (chunk.split(sep) + ["", ""])[:3]
        if re.match(r"^(fix|refactor)(\(|!|:)", subject):
            commits.append((subject, body, [f for f in files.splitlines() if f]))
    return commits


def area(path: str) -> str:
    parts = path.split("/")
    return "/".join(parts[:3] if parts[0] in ("web", "internal", "docs") else parts[:2])


def history(commits: list[tuple[str, str, list[str]]], known: frozenset[str]) -> str:
    """Fixes per area, the hot spots a sweep reads first; and the kinds their trailers name."""
    areas: Counter[str] = Counter()
    kinds: Counter[str] = Counter()
    for _, body, files in commits:
        areas.update({area(f) for f in files if not f.startswith("docs/")})
        named = [k.strip("` ") for line in DEBT_KIND_RE.findall(body) for k in line.split(",") if k.strip()]
        kinds.update(named or ["(no trailer)"])
    out = [f"{len(commits)} fix and refactor commit(s).", "", "| Area | Commits |", "| --- | ---: |"]
    out += [f"| `{a}` | {n} |" for a, n in areas.most_common(15)]
    out += ["", "| Debt kind | Commits |", "| --- | ---: |"]
    out += [f"| {k}{'' if k in known or k in (NONE, '(no trailer)') else ' (no card)'} | {n} |"
            for k, n in kinds.most_common()]
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--since", help="also list the fix and refactor commits since this ref, by area and kind")
    ap.add_argument("--write", action="store_true", help=f"keep these counts as the last sweep's ({COUNTS})")
    args = ap.parse_args(argv)
    now = count(ROOT, tracked_files(ROOT))
    kept = ROOT / COUNTS
    last = json.loads(kept.read_text(encoding="utf-8")) if kept.is_file() else None
    print(report(now, last))
    if args.since:
        known = kinds_of((ROOT / DOC).read_text(encoding="utf-8"))
        print()
        print(history(commits_since(ROOT, args.since), known))
    if args.write:
        kept.write_text(json.dumps(now, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
