#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Prints the content key of the runtime image's base (deploy/Containerfile's runtime-base
# ABOUTME: stage), under which a release publishes it once and every later release builds on it.
"""The key of the runtime base: a hash of all that decides what the stage holds.

    runtime_base_key.py

A release built its whole image anew on a runner with no cache, so each layer above Debian had a
new digest and a household pulled all of them at every release, the binary's alone having changed
(production, v0.8.37 to v0.8.38: one layer of nine shared; the owner, 2026-12-10). The base is now
an image of its own, published under this key; the release workflow builds it only where the
registry holds none under the key, and builds the runtime image on the published one by digest.

The key covers the stage, every stage it is built from or copies from (found from the file, not
listed here), the arguments before the first stage that those name, and the bytes of each file
they copy from the repository. Comments and blank lines are left out, so rewording one publishes no
new base. Anything else in the Containerfile (Go's pin, the gate tools', the build) leaves it as
it was.
"""
import hashlib
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CONTAINERFILE = REPO / "deploy" / "Containerfile"
STAGE = "runtime-base"
# A registry tag's part: long enough that two bases never share one.
KEY_LENGTH = 16


def instructions(text: str) -> list[str]:
    """The file's instructions, each on one line: continuations joined, comments and blanks gone."""
    joined: list[str] = []
    pending = ""
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.endswith("\\"):
            pending += stripped[:-1].rstrip() + " "
            continue
        joined.append(pending + stripped)
        pending = ""
    if pending:
        joined.append(pending.rstrip())
    return joined


def parse(text: str) -> tuple[list[str], dict[str, list[str]]]:
    """The arguments before the first stage, and each named stage's instructions, FROM first."""
    arguments: list[str] = []
    stages: dict[str, list[str]] = {}
    current: list[str] | None = None
    for instruction in instructions(text):
        named = re.match(r"FROM\s+\S+\s+AS\s+(\S+)$", instruction, re.I)
        if named:
            current = stages.setdefault(named.group(1), [])
        elif instruction.upper().startswith("FROM "):
            raise ValueError(f"a stage with no name: {instruction}")
        if current is None:
            arguments.append(instruction)
        else:
            current.append(instruction)
    return arguments, stages


def built_from(stage: list[str], stages: dict[str, list[str]]) -> list[str]:
    """The stages one is built on or copies from."""
    names = [stage[0].split()[1]]
    names += re.findall(r"--from=(\S+)", " ".join(stage))
    return [name for name in names if name in stages]


def closure(name: str, stages: dict[str, list[str]]) -> set[str]:
    found: set[str] = set()
    waiting = [name]
    while waiting:
        one = waiting.pop()
        if one not in found:
            found.add(one)
            waiting += built_from(stages[one], stages)
    return found


def copied_files(stage: list[str]) -> list[str]:
    """The repository's files a stage copies in: a COPY's sources, where it names no other stage."""
    files: list[str] = []
    for instruction in stage:
        words = instruction.split()
        if words[0].upper() != "COPY" or any(word.startswith("--from=") for word in words):
            continue
        files += [word for word in words[1:-1] if not word.startswith("--")]
    return files


def key(text: str, root: Path) -> str:
    arguments, stages = parse(text)
    if STAGE not in stages:
        raise ValueError(f"no stage named {STAGE}")
    needed = [name for name in stages if name in closure(STAGE, stages)]
    body = "\n".join(line for name in needed for line in stages[name])
    digest = hashlib.sha256()
    for argument in arguments:
        name = argument.split()[1].split("=")[0]
        if re.search(rf"\$\{{?{re.escape(name)}\b", body):
            digest.update(argument.encode() + b"\n")
    digest.update(body.encode() + b"\n")
    for name in needed:
        for file in copied_files(stages[name]):
            digest.update(file.encode() + b"\0" + (root / file).read_bytes() + b"\0")
    return digest.hexdigest()[:KEY_LENGTH]


def main() -> int:
    print(key(CONTAINERFILE.read_text(), REPO))
    return 0


if __name__ == "__main__":
    sys.exit(main())
