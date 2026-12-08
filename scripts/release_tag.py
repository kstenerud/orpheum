#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: A release's tag is made here alone, and refused unless check-pr closed the batch at this
# ABOUTME: commit and the cross-release test passed on this tree (lead.md §9; principles §17).
"""Make a release's tag, only when the commit has earned it.

A release is prepared in steps a person or an agent had to remember (docs/contributors/lead.md §9):
the batch closed by `make check-pr`, then `make test-cross-release`, then the tag. A step that must
happen gets a check, not a memory (principles §17; the owner, 2026-11-29), so the tag is made by
`make release-tag` and by nothing else:

* **`--passed "<releases>"`**, run by `make test-cross-release` when it passed, records the tree it
  ran on and the releases it paired with, in the repository's git folder. The tree, not the commit:
  a commit's name differs between clones, a tree's does not (agent-failures A105).
* **`--tag <version> --message-file <file>`** refuses unless the working tree is clean, the commit
  is the one check-pr last passed (`refs/orpheum/checked`, scripts/branch_base.py), the record
  names this commit's tree, and orpheum-connect's committed pin (its `ORPHEUM_PIN`) names this
  commit's `discovery/` tree: the release's discovery is packaged from that pin, and v0.8.22's
  packaging was refused on the owner's machine for a pin one commit old (2026-11-30). Then it
  makes the annotated tag, its message the file's with two last lines: which releases the
  cross-release test passed against, and the tree of orpheum-connect's commit it was tagged beside
  (`Connect: tree <hash>`). orpheum-ops's `make release` reads that line first and refuses until
  orpheum-connect's origin holds a commit of that tree, naming the step: v0.8.23's packaging was
  refused again, for commits made beside the tag and never pushed (the owner, 2026-12-02).
  Before those, a line says which parts of cache.db the release discards (`Cache: discards
  pictures`, or `Cache: kept`), read from the part headers of the cache's schema at this commit and
  at the release before it (D646): v0.8.35 remade every scrub-bar picture on production and no note
  said it would.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import branch_base

RECORD = "cross-release-passed.json"
VERSION = re.compile(r"^v\d+\.\d+\.\d+$")
CONNECT_DIR_VARIABLE = "ORPHEUM_CONNECT_DIR"
CONNECT_PIN = "ORPHEUM_PIN"
PINNED = "discovery"
CONNECT_LINE = "Connect: tree "
CACHE_SCHEMA = "internal/store/cache/schema.sql"
CACHE_LINE = "Cache: "
CACHE_PART = re.compile(r"^-- cache part ([a-z][a-z_]*) version (\d+)(?:, discarded with it: (.+))?$", re.M)
# The last schema versioned whole, which a build with parts adopts as every part at version 1 (D646).
CACHE_WHOLE = re.compile(r"^-- cache schema version (\d+)$", re.M)
CACHE_WHOLE_ADOPTED = "62"
# D649 §6: the raises of each kind of derived work, which the server embeds, and the line a release
# says each new one on.
RAISES = "internal/raises/raises.json"
REDOES_LINE = "Redoes: "


class Refused(Exception):
    """Why no tag is made."""


def _git(*args: str, text_in: str | None = None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["git", *args], capture_output=True, text=True, check=False, input=text_in)


def _out(*args: str) -> str:
    done = _git(*args)
    if done.returncode != 0:
        raise Refused(f"git {' '.join(args)}: {done.stderr.strip()}")
    return done.stdout.strip()


def record_path() -> Path:
    """Where the cross-release pass is recorded: the git folder every worktree shares."""
    return Path(_out("rev-parse", "--path-format=absolute", "--git-common-dir")) / RECORD


def changes() -> str:
    """What the working tree holds that HEAD does not, as git status prints it; empty when clean."""
    return _out("status", "--porcelain")


def record_pass(releases: list[str]) -> str:
    """Records that the cross-release test passed on HEAD's tree against releases; returns the tree."""
    if not releases:
        raise Refused("no release was paired with: nothing passed")
    dirty = changes()
    if dirty:
        raise Refused("the cross-release test ran on a tree that is not a commit's:\n" + dirty)
    tree = _out("rev-parse", "HEAD^{tree}")
    record_path().write_text(json.dumps({"tree": tree, "releases": releases}) + "\n")
    return tree


