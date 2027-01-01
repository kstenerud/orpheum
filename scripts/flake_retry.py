#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Retries a failed test once, alone, when its own failure shows a flake the register lists,
# ABOUTME: and keeps the occurrence as evidence; any other failure fails the run as before (D907).
"""A known flake no longer takes a whole run down (D907, amending D765 §4).

A test runner's run that failed is looked at test by test, from the record its run wrote
(`.dev/test-timings/`, with each failed test's own failure text): Go's (go_test_timings.py), vitest's
(web/e2e/vitest-timings.ts, through web_tests.py) and Playwright's (web/e2e/timings.ts, through
`playwright` here). The run is retried only when all of these hold:

1. every test that failed shows, in its own failure text, the **Seen as** string of an entry of the
   register (docs/contributors/flakes.md, known_flakes.register);
2. nothing failed outside a test: no unhandled error, no file that would not load, no Go package that
   panicked, timed out or would not build, no Playwright run stopped early (`--max-failures`);
3. this gate run has retried fewer than MAX_PER_RUN tests (counted across its steps by the run id the
   Makefile exports, ORPHEUM_GATE_RUN);
4. it is no revert-red probe's run (ORPHEUM_NO_FLAKE_RETRY, set by revert_red_run.py): a retry never
   counts as a pass for a reverted change.

Then each such test is run once more, alone; a second failure fails the run. A retried pass must show
the test itself passing in its retry's record: a filter that matched nothing would pass vacuously.
The run then ends green, prints each flake's id and its failure (a `flake-retry:` line, which a
passing gate shows), and adds the occurrence to the flake's entry: in the main worktree's register,
or, in CI, in the run's log, from which ci_evidence.py carries it into the register each morning.

    flake_retry.py playwright [--narrowed ARGS] -- COMMAND...
"""

from __future__ import annotations

import argparse
import contextlib
import datetime
import fcntl
import json
import os
import re
import shlex
import subprocess
import sys
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import known_flakes  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TIMINGS_ROOT = ROOT / ".dev" / "test-timings"
MAX_PER_RUN = 2
DISABLED = "ORPHEUM_NO_FLAKE_RETRY"
RUN_ID = "ORPHEUM_GATE_RUN"
# CI's run, by its address, set by .github/workflows/ci.yml: ./dev passes ORPHEUM_GATE_ variables into
# the container and no GITHUB_ one.
CI_RUN = "ORPHEUM_GATE_CI_RUN"
# The line each retried flake prints; quiet_gate shows it on a pass and ci_evidence.py reads it in CI's logs.
MARK = "flake-retry: "
# The lines of a failure kept in an occurrence and printed under a retried pass.
SHOWN_LINES = 30
# The Playwright options that stop a run before every test ran: what was not run cannot be retried.
STOPS_EARLY = re.compile(r"^(--max-failures(=.*)?|-x)$")


@dataclass(frozen=True)
class Failed:
    """A test that failed: its runner, its file (Go: its package), its name (Go: with its subtests),
    its project, its line, and its own failure text."""

    runner: str
    file: str
    name: str
    project: str
    line: int
    failure: str

    def label(self) -> str:
        return f"{self.file} › {self.name}" + (f" [{self.project}]" if self.project else "")


@dataclass(frozen=True)
class Known:
    """A failed test and the register's entry its failure shows."""

    test: Failed
    flake: str
    heading: str
    seen: str


def flakes_in(failed: list[Failed], register: str) -> list[Known] | None:
    """Each failed test with the entry its own failure shows, or None when any shows none."""
    entries = known_flakes.register(register)
    known: list[Known] = []
    for test in failed:
        found = next(((flake, heading, seen) for flake, heading, seen in entries if seen in test.failure), None)
        if found is None:
            return None
        known.append(Known(test, *found))
    return known


def literal_pattern(text: str) -> str:
    """text as a regular expression matching it alone, in Go's RE2 and JavaScript's alike."""
    return re.sub(r"([.*+?^${}()|\[\]\\/])", r"\\\1", text)


def common_dir() -> Path:
    found = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
                           capture_output=True, text=True, check=False, cwd=ROOT).stdout.strip()
    return Path(found) if found else ROOT / ".git"


def register_path() -> Path:
    """The register occurrences go to: the main worktree's, whichever tree the run is in (check-pr's
    is a tree of its own, deleted after), else this tree's."""
    main = common_dir().parent / "docs" / "contributors" / "flakes.md"
    return main if main.is_file() else known_flakes.REGISTER


