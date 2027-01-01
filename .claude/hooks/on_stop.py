#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Stop hook: removes stopped agents' merged worktrees, then, if the turn changed files, runs the
# ABOUTME: gate (make check's quick part, its browser steps after it in the background; `make
# ABOUTME: check-documentation` after docs alone) where the tools are; blocks on failure.
from __future__ import annotations

import contextlib
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import hooklib
import run_gate
import worktrees

PENDING = hooklib.ROOT / ".claude" / ".cache"
# Its presence in PENDING defers the turn-end gate while the owner iterates on a design, which make
# check refuses to run beside (scripts/check_stamp.py DEFERRED_MARK; standards/design-cycle.md).
DEFERRED = "check-deferred"
# One line a run of the turn-end gate: when it started, how long it ran, the load either side and the
# FFmpeg jobs running as it started, so a slow turn can be explained after it (the owner, 2026-11-01:
# "why is make check taking so long?"; agreed for the 11-05 batch). The newest RUNS_KEPT lines stay.
RUNS = "gate-runs.jsonl"
RUNS_KEPT = 1000
# Present while the turn-end gate runs, naming its target, start and this hook's process, for a status
# line to show (gate_status.py): Claude Code shows a hook's output only once it ends, so a turn whose gate
# ran for minutes showed nothing of it (the owner, 2026-11-04: "go with your recommendation").
RUNNING = "gate-running.json"
# A turn-end gate put off by a long gate's hold runs as the lock frees (the owner, 2026-11-24, agreeing to
# the test-time stock-take's item 7: a commit made while check-pr ran was linted by nothing until the next
# check-pr). While its waiter waits or runs, the file names it ({"pid", "target", "since"}); a failed run
# leaves its output there ({"target", "exit", "output", "ended"}) for the next turn's end to block with.
PUT_OFF = "gate-put-off.json"
WHEN_FREE = "--when-free"
# The turn's gate is make check's quick part (`make check-turn`), which blocks the turn; its two
# browser steps (`make check-browser`) run after it in the background, by this hook started with
# BROWSER_FLAG (D681: they were two to four minutes of a turn's end), on the tree the quick part passed
# on, in a tree of their own (scripts/browser_snapshot.py), so an edit made meanwhile cannot void
# them (D916). While that run goes, BROWSER_PART names it ({"pid", "since"}); a failure leaves its
# output there ({"target", "exit", "output", "ended"}) for the next turn's end to block with.
TURN = "check-turn"
BROWSER = "check-browser"
BROWSER_PART = "browser-part.json"
BROWSER_FLAG = "--browser-part"
# How long a turn's end whose tree moved waits for the last turn's browser steps to end, before its own
# quick part runs: the test lock runs one at a time. Past it, the quick part is put off until they end
# (PUT_OFF). With the quick part's own (274 s the longest of a day's), it keeps within the hook's 600 s.
BROWSER_WAIT_SECONDS = 240
BROWSER_POLL_SECONDS = 2
PUT_OFF_POLL_SECONDS = 15
# The note of the files a probe found untested (scripts/revert_red_untested.py's NOTE), and what of it
# the session was last told.
UNTESTED_FOUND = "untested-found"
UNTESTED_SAID = "untested-said"
# What the session was last told of the background probe's off switches (says_probe_off).
PROBE_OFF_SAID = "probe-off-said"
# A waiter gives up after this: a check-pr is an hour or two, and the next turn's end puts off another.
PUT_OFF_GIVE_UP_SECONDS = 6 * 3600


