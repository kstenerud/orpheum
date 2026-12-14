#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The files a revert-red probe found untested that still stand so at HEAD: named at a turn's
# ABOUTME: end and failed on by check-pr at its start, before any tier runs (D717 §1).
"""Says which files a probe of the batch found untested, and nothing has changed for since.

Of one check-pr run of 973 s about 440 s went on proving that two files had no test, known to
nobody until the run's end (research/check-pr-time-2026-12-14.md). The background probe had probed
both, minutes after their commits, and told no one. Each probe now keeps what it found
(revert_red_reruns.noted), and this reads it:

- the background probe, ending, leaves a note of them for the session (`--note`), and the Stop hook
  names the files that still stand at the turn's end, once for each list of them;
- check-pr runs it first and fails at once, where it failed at its end.

It can fail a file and never pass one: a file stands only while the probe's green holds at HEAD
(the probe ran at HEAD itself, or revert_red_known still holds its green, so nothing its runs read
has changed) and no trailer claims it. Anything else is left to revert-red, which probes every file
of the batch as before.

    python3 scripts/revert_red_untested.py [--base <commit>] [--head <commit>] [--note]
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS))

import check_revert_red as probes  # noqa: E402
import revert_red_known as known  # noqa: E402
import revert_red_reruns as reruns  # noqa: E402
from revert_red_parts import BROWSER_DEFERRED, BROWSER_INLINE, BROWSER_ONLY  # noqa: E402

# Where the background probe leaves what it found for the Stop hook (.claude/hooks/on_stop.py), under
# the working tree: the hook reads nothing of the probes' records itself.
NOTE = ".claude/.cache/untested-found"
ADVICE = ("Each needs a test that fails when its change is reverted, or the owner's word for a trailer "
          "that claims it; `make check-revert-red BASE=<base> ONLY=\"<path>...\"` probes one again.")


def _rev(ref: str) -> str:
    done = subprocess.run(["git", "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}"], capture_output=True,
                          text=True, check=False)
    return done.stdout.strip()


def implicit_base() -> str:
    """The batch's base as check-pr resolves it when given none; empty where there is none."""
    done = subprocess.run([sys.executable, str(SCRIPTS / "branch_base.py")], capture_output=True, text=True,
                          check=False)
    return _rev(done.stdout.strip()) if done.returncode == 0 and done.stdout.strip() else ""


def holds_at(root: str, base: str, head: str, path: str, found_at: str) -> bool:
    """Whether the green a probe found for path at found_at holds at head: the same commit, or a
    green revert_red_known keeps for its revert, which it gives only while nothing its runs read has
    changed."""
    if found_at == head:
        return True
    revert = known.revert_key(root, base, head, [path, *probes.companions(path)])
    seen = (known.known(root, head, revert, part) for part in (BROWSER_DEFERRED, BROWSER_INLINE, BROWSER_ONLY))
    return any(entry is not None and entry["verdict"] == "GREEN" for entry in seen)


def standing(base: str, head: str) -> dict[str, str]:
    """The files a probe against base found untested that still stand so at head, each with what
    its probe said."""
    found = reruns.untested(base)
    if not found:
        return {}
    root = probes.toplevel()
    changed = {change.path for change in probes.changed_sources(base, head)}
    still: dict[str, str] = {}
    for path, row in sorted(found.items()):
        if path not in changed or not probes.claims_behavior_change(probes.types_touching(base, head, path)):
            continue
        claim = probes.claimed(root, base, head, path)
        if claim is not None and claim.verdict == "CLAIMED":
            continue
        if holds_at(root, base, head, path, row.get("head", "")):
            still[path] = row.get("detail", "")
    return still


def said(still: dict[str, str]) -> str:
    """What is printed of the files that stand untested."""
    lines = [f"No test fails for {len(still)} file(s) of this batch when its change is reverted, as a probe "
             "found (revert-red, D717 §1):", *(f"  {path}  — {detail}" for path, detail in still.items()), ADVICE]
    return "\n".join(lines)


def leave_note(still: dict[str, str]) -> None:
    """Leaves the session the note of what stands untested, or takes it away when nothing does."""
    note = Path(probes.toplevel()) / NOTE
    if not still:
        note.unlink(missing_ok=True)
        return
    note.parent.mkdir(parents=True, exist_ok=True)
    note.write_text(said(still) + "\n", encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--note", action="store_true", help="leave the session a note of them and end 0 (the "
                    "background probe's)")
    ap.add_argument("--base", default="", help="the batch's base (default: as check-pr resolves it)")
    ap.add_argument("--head", default="HEAD")
    args = ap.parse_args()
    base = _rev(args.base) if args.base else implicit_base()
    head = _rev(args.head)
    if not base or not head:
        return 0  # no batch to speak of; revert-red says so in its own words
    still = standing(base, head)
    if args.note:
        leave_note(still)
        return 0
    if not still:
        return 0
    print(said(still))
    return 1


if __name__ == "__main__":
    sys.exit(main())