@contextlib.contextmanager
def locked(path: Path) -> Iterator[None]:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a+", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def take_retries(count: int, directory: Path | None = None, run: str | None = None,
                 now: Callable[[], float] = time.time) -> bool:
    """Whether this gate run may retry count more tests, counting them as taken if so: at most
    MAX_PER_RUN across its steps, the run named by ORPHEUM_GATE_RUN (else this process alone)."""
    directory = directory or common_dir() / "gate-logs" / "flake-retries"
    run = run or os.environ.get(RUN_ID) or f"pid-{os.getpid()}"
    counter = directory / re.sub(r"[^A-Za-z0-9_.-]", "_", run)
    with locked(directory / ".lock"):
        for old in directory.iterdir():
            if old.name != ".lock" and now() - old.stat().st_mtime > 86_400:
                old.unlink(missing_ok=True)
        taken = int(counter.read_text() or 0) if counter.exists() else 0
        if taken + count > MAX_PER_RUN:
            return False
        counter.write_text(str(taken + count))
    return True


def where_it_ran() -> str:
    """CI's run, by its address, or this machine and its load."""
    if os.environ.get(CI_RUN):
        return f"CI run {os.environ[CI_RUN]}"
    return f"here, load {os.getloadavg()[0]:.1f}"


def first_line(known: Known) -> str:
    """The failure's line that shows the flake, without backticks, cut to 200 characters."""
    line = next((each for each in known.test.failure.splitlines() if known.seen in each), known.seen)
    return line.strip().replace("`", "'")[:200]


def occurrence(known: Known, step: str, where: str, when: datetime.datetime) -> str:
    return (f"- {when:%Y-%m-%d %H:%M} UTC, `{step}`, {where}: failed and passed on its one retry (D907), "
            f"as `{first_line(known)}`.")


def add_occurrence(text: str, flake: str, bullet: str) -> str:
    """The register with bullet added at the end of flake's **Occurrences:** list, the list begun
    before its **Next step:** (else at its end) where it has none; as it was when flake is not there."""
    lines = text.split("\n")
    entry = next((index for index, line in enumerate(lines) if line.startswith(f"### {flake} — ")), None)
    if entry is None:
        return text
    end = next((index for index in range(entry + 1, len(lines)) if lines[index].startswith(("### ", "## "))),
               len(lines))
    listed = next((index for index in range(entry + 1, end) if lines[index] == "**Occurrences:**"), None)
    if listed is None:
        before = next((index for index in range(entry + 1, end) if lines[index].startswith("**Next step:**")), None)
        if before is None:
            before = end
            while before > entry + 1 and not lines[before - 1].strip():
                before -= 1
            return "\n".join([*lines[:before], "", "**Occurrences:**", bullet, *lines[before:]])
        return "\n".join([*lines[:before], "**Occurrences:**", bullet, "", *lines[before:]])
    index = listed + 1
    while index < end and lines[index].startswith(("- ", "  ")):
        index += 1
    return "\n".join([*lines[:index], bullet, *lines[index:]])


def kept_in_ci(known: Known, step: str, bullet: str, directory: Path | None = None) -> Path:
    """In CI, the occurrence and its failure in a file of their own, which the job keeps as an artifact
    named for its flakes (.github/actions/keep-flake-retries) for the morning look (ci_evidence.py):
    CI's tree is thrown away, and a run that passed is read by nobody."""
    directory = directory or common_dir().parent / ".dev" / "flake-retries"
    directory.mkdir(parents=True, exist_ok=True)
    kept = directory / f"{known.flake}-{re.sub(r'[^A-Za-z0-9_.-]', '_', step)}.txt"
    with open(kept, "a", encoding="utf-8") as file:
        file.write(f"{bullet}\n{known.test.label()}\n{known.test.failure}\n\n")
    return kept


def record(known: Known, step: str, register: Path | None = None) -> None:
    """Adds the occurrence to the register; in CI, keeps it for the artifact the morning look reads."""
    bullet = occurrence(known, step, where_it_ran(), datetime.datetime.now(datetime.timezone.utc))
    if os.environ.get(CI_RUN):
        try:
            kept_in_ci(known, step, bullet)
        except OSError as failed:
            print(f"{MARK}could not keep {known.flake}'s occurrence for CI's artifact: {failed}", flush=True)
        return
    register = register or register_path()
    try:
        with locked(common_dir() / "gate-logs" / "flake-register.lock"):
            register.write_text(add_occurrence(register.read_text(encoding="utf-8"), known.flake, bullet),
                                encoding="utf-8")
    except OSError as failed:
        print(f"{MARK}could not add {known.flake}'s occurrence to {register}: {failed}", flush=True)