def passed_releases(tree: str) -> list[str]:
    """The releases the cross-release test passed against on tree; refuses when it did not."""
    again = "run `make test-cross-release` on this commit"
    try:
        record = json.loads(record_path().read_text())
    except FileNotFoundError:
        raise Refused(f"the cross-release test has not passed here: {again}") from None
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise Refused(f"the cross-release test's record cannot be read: {again}") from None
    releases = record.get("releases") if isinstance(record, dict) else None
    if not isinstance(releases, list) or not releases or not all(isinstance(r, str) for r in releases):
        raise Refused(f"the cross-release test's record names no release: {again}")
    if record.get("tree") != tree:
        raise Refused(f"the cross-release test passed on another tree, not this commit's: {again}")
    return releases


def connect_dir() -> Path:
    """orpheum-connect's checkout: beside this repository's, or where ORPHEUM_CONNECT_DIR says."""
    named = os.environ.get(CONNECT_DIR_VARIABLE)
    if named:
        return Path(named)
    git_dir = Path(_out("rev-parse", "--path-format=absolute", "--git-common-dir"))
    return git_dir.parent.parent / "orpheum-connect"


def require_connect_pins(tree: str) -> str:
    """Refuses unless orpheum-connect's HEAD pins tree, this commit's discovery/: the committed pin,
    since the owner takes commits out, not a working tree. Returns that HEAD's tree, which names
    the commit in every clone (agent-failures A105)."""
    connect = connect_dir()
    pin = _git("-C", str(connect), "show", f"HEAD:{CONNECT_PIN}")
    if pin.returncode != 0:
        raise Refused(f"orpheum-connect's pin cannot be read at {connect} ({CONNECT_DIR_VARIABLE} "
                      f"names another place): {pin.stderr.strip()}")
    pinned = dict(line.split(" ", 1) for line in pin.stdout.splitlines() if " " in line).get(PINNED)
    if pinned != tree:
        raise Refused(f"orpheum-connect pins another {PINNED}/ tree ({(pinned or 'none')[:12]}, not "
                      f"this commit's {tree[:12]}), so the release's discovery could not be packaged: "
                      f"in {connect}, `make pin`, and commit it")
    head = _git("-C", str(connect), "rev-parse", "HEAD^{tree}")
    if head.returncode != 0:
        raise Refused(f"orpheum-connect's commit cannot be read at {connect}: {head.stderr.strip()}")
    return head.stdout.strip()


def _cache_parts(commit: str) -> tuple[dict[str, str], dict[str, list[str]]] | None:
    """The cache's parts at a commit, each one's version and the parts discarded with it; None for
    a schema with no parts (or no schema)."""
    shown = _git("show", f"{commit}:{CACHE_SCHEMA}")
    headers = CACHE_PART.findall(shown.stdout) if shown.returncode == 0 else []
    if not headers:
        return None
    return ({name: version for name, version, _ in headers},
            {name: taken.split(", ") if taken else [] for name, _, taken in headers})


def cache_line(before: str | None) -> str:
    """What the release at HEAD does to a cache.db of the release at `before`: the parts it
    discards, as the core's open works them out. Nothing for a tree with no cache parts, or with no
    release before it."""
    now = _cache_parts("HEAD")
    if now is None or before is None:
        return ""
    versions, taken_with = now
    earlier = _cache_parts(before)
    if earlier is None:
        whole = CACHE_WHOLE.search(_git("show", f"{before}:{CACHE_SCHEMA}").stdout)
        if whole is None or whole.group(1) != CACHE_WHOLE_ADOPTED:
            return f"{CACHE_LINE}discards all of it\n"
        earlier_versions = dict.fromkeys(versions, "1")
    else:
        earlier_versions = earlier[0]
    discarded = [name for name, version in earlier_versions.items() if versions.get(name) != version]
    for name in discarded:  # grows as it is walked: a part taken may take others
        discarded += [other for other in taken_with.get(name, [])
                      if other in earlier_versions and other not in discarded]
    return f"{CACHE_LINE}{'discards ' + ', '.join(sorted(discarded)) if discarded else 'kept'}\n"