def main() -> None:
    if sys.argv[1:2] == [WHEN_FREE]:
        when_free()
        return
    if sys.argv[1:2] == [BROWSER_FLAG]:
        browser_part()
        return
    event = hooklib.read_event()
    # Claude Code sets it when the turn is ending again after this hook blocked it.
    blocked_before = event.get("stop_hook_active") is True
    # Every turn's end, whatever it changed: a stopped agent's worktree whose work main holds goes,
    # with its branch (worktrees.py); one holding anything else stays, for `make handoff` to list.
    # Never let the cleanup stand between the turn and its gate.
    with contextlib.suppress(OSError, subprocess.SubprocessError):
        worktrees.clean(hooklib.ROOT)
    if (PENDING / DEFERRED).exists():
        # A design being iterated on with the owner, checked once when the owner is happy (the owner,
        # 2026-10-30: "Treat this whole cycle as if it were a single change ... with the checks
        # deferred"). The marks stay; removing the file brings the gate back at the next turn's end.
        return
    if says_untested():
        return
    if says_probe_off():
        return
    if says_audit_due():
        return
    put_off = read_put_off()
    if put_off is not None:
        if waiter_running(put_off):
            return  # it gates the tree, this turn's changes too, once the lock frees
        (PENDING / PUT_OFF).unlink(missing_ok=True)
        if put_off.get("exit") not in (None, 0) and not already_passed():
            ended = time.strftime("%H:%M", time.gmtime(float(put_off.get("ended") or 0)))
            block(str(put_off.get("target")), f"(It ran at {ended} UTC, put off by the test lock until it "
                  f"freed, after the turn that owed it had ended.)\n\n{put_off.get('output', '')}")
            return
    late = last_browser_part() or {}
    if late.get("running"):
        return  # the last turn's browser steps still run, on this very tree: nothing more is owed yet
    if late.get("exit") and not already_passed():
        ended = time.strftime("%H:%M", time.gmtime(float(late.get("ended") or 0)))
        block(BROWSER, f"(make check's browser steps, run in the background at {ended} UTC on the tree "
              f"the last turn's quick part passed on.)\n\n{late.get('output', '')}")
        return
    target = owed_target()
    if target is None:
        return
    if late.get("still") or hooklib.check_pr_running() is not None or gate_held():
        # Run beside check-pr, make check slowed it and failed a test on the load (2026-10-20); beside
        # the last turn's browser steps, it would load them. The mark stays, and a waiter runs the
        # gate as the lock frees (PUT_OFF).
        start_when_free()
        return
    if target == "check":
        # The quick part alone blocks the turn; the browser steps follow in the background (D681).
        target = TURN
    try:
        # Here, or in the development image through ./dev, wherever the tools are.
        command = run_gate.gate_command(target, os.environ)
    except run_gate.NoWayToRun as missing:
        cannot_run(target, str(missing), blocked_before)
        return
    done = run_target(command, target)
    if done.returncode == 0:
        if target == TURN:
            start_in_background(BROWSER_FLAG)
        says_audit_due()  # the pass's own reminder: its output is said to no one
        return
    # make check prints only failures and the log's path (scripts/quiet_gate.py); cap it anyway.
    output = (done.stdout + done.stderr)[-6000:]
    if done.returncode == run_gate.load_launcher().NEEDS_BUILD:
        cannot_run(target, output, blocked_before)
        return
    block(target, output)


def owed_target() -> str | None:
    """The gate the tree is owed (`check`, or `check-documentation` after documentation alone), None
    when it owes none; the marks of a tree the gate already passed on are cleared."""
    code = PENDING / "check-pending-code"
    docs = PENDING / "check-pending-docs"
    if code.exists():
        target = "check"
    elif docs.exists():
        target = "check-documentation"
    elif not already_passed():
        # Nothing marked, but the tree is not the one make check last passed: a shell command wrote
        # it, or commits were picked in, which no edit hook sees. A commit runs only the spot check
        # (the owner, 2026-10-30), so a 62-line function written by a script went unlinted until an
        # agent's gate found it (c9189b2a); the gate runs here instead. What runs is chosen by what changed
        # since that pass, as for an edit's mark: documentation alone gets the documentation check (the
        # owner, 2026-10-31: a docs commit ran the whole make check for five minutes).
        import documentation_only  # noqa: PLC0415 — scripts/ is on the path once hooklib is imported

        target = "check-documentation" if documentation_only.is_documentation_alone(changed_since_pass()) else "check"
    else:
        return None
    if already_passed():
        # The gate already passed on exactly this tree, as a commit's does in the same turn: running
        # it again ran the same gate twice (gate-throughput G2, 2026-10-26).
        code.unlink(missing_ok=True)
        docs.unlink(missing_ok=True)
        return None
    return target