def retried(step: str, failed: list[Failed], clean: bool, rerun: Callable[[Failed], bool],
            register: str | None = None, retries: Callable[[int], bool] | None = None,
            keep: Callable[[Known, str], None] | None = None) -> bool:
    """Whether the failed run is let through: each failed test a known flake (flakes_in), nothing
    failed outside a test (clean), the run's retries not spent (retries, else take_retries), and
    each passing on its one retry (rerun, which says whether the test itself passed), each then kept
    (keep, else record). Says what it did either way it tried."""
    if os.environ.get(DISABLED) == "1" or not failed or not clean:
        return False
    text = register if register is not None else (known_flakes.REGISTER.read_text(encoding="utf-8")
                                                  if known_flakes.REGISTER.is_file() else "")
    known = flakes_in(failed, text)
    if not known:
        return False
    names = ", ".join(each.flake for each in known)
    if not (retries or take_retries)(len(known)):
        print(f"{MARK}{names} failed, but this run has spent its {MAX_PER_RUN} retries; not retried (D907)",
              flush=True)
        return False
    for each in known:
        print(f"{MARK}{each.flake} ({each.test.label()}) failed as its register entry says; "
              "retrying it alone, once (D907)", flush=True)
        if not rerun(each.test):
            print(f"{MARK}{each.flake} failed again on its retry: the run fails", flush=True)
            return False
    for each in known:
        shown = each.test.failure.splitlines()[:SHOWN_LINES]
        print(f"{MARK}{each.flake} — {each.heading}: failed in `{step}` and passed on its one retry; the "
              "run goes on (D907). Its failure:\n" + "\n".join(f"    {line}" for line in shown), flush=True)
        (keep or record)(each, step)
    return True


# Playwright, through its timings reporter (web/e2e/timings.ts).

def records_since(started: float, suite: str | None = None, pass_name: str | None = None,
                  root: Path = TIMINGS_ROOT) -> list[dict]:
    """The timing records of the runs that began since started, of suite and pass when named: by
    the run's own startedAt where it says one, not by when its record was written, which for the run
    a retry follows is a moment before the retry began (CI, 2027-01-01: F41's retry that passed was
    taken as failed by the whole run's record)."""
    found: list[dict] = []
    for path in sorted(root.glob(f"{suite or '*'}/*.json")):
        if path.stat().st_mtime < started:
            continue
        try:
            each = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        began = began_at(each)
        if began is not None and began < started:
            continue
        if pass_name is None or each.get("pass") == pass_name:
            found.append(each)
    return found


def began_at(record: dict) -> float | None:
    """When the record's run began, its startedAt as a timestamp, or None where it says none."""
    said = record.get("startedAt")
    if not isinstance(said, str):
        return None
    try:
        return datetime.datetime.fromisoformat(said.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


FAILED_STATES = ("failed", "timedOut", "fail")


def failed_in(records: list[dict], runner: str) -> tuple[list[Failed], bool]:
    """The tests the records say failed, and whether nothing failed outside a test (no record's
    errors count, and each failed record has a failed test)."""
    failed: list[Failed] = []
    clean = bool(records)
    for each in records:
        tests = [test for test in each.get("tests", []) if test.get("status") in FAILED_STATES]
        if each.get("errors", 0) or each.get("unattributed", 0) or (each.get("status") != "passed" and not tests):
            clean = False
        failed += [Failed(runner, test["file"], test.get("name") or test["test"], test.get("project", ""),
                          int(test.get("line", 0)), "\n".join(test.get("failure", [])))
                   for test in tests]
    return failed, clean


def passed_in(records: list[dict], test: Failed) -> bool:
    """Whether the records show test itself run and passed, and none failed."""
    ran = [each for record_ in records for each in record_.get("tests", [])
           if each.get("file") == test.file and (each.get("name") or each.get("test")) == test.name]
    return bool(ran) and all(each.get("status") in ("passed", "pass") for each in ran) and \
        all(record_.get("status") == "passed" for record_ in records)


def without_tail(command: list[str], tail: list[str]) -> list[str]:
    return command[:-len(tail)] if tail and command[-len(tail):] == tail else command


def playwright(command: list[str], narrowed: list[str]) -> int:
    pass_name = "timed" if os.environ.get("ORPHEUM_E2E_TIMING") == "1" else "side-by-side"
    started = time.time() - 1
    code = subprocess.run(command, check=False).returncode
    if code == 0 or any(STOPS_EARLY.match(argument) for argument in command):
        return code
    failed, clean = failed_in(records_since(started, pass_name=pass_name), "playwright")
    base = without_tail(command, narrowed)

    def rerun(test: Failed) -> bool:
        began = time.time() - 1
        done = subprocess.run([*base, f"{test.file}:{test.line}", f"--project={test.project}"], check=False)
        return done.returncode == 0 and passed_in(records_since(began, pass_name=pass_name), test)

    return 0 if retried(f"browser tier, {pass_name}", failed, clean, rerun) else code


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("runner", choices=["playwright"])
    parser.add_argument("--narrowed", default="", help="the arguments at the command's end that narrow it")
    # The command is everything after the first `--`, split off here: argparse's REMAINDER would take
    # the options after the runner as the command's own.
    given = sys.argv[1:] if argv is None else argv
    split = given.index("--") if "--" in given else len(given)
    arguments = parser.parse_args(given[:split])
    command = given[split + 1:]
    if not command:
        parser.error("name the command after --")
    return playwright(command, shlex.split(arguments.narrowed))


if __name__ == "__main__":
    sys.exit(main())
