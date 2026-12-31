#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The morning look at CI (D907 §5): the flakes main's runs retried since the last look go into
# ABOUTME: the register as occurrences, and its failed runs are listed; once a day, two requests.
"""A flake CI retried passes its run, so nobody reads its log; its evidence would be lost but for this.

CI keeps each run's retried flakes as an artifact named for them (`.github/actions/keep-flake-retries`,
`flake-retries-<job>-F48_F2`), and this reads them by their names alone, from one listing of the
repository's artifacts, with main's failed runs from one listing of its runs: two unsigned requests a
day, within the 60 an hour api.github.com allows an address, which the owner's own use shares (the
owner, 2026-11-30: "Nothing should cycle that checks this github API"). Then:

- each retried flake gets an occurrence in its entry of docs/contributors/flakes.md, with its run's
  address, where its failure is kept;
- each failed run of main is listed with its address, to be read and its failure registered or fixed.

    ci_evidence.py look     the look, unless today's is made; it prints what it found
    ci_evidence.py show     what a session start says: the look owed, when the last was before today

The last look's time is kept under the git directory, so a look reads only what came after it.
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import re
import subprocess
import sys
import urllib.request
from collections.abc import Callable
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import flake_retry  # noqa: E402

API = "https://api.github.com"
ARTIFACT = re.compile(r"^flake-retries-(?P<job>[a-z0-9-]+?)-(?P<flakes>F\d+(?:_F\d+)*)$")
# The day it is, in place of the clock's: the tests' own day (as .claude/hooks/on_session_start.py).
TODAY_VARIABLE = "ORPHEUM_TODAY"

Fetch = Callable[[str], dict]


def fetch(url: str) -> dict:
    """One unsigned GET of api.github.com, its JSON."""
    request = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json",
                                                   "User-Agent": "orpheum-ci-evidence"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def repository() -> str:
    """owner/name of origin, on GitHub."""
    url = subprocess.run(["git", "remote", "get-url", "origin"], capture_output=True, text=True, check=False,
                         cwd=flake_retry.ROOT).stdout.strip()
    found = re.search(r"github\.com[:/](?P<slug>[^/]+/[^/]+?)(?:\.git)?$", url)
    if found is None:
        raise SystemExit(f"ci_evidence: origin is not on GitHub: {url or 'no origin'}")
    return found.group("slug")


def stamp() -> Path:
    return flake_retry.common_dir() / "gate-logs" / "ci-evidence-looked"


def last_look(path: Path) -> datetime.datetime | None:
    try:
        return datetime.datetime.fromisoformat(path.read_text().strip())
    except (OSError, ValueError):
        return None


def today() -> datetime.date:
    named = os.environ.get(TODAY_VARIABLE)
    return datetime.date.fromisoformat(named) if named else datetime.datetime.now(datetime.UTC).date()


def when(text: str) -> datetime.datetime:
    return datetime.datetime.fromisoformat(text.replace("Z", "+00:00"))


def retried_since(artifacts: dict, since: datetime.datetime | None) -> list[dict]:
    """The flakes main's runs retried since the look before, from the artifacts' names: each with
    its flake, its job, its run's address and when."""
    found = []
    for artifact in artifacts.get("artifacts", []):
        named = ARTIFACT.match(artifact.get("name", ""))
        run = artifact.get("workflow_run") or {}
        if named is None or run.get("head_branch") != "main" or (since and when(artifact["created_at"]) <= since):
            continue
        for flake in named.group("flakes").split("_"):
            found.append({"flake": flake, "job": named.group("job"), "at": when(artifact["created_at"]),
                          "run": run.get("id")})
    return sorted(found, key=lambda each: each["at"])


def failed_since(runs: dict, since: datetime.datetime | None) -> list[dict]:
    """main's CI runs that failed since the look before."""
    return [run for run in runs.get("workflow_runs", [])
            if run.get("conclusion") == "failure" and not (since and when(run["created_at"]) <= since)]


def occurrence(retry: dict, slug: str) -> str:
    return (f"- {retry['at']:%Y-%m-%d %H:%M} UTC, CI's `{retry['job']}` job on main, "
            f"https://github.com/{slug}/actions/runs/{retry['run']}: failed and passed on its one retry "
            "(D907); its failure is in the run's `flake-retries` artifact and log.")


def look(get: Fetch, slug: str, register: Path, kept: Path, now: datetime.datetime) -> str:
    """The look: the register given the retried flakes' occurrences, the look's time kept; what it found."""
    since = last_look(kept)
    artifacts = get(f"{API}/repos/{slug}/actions/artifacts?per_page=100")
    runs = get(f"{API}/repos/{slug}/actions/runs?branch=main&per_page=50")
    retried, failed = retried_since(artifacts, since), failed_since(runs, since)
    text = register.read_text(encoding="utf-8")
    for retry in retried:
        text = flake_retry.add_occurrence(text, retry["flake"], occurrence(retry, slug))
    register.write_text(text, encoding="utf-8")
    kept.parent.mkdir(parents=True, exist_ok=True)
    kept.write_text(now.isoformat() + "\n")
    said = [f"ci-evidence: since {since:%Y-%m-%d %H:%M} UTC" if since else "ci-evidence: since CI's oldest kept"]
    said += [f"  {retry['flake']} retried in `{retry['job']}`, run {retry['run']}: added to its entry"
             for retry in retried] or ["  no flake retried"]
    said += [f"  main's run failed: {run.get('html_url')} ({run.get('display_title', '')[:80]}): read it and "
             "register or fix what failed" for run in failed] or ["  no run of main failed"]
    return "\n".join(said)


def owed(kept: Path, register: Path) -> str | None:
    """What a session start says when the last look was before today."""
    if not register.is_file():
        return None  # no register here: nothing to look for
    since = last_look(kept)
    if since is not None and since.date() >= today():
        return None
    return ("The morning CI look is owed (D907 §5): run `python3 scripts/ci_evidence.py look`, add what it "
            "lists to the register's entries, and say it in the morning note."
            + (f" The last was {since:%Y-%m-%d}." if since else ""))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("action", choices=["look", "show"])
    arguments = parser.parse_args(argv)
    kept, register = stamp(), flake_retry.register_path()
    if arguments.action == "show":
        said = owed(kept, register)
        if said:
            print(said)
        return 0
    since = last_look(kept)
    if since is not None and since.date() >= today():
        print(f"ci-evidence: today's look is made ({since:%H:%M} UTC); the next is tomorrow's")
        return 0
    print(look(fetch, repository(), register, kept, datetime.datetime.now(datetime.UTC)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
