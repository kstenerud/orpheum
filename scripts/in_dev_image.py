#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Runs a make target in the development image: at once when already in it, otherwise through
# ABOUTME: the main checkout's ./dev, in this directory, so a gate that needs the image runs itself there.
"""Run `make <target> [VAR=value...]` in the development image, from this directory.

    in_dev_image.py <target> [VAR=value...]

The acceptance shapes the container's loopback with tc and checks its MTU is a real link's, so it runs
only in the development image; check-pr ran it on the host and it failed asking to be run through
./dev, which a person then had to do (2026-10-23; the owner: prerequisites install themselves). In
the image (it sets ORPHEUM_IN_DEV_IMAGE) the target runs at once. Otherwise it runs in the gate's
container (`./dev --gate`), apart from the dev loop's so a gate never replaces it, through the main
checkout's ./dev, never a worktree's: check-pr's tree is a worktree inside the main checkout, which
./dev mounts at its own path, and whose web/node_modules the tree's links point into, where a
container of the tree's own could not see them.

Taken into the image, a run is no longer this process: it is run and waited for, its status this
one's, so that gate_carry.py can put the gate's records back from the home before it and keep them
there after it, which the image cannot see (a sandbox's reset, 2026-12-23).
"""

from __future__ import annotations

import os
import signal
import subprocess
import sys
from collections.abc import Mapping
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gate_carry  # noqa: E402
from run_gate import IN_DEV_IMAGE  # noqa: E402

# Run by ./dev's shell in the image: into the directory, then make with the rest of the arguments.
IN_DIRECTORY = 'cd "$1" && shift && exec make --no-print-directory "$@"'


def main_checkout(directory: Path) -> Path:
    """The main checkout this directory's git repository belongs to, a worktree's included."""
    done = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], cwd=directory,
                          capture_output=True, text=True, check=True)
    return Path(done.stdout.strip()).parent


def command(arguments: list[str], directory: Path, env: Mapping[str, str], main: Path) -> list[str]:
    """The command that runs `make arguments` in the development image from directory."""
    if env.get(IN_DEV_IMAGE) == "1":
        return ["make", "--no-print-directory", *arguments]
    if not directory.resolve().is_relative_to(main.resolve()):
        raise SystemExit(f"{directory} is outside {main}, which ./dev mounts; run it from inside the checkout")
    return [str(main / "dev"), "--gate", "sh", "-c", IN_DIRECTORY, "sh", str(directory), *arguments]


def main(argv: list[str]) -> int:
    if not argv:
        print("usage: in_dev_image.py <target> [VAR=value...]", file=sys.stderr)
        return 2
    directory = Path.cwd()
    run = command(argv, directory, os.environ, main_checkout(directory))
    if os.environ.get(IN_DEV_IMAGE) == "1":
        os.execvp(run[0], run)
    # The image cannot see the home, where gate_carry keeps the gate's records across a sandbox's
    # reset: they are put back before it, and kept after it, here.
    gate_carry.carry("restore", directory)
    status = run_forwarding(run)
    gate_carry.carry("save", directory)
    return status


# What a run is sent by one process alone, as a hook's timeout or a parent's end sends it, and so is
# passed on; a terminal's interrupt already reaches the whole process group.
FORWARDED = (signal.SIGTERM, signal.SIGHUP)


def run_forwarding(run: list[str]) -> int:
    """run's exit status, as a shell gives it (128 and the signal that ended it), each FORWARDED signal
    sent to it passed on, so it ends with this process as it did when this process became it."""
    child = subprocess.Popen(run)
    previous = {each: signal.signal(each, lambda number, _frame: child.send_signal(number)) for each in FORWARDED}
    try:
        status = child.wait()
    finally:
        for each, handler in previous.items():
            signal.signal(each, handler)
    return 128 - status if status < 0 else status


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