def run_target(command: list[str], target: str, turns_own: bool = True,
               cwd: Path | None = None) -> subprocess.CompletedProcess[str]:
    """Runs the gate's command in cwd (the working tree when None), recorded in RUNS. The turn's own
    run is marked running for the status line and its pass clears the marks; the background's browser
    steps do neither: the marks by then are of edits made after their tree."""
    # Never build the image here: a build takes minutes past the hook's limit (./dev says to run it).
    env = {**os.environ, "ORPHEUM_DEV_NO_BUILD": "1"}
    started, load, transcodes = time.time(), os.getloadavg()[0], ffmpeg_jobs()
    running = PENDING / RUNNING
    with contextlib.suppress(OSError):
        PENDING.mkdir(parents=True, exist_ok=True)
        if turns_own:
            running.write_text(json.dumps({"target": target, "start": started, "pid": os.getpid()}))
    try:
        done = subprocess.run(command, cwd=cwd or hooklib.ROOT, capture_output=True, text=True, check=False,
                              env=env)
    finally:
        if turns_own:
            running.unlink(missing_ok=True)
    with contextlib.suppress(OSError):
        record_run({"start": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(started)), "target": target,
                    "seconds": round(time.time() - started), "exit": done.returncode,
                    "loadBefore": round(load, 1), "loadAfter": round(os.getloadavg()[0], 1),
                    "ffmpegJobs": transcodes})
    if done.returncode == 0 and turns_own:
        (PENDING / "check-pending-code").unlink(missing_ok=True)
        (PENDING / "check-pending-docs").unlink(missing_ok=True)
    return done


def read_put_off() -> dict | None:
    return read_note(PUT_OFF)


def read_note(name: str) -> dict | None:
    try:
        said = json.loads((PENDING / name).read_text())
    except (OSError, ValueError):
        return None
    return said if isinstance(said, dict) else None


def waiter_running(put_off: dict, flag: str = WHEN_FREE) -> bool:
    """Whether the run a note names still waits or runs: its process lives and was started with flag
    (the put-off gate's waiter, or the browser steps' background run)."""
    pid = put_off.get("pid")
    if not isinstance(pid, int):
        return False
    try:
        return flag in Path(f"/proc/{pid}/cmdline").read_bytes().decode(errors="replace").split("\0")
    except OSError:
        return False


def start_when_free() -> None:
    """Starts a waiter that runs the turn-end gate once no long gate holds the lock, unless one runs."""
    put_off = read_put_off()
    if put_off is not None and waiter_running(put_off):
        return
    start_in_background(WHEN_FREE)


def start_in_background(flag: str) -> None:
    """Starts this hook again as a process of its own, to do what flag names after the turn has ended."""
    with contextlib.suppress(OSError):
        PENDING.mkdir(parents=True, exist_ok=True)
        subprocess.Popen([sys.executable, str(Path(__file__).resolve()), flag], cwd=hooklib.ROOT,
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)


def browser_part() -> None:
    """The background run: make check's browser steps on the tree the quick part passed on, in a tree of
    their own (D916), so the working tree stays free to edit. Their pass is make check's on that tree
    (check_stamp.py passed); a failure is left in BROWSER_PART for the next turn's end."""
    note = PENDING / BROWSER_PART
    PENDING.mkdir(parents=True, exist_ok=True)
    note.write_text(json.dumps({"pid": os.getpid(), "since": time.time()}))
    left = None
    try:
        tree_id = turn_tree()
        if tree_id is None:
            return  # no quick part passed: no tree to run them on
        try:
            command = run_gate.gate_command(BROWSER, os.environ)
            own = snapshot(tree_id)
        except run_gate.NoWayToRun:
            return  # the next turn's end says what is missing
        except RuntimeError as failed:  # browser_snapshot.NoSnapshot, imported only as it runs
            left = {"target": BROWSER, "exit": 1, "ended": time.time(),
                    "output": f"The browser steps' own tree could not be set (scripts/browser_snapshot.py): {failed}"}
            return
        done = run_target(command, BROWSER, turns_own=False, cwd=own)
        if done.returncode == 0:
            stamp_passed(tree_id)
        elif done.returncode != run_gate.load_launcher().NEEDS_BUILD:
            left = {"target": BROWSER, "exit": done.returncode, "ended": time.time(),
                    "output": (done.stdout + done.stderr)[-6000:]}
    finally:
        if left is None:
            note.unlink(missing_ok=True)
        else:
            note.write_text(json.dumps(left))