def _raises(commit: str) -> dict[str, dict] | None:
    """Each kind of derived work's raises at a commit, by kind; None where the commit has none."""
    shown = _git("show", f"{commit}:{RAISES}")
    if shown.returncode != 0:
        return None
    return json.loads(shown.stdout)["kinds"]


def _concerned(raise_: dict) -> str:
    """Which files a raise makes the work of again, in words."""
    concerns = raise_.get("concerns") or []
    if not concerns:
        return "every file"
    return "; or ".join(
        "files whose " + " and whose ".join(f"{name} is {' or '.join(values)}"
                                            for name, values in sorted(concern["facts"].items()))
        for concern in concerns)


def redoes_lines(before: str | None) -> str:
    """What the release at HEAD makes again of a library the release at `before` served: a line
    for each raise newer than that release's newest of its kind, saying what, for which files and
    why; one line saying nothing where there is none. Nothing for a tree with no raises, or with no
    release before it that had them: a kind's work a release first counts is not made again."""
    now = _raises("HEAD")
    earlier = _raises(before) if before is not None else None
    if now is None or earlier is None:
        return ""
    lines = []
    for kind, work in now.items():
        if kind not in earlier:
            continue
        had = max(raise_["version"] for raise_ in earlier[kind]["raises"])
        lines += [f"{REDOES_LINE}{work['what']} (to version {raise_['version']}), for "
                  f"{_concerned(raise_)}: {raise_['why']}\n"
                  for raise_ in work["raises"] if raise_["version"] > had]
    return "".join(lines) or f"{REDOES_LINE}nothing\n"


def release_before() -> str | None:
    """The latest release's tag reachable from HEAD, or None."""
    described = _git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", "HEAD")
    return described.stdout.strip() if described.returncode == 0 else None


def tag(version: str, message: str) -> str:
    """Makes the release's annotated tag on HEAD, or refuses, saying which step is missing."""
    if not VERSION.match(version):
        raise Refused(f"{version} is not a release's version: v<major>.<minor>.<patch>")
    if _git("rev-parse", "--verify", "--quiet", f"refs/tags/{version}").returncode == 0:
        raise Refused(f"{version} is already a tag")
    if not message.strip():
        raise Refused("the tag's message is empty: it is the batch's summary")
    dirty = changes()
    if dirty:
        raise Refused("the working tree holds what no commit does:\n" + dirty)
    head = _out("rev-parse", "HEAD")
    if branch_base.commit_of(branch_base.CHECKED_REF) != head:
        raise Refused("check-pr has not passed at this commit, so the batch is not closed: run "
                      "`make check-pr`")
    releases = passed_releases(_out("rev-parse", "HEAD^{tree}"))
    connect_tree = require_connect_pins(_out("rev-parse", f"HEAD:{PINNED}"))
    before = release_before()
    whole = (f"{message.strip()}\n\n{cache_line(before)}{redoes_lines(before)}"
             f"Cross-release: passed against {' '.join(releases)}\n"
             f"{CONNECT_LINE}{connect_tree}\n")
    done = _git("tag", "-a", version, "-F", "-", "--cleanup=verbatim", text_in=whole)
    if done.returncode != 0:
        raise Refused(f"git tag: {done.stderr.strip()}")
    return whole


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--passed", metavar="RELEASES", help="record the cross-release test's pass")
    parser.add_argument("--tag", metavar="VERSION", help="make the release's tag")
    parser.add_argument("--message-file", type=Path, help="the tag's message, the batch's summary")
    args = parser.parse_args(argv)
    try:
        if args.passed is not None:
            tree = record_pass(args.passed.split())
            print(f"release_tag: the cross-release test's pass is recorded for tree {tree[:12]}")
            return 0
        if args.tag is None or args.message_file is None:
            parser.error("give --passed, or --tag with --message-file")
        tag(args.tag, args.message_file.read_text())
        print(f"release_tag: {args.tag} is tagged")
        return 0
    except (Refused, OSError) as refusal:
        print(f"release_tag: refused: {refusal}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
