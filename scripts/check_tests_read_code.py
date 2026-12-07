#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Fails make check when a test reads a source file: a test states what it expects as its own
# ABOUTME: literal (D642). The files whose claim is the code's shape are listed, each with its reason.
"""A test does not reach into the code (D642).

    check_tests_read_code.py [ROOT]

A test that reads a source file to find a value pins where the code is: moving the code breaks the
test, and an agent then leaves the code where the test wants it (agent-failures A117). So a test
writes the value it expects, and a rule twinned between Go and TypeScript is held by one vectors
file under a `testdata/` that both sides' tests run.

What is found, by file:

- **Go** (`*_test.go` outside `internal/archtest/`, whose claim is the code's shape): a call that
  reads the file system or parses Go (`os.ReadFile`, `os.Open`, `filepath.Glob`,
  `parser.ParseFile`, …) with a source file's name in its own statement; or such a call anywhere in
  a file that also names a source path (`../../deploy/omv/compose.yaml`) or a source suffix to
  walk by (`".go"`, `"*.sql"`).
- **Web** (`*.test.ts(x)`, `*.spec.ts`): a `?raw` import or glob; or a `readFileSync`, `readdirSync`
  or `import.meta.glob` in a file that names a source path or suffix outside its imports; or a call
  of the client's own reader of its sources (`sourceHere`, `sourcesHere`).

A name under `testdata/`, and `api/openapi.json`, are data and pass. A source file is one ending
`.go`, `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, `.css`, `.html`, `.svg`, `.sql`, `.yml` or `.yaml`.

`scripts/tests_read_code.allow` lists the files that may, each `<path> | <why>`: the claim is over
the code or a shipped artefact as a whole (D642 §4), or the name is test data. A listed file that
no longer reads code, or is gone, fails too, so the list stays what is true. This is a speed bump:
a path built at run time is not seen. It reads the committed files (`git ls-files`).
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ALLOW = Path("scripts") / "tests_read_code.allow"
SOURCE = r"\.(?:go|tsx?|js|mjs|cjs|css|html|svg|sql|ya?ml)"
LITERAL = re.compile(r'"((?:[^"\\\n]|\\.)*)"|`([^`\n]*)`')
LINE_COMMENT = re.compile(r"//[^\n]*")

GO_READS = re.compile(
    r"\b(?:os\.(?:ReadFile|Open|ReadDir|DirFS)|filepath\.(?:Glob|WalkDir|Walk)|fs\.(?:WalkDir|Glob)"
    r"|parser\.Parse(?:File|Dir)|packages\.Load)\("
)
# The reads whose argument is a path in the real file system, so a bare name in the call is a file
# beside the test. `fs.ReadFile(files, "index.html")` reads whatever file system the test built.
GO_READS_BY_NAME = re.compile(r"\b(?:os\.(?:ReadFile|Open)|filepath\.Glob|parser\.ParseFile)\(")

WEB_RAW = re.compile(r'\?raw"')
WEB_READS = re.compile(r"\b(?:readFileSync|readdirSync|readFile|readdir)\(|\bimport\.meta\.glob\(")
# The web client's own reader of its sources, for the tests whose claim is their shape.
WEB_SOURCES_HELPER = re.compile(r"\bsources?Here\(")
WEB_IMPORT = re.compile(r'(?:\bfrom\s+|\bimport\s+|\bimport\(\s*)"[^"\n?]*"')
WEB_SUFFIX_PATTERN = re.compile(r"\\\.(?:tsx\?|tsx|ts|css|go|html|svg)\b")


def is_data(name: str) -> bool:
    return "testdata" in name or name.endswith("openapi.json")


def literals(source: str) -> list[str]:
    return [match.group(1) if match.group(1) is not None else match.group(2)
            for match in LITERAL.finditer(source)]


def names_source_file(name: str) -> bool:
    """A literal that is a source file's name, whatever folder it is in."""
    return re.search(SOURCE + "$", name) is not None and not is_data(name) and " " not in name


def names_source_place(name: str) -> bool:
    """A literal that says where source is: a path to a source file, or a suffix to walk by. A test
    file's path is data to the tests of the gates' own timing."""
    if not names_source_file(name):
        return False
    if re.fullmatch(r"(?:\*|_test)?(?:\.[a-z]+)+", name):
        return True
    is_test_file = re.search(r"(?:\.test\.tsx?|\.spec\.ts|_test\.go)$", name) is not None
    return "/" in name and not name.startswith("/") and not is_test_file


def go_reads_code(source: str) -> bool:
    source = LINE_COMMENT.sub("", source)
    for match in GO_READS_BY_NAME.finditer(source):
        end = source.find("\n", match.end())
        named = literals(source[match.start():end if end >= 0 else len(source)])
        if any(names_source_file(name) for name in named) and not any(is_data(name) for name in named):
            return True
    return GO_READS.search(source) is not None and any(names_source_place(name) for name in literals(source))


def web_reads_code(source: str) -> bool:
    source = WEB_IMPORT.sub("", LINE_COMMENT.sub("", source))
    if WEB_RAW.search(source) or WEB_SOURCES_HELPER.search(source):
        return True
    if WEB_READS.search(source) is None:
        return False
    return any(names_source_place(name) for name in literals(source)) or WEB_SUFFIX_PATTERN.search(source) is not None


def reads_code(path: str, source: str) -> bool:
    if path.endswith("_test.go"):
        return not path.startswith("internal/archtest/") and go_reads_code(source)
    if path.startswith("web/") and re.search(r"\.(?:test|spec)\.tsx?$", path):
        return web_reads_code(source)
    return False


def allowed(root: Path) -> tuple[dict[str, str], list[str]]:
    """The listed files with their reasons, and what is wrong with the list itself."""
    entries: dict[str, str] = {}
    wrong = []
    for number, line in enumerate((root / ALLOW).read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip() or line.startswith("#"):
            continue
        path, _, why = (part.strip() for part in line.partition("|"))
        if not why:
            wrong.append(f"{ALLOW}:{number}: {path} has no reason: an entry is `<path> | <why>`")
        elif path in entries:
            wrong.append(f"{ALLOW}:{number}: {path} is listed twice")
        entries[path] = why
    return entries, wrong


def committed(root: Path) -> list[str]:
    listed = subprocess.run(["git", "-C", str(root), "ls-files", "--cached", "--others", "--exclude-standard"],
                            capture_output=True, text=True, check=True)
    return [path for path in listed.stdout.splitlines() if (root / path).is_file()]


def problems(root: Path, paths: list[str]) -> list[str]:
    entries, found = allowed(root)
    reading = {path for path in paths
               if path.endswith(("_test.go", ".ts", ".tsx"))
               and reads_code(path, (root / path).read_text(encoding="utf-8", errors="replace"))}
    for path in sorted(reading - set(entries)):
        found.append(f"{path}: reads a source file. A test states the value it expects as its own literal, and a "
                     "rule both Go and TypeScript keep is held by a vectors file under testdata/ (D642)")
    for path in sorted(set(entries) - reading):
        found.append(f"{ALLOW}: {path} no longer reads a source file, or is gone: take its line out")
    return found


def main(argv: list[str]) -> int:
    root = Path(argv[0]) if argv else Path(".")
    found = problems(root, committed(root))
    for problem in found:
        print(problem)
    if found:
        print("check_tests_read_code: a test that reads the code pins where the code is (D642, agent-failures "
              f"A117). If the claim is the code's shape, the owner lists the file in {ALLOW} with its reason.")
        return 1
    print("check_tests_read_code: no test reads a source file but the listed ones, whose claim is the code's shape")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