def snapshot(tree_id: str) -> Path:
    """The browser steps' own tree, set to tree_id (scripts/browser_snapshot.py)."""
    import browser_snapshot  # noqa: PLC0415 (in scripts/, which hooklib puts on the path)

    return browser_snapshot.set_up(hooklib.ROOT, tree_id)


def last_browser_part(sleep=time.sleep) -> dict | None:
    """What the last turn's browser steps say to this turn's end, the note taken: {"running": True}
    while they run on the tree as it is now, which they gate; their failure; {"still": True} while they
    run on a tree since changed, waited for BROWSER_WAIT_SECONDS, as their result stands (D916) and
    the turn's gate must not run beside them; None when they passed or never ran."""
    note = read_note(BROWSER_PART)
    if note is None:
        return None
    if waiter_running(note, BROWSER_FLAG):
        if turn_passed():
            return {"running": True}
        waited_until = time.monotonic() + BROWSER_WAIT_SECONDS
        while waiter_running(note, BROWSER_FLAG):
            if time.monotonic() >= waited_until:
                return {"still": True}
            sleep(BROWSER_POLL_SECONDS)
        note = read_note(BROWSER_PART)
        if note is None:
            return None
    (PENDING / BROWSER_PART).unlink(missing_ok=True)
    return note


def browser_part_running() -> bool:
    """Whether the browser steps run in the background."""
    note = read_note(BROWSER_PART)
    return note is not None and waiter_running(note, BROWSER_FLAG)


def when_free(sleep=time.sleep) -> None:
    """The waiter: once no check-pr, long gate or background browser run holds the lock, runs the gate
    the tree then owes, make check as a turn's end runs it: its quick part, then its browser steps in
    the background (D916); a failure is left in PUT_OFF for the next turn's end. It gives up while the
    checks are deferred, and after PUT_OFF_GIVE_UP_SECONDS."""
    put_off = PENDING / PUT_OFF
    PENDING.mkdir(parents=True, exist_ok=True)
    put_off.write_text(json.dumps({"pid": os.getpid(), "since": time.time()}))
    given_up_at = time.monotonic() + PUT_OFF_GIVE_UP_SECONDS
    try:
        while hooklib.check_pr_running() is not None or gate_held() or browser_part_running():
            if (PENDING / DEFERRED).exists() or time.monotonic() > given_up_at:
                return
            sleep(PUT_OFF_POLL_SECONDS)
        target = None if (PENDING / DEFERRED).exists() else owed_target()
        if target is None:
            return
        target = TURN if target == "check" else target
        try:
            command = run_gate.gate_command(target, os.environ)
        except run_gate.NoWayToRun:
            return  # the next turn's end says what is missing
        done = run_target(command, target)
        if done.returncode == 0 and target == TURN:
            start_in_background(BROWSER_FLAG)
        if done.returncode in (0, run_gate.load_launcher().NEEDS_BUILD):
            return
        put_off.write_text(json.dumps({"target": target, "exit": done.returncode, "ended": time.time(),
                                       "output": (done.stdout + done.stderr)[-6000:]}))
        put_off = None  # the failure stays for the next turn's end
    finally:
        if put_off is not None:
            put_off.unlink(missing_ok=True)


def ffmpeg_jobs() -> int:
    """How many FFmpeg processes run here: staging's node transcodes in this machine's Docker, and a
    transcode slows the gate (the owner, 2026-11-01). 0 when it cannot be told."""
    try:
        found = subprocess.run(["pgrep", "-c", "-x", "ffmpeg"], capture_output=True, text=True, check=False)
    except OSError:
        return 0
    return int(found.stdout.strip() or 0) if found.stdout.strip().isdigit() else 0


def record_run(run: dict) -> None:
    """Appends a run of the gate to PENDING's record, keeping the newest RUNS_KEPT."""
    record = PENDING / RUNS
    lines = record.read_text().splitlines() if record.exists() else []
    lines = [*lines, json.dumps(run)][-RUNS_KEPT:]
    PENDING.mkdir(parents=True, exist_ok=True)
    record.write_text("\n".join(lines) + "\n")


def cannot_run(target: str, output: str, blocked_before: bool) -> None:
    """The gate could not run at all (no tools, or ./dev's image needs building, which the hook never
    does). It blocks the turn once, so the agent sees it; blocking again looped an agent the owner had
    told not to build the image, the hook re-blocking each of its replies (the owner's Mac, 2026-11-01:
    "Block once"). The second time the turn ends with a warning, and the mark stays for the next turn.
    A failure of the gate itself still blocks every time."""
    if not blocked_before:
        block(target, output)
        return
    json.dump({"systemMessage": f"`make {target}` could not run, so this turn ends ungated; its mark stays "
               f"for the next turn's end:\n\n{output}"}, sys.stdout)


def gate_held() -> bool:
    """Whether a long gate holds the repository's test lock (scripts/gate_lock.py: make check,
    check-pr, revert-red). The Stop hook never waits for one: it has ten minutes, and check-pr takes
    longer; the mark stays for the next turn. Behind a spot check or a test run its make check waits,
    and the background probe gives way to it (the owner, 2026-11-04)."""
    import gate_lock  # noqa: PLC0415 (in scripts/, which hooklib puts on the path)

    try:
        kind = gate_lock.holder_kind(gate_lock.holder(hooklib.ROOT))
    except (OSError, subprocess.CalledProcessError):
        return False  # no git to find the lock by (a bare machine): the gate's own run says what is missing
    return kind is not None and kind in gate_lock.LONG


def already_passed() -> bool:
    """Whether `make check` passed on exactly the working tree as it is now (scripts/check_stamp.py)."""
    done = subprocess.run([sys.executable, str(hooklib.ROOT / "scripts" / "check_stamp.py"), "matches"],
                          cwd=hooklib.ROOT, capture_output=True, check=False)
    return done.returncode == 0


def turn_passed() -> bool:
    """Whether make check's quick part passed on exactly the working tree as it is now."""
    done = subprocess.run([sys.executable, str(hooklib.ROOT / "scripts" / "check_stamp.py"), "matches-turn"],
                          cwd=hooklib.ROOT, capture_output=True, check=False)
    return done.returncode == 0


def turn_tree() -> str | None:
    """The tree make check's quick part last passed on; None when it passed on none."""
    done = subprocess.run([sys.executable, str(hooklib.ROOT / "scripts" / "check_stamp.py"), "turn-tree"],
                          cwd=hooklib.ROOT, capture_output=True, text=True, check=False)
    return done.stdout.strip() or None if done.returncode == 0 else None


def stamp_passed(tree_id: str) -> None:
    """Records make check as passed on tree_id, its browser steps having passed on it in their own tree."""
    subprocess.run([sys.executable, str(hooklib.ROOT / "scripts" / "check_stamp.py"), "passed", tree_id],
                   cwd=hooklib.ROOT, capture_output=True, check=False)


def changed_since_pass() -> list[str]:
    """The paths the working tree changed since make check last passed; empty when it never did."""
    done = subprocess.run([sys.executable, str(hooklib.ROOT / "scripts" / "check_stamp.py"), "changed"],
                          cwd=hooklib.ROOT, capture_output=True, text=True, check=False)
    return [line for line in done.stdout.splitlines() if line] if done.returncode == 0 else []


def says_untested() -> bool:
    """Blocks the turn's end once for each list of files a probe of the batch found untested and that
    still stand so (scripts/revert_red_untested.py, whose note the background probe leaves): they were
    known to nobody until check-pr's end (D717 §1). The next stop goes on to the gate."""
    note, told = PENDING / UNTESTED_FOUND, PENDING / UNTESTED_SAID
    if not note.exists():
        return False
    standing = untested_standing()
    if standing is None:
        return False
    if not standing:
        note.unlink(missing_ok=True)
        told.unlink(missing_ok=True)
        return False
    if told.exists() and told.read_text(encoding="utf-8") == standing:
        return False
    told.write_text(standing, encoding="utf-8")
    json.dump({"decision": "block", "reason": f"{standing}\nSaid once for this list; the next stop goes "
               "on to the turn's gate."}, sys.stdout)
    return True


def says_probe_off() -> bool:
    """Blocks the turn's end once for each switch that holds the background probe off
    (scripts/background_probe.py): while one stands, a file no test notices is found at check-pr's
    end alone, as the 14 of D740's batch were (research/check-pr-time-2026-12-18.md). The next stop
    goes on to the gate; a switch removed is forgotten, and said again if set again."""
    told = PENDING / PROBE_OFF_SAID
    standing = probe_switches()
    if not standing:
        told.unlink(missing_ok=True)
        return False
    if told.exists() and told.read_text(encoding="utf-8") == standing:
        return False
    told.write_text(standing, encoding="utf-8")
    json.dump({"decision": "block", "reason": f"{standing}Said once while it stands; the next stop goes "
               "on to the turn's gate."}, sys.stdout)
    return True


def says_audit_due() -> bool:
    """Blocks the turn's end once with the gate audits due today: each check type's first run of a UTC
    day leaves one (scripts/gate_audit.py; the owner, 2026-12-21), and a passing gate's output reaches
    no one. Said, they are taken, so the next stop goes on. Only the main checkout says them: an
    agent's worktree shares the folder they are left in."""
    due = audits_due()
    if not due:
        return False
    json.dump({"decision": "block", "reason": f"{due}\nSaid once; the next stop goes on."}, sys.stdout)
    return True


def audits_due() -> str:
    """The gate audits left due in the checkout PENDING is in, taken; empty in an agent's worktree,
    whose `.git` is a file, and where none is due."""
    import gate_audit  # noqa: PLC0415 (on the path hooklib gives; only the turn's end needs it)

    checkout = PENDING.parent.parent
    if not (checkout / ".git").is_dir():
        return ""
    return gate_audit.take_due(gate_audit.logs_dir(checkout))


def probe_switches() -> str:
    """A line for each switch holding the background probe off, with when it was set; empty for none."""
    import background_probe  # noqa: PLC0415 (on the path hooklib gives; only the turn's end needs it)

    # The checkout PENDING is in: a test's PENDING, in no checkout, reads no repository's switches.
    checkout = PENDING.parent.parent
    here = background_probe.folder(checkout) if (checkout / ".git").exists() else None
    if here is None:
        return ""
    why = {
        background_probe.OFF: "set while the owner tests on staging; remove it once they are done",
        background_probe.SWEEP_OFF: "left by a failed `make inventory` for its fix sweep; a passing "
        "check-pr removes it",
    }
    lines = []
    for name, reason in why.items():
        switch = here / name
        with contextlib.suppress(OSError):
            since = time.strftime("%Y-%m-%d %H:%M", time.gmtime(switch.stat().st_mtime))
            lines.append(f"The background revert-red probe is off: {switch} since {since} UTC ({reason}). "
                         "Until it goes, a file no test notices is found only at check-pr's end.\n")
    return "".join(lines)


def untested_standing() -> str | None:
    """What scripts/revert_red_untested.py says stands untested at HEAD now, empty when nothing does;
    None when it could not be asked."""
    try:
        done = subprocess.run([sys.executable, str(hooklib.ROOT / "scripts" / "revert_red_untested.py")],
                              cwd=hooklib.ROOT, capture_output=True, text=True, check=False, timeout=120)
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout if done.returncode == 1 else "" if done.returncode == 0 else None


def block(target: str, output: str) -> None:
    json.dump(
        {
            "decision": "block",
            "reason": f"`make {target}` failed at the end of the turn. Fix these before "
            f"stopping:\n\n{output}",
        },
        sys.stdout,
    )


if __name__ == "__main__":
    main()
