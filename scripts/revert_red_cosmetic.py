# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Whether a file's change cannot affect behaviour (comments, formatting, a struct tag's
# ABOUTME: doc text), in Go, Python, TypeScript and CSS, so revert-red reports it COSMETIC rather than
# ABOUTME: probing it (check_revert_red.py).
"""Changes no test could notice, which revert-red reports rather than probes."""

from __future__ import annotations

import ast
import json
import re
import subprocess
from pathlib import Path

from emitted_js import WEB

GO_SOURCE = re.compile(r"\.go$")
PY_SOURCE = re.compile(r"\.py$")
TS_SOURCE = re.compile(r"\.tsx?$")
CSS_SOURCE = re.compile(r"\.css$")

# A comment a tool reads: a changed line holding one is never cosmetic, whatever the tokens say.
DIRECTIVE = re.compile(r"@ts-|@vitest-|@jest-|eslint-|prettier-ignore|stylelint-|@__|v8 ignore|istanbul ignore|"
                       r"@vite-ignore|webpack[A-Z]|@jsx|///\s*<|@license|@preserve|SPDX-")

# Reads {"fileName", "before", "after"} from stdin; prints "same" when both versions parse and hold the
# same tokens, comments being none of a token: types, strings and JSX text are all compared.
_SAME_TOKENS = r"""
const ts = require("typescript");
const input = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
const kind = input.fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
const tokens = (text) => {
  const file = ts.createSourceFile(input.fileName, text, ts.ScriptTarget.Latest, true, kind);
  if (file.parseDiagnostics.length > 0) return null;
  const out = [];
  const walk = (node) => {
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return;
    const children = node.getChildren(file);
    if (children.length === 0) out.push(node.kind + ":" + node.getText(file));
    else children.forEach(walk);
  };
  walk(file);
  return out.join("\u0000");
};
const before = tokens(input.before), after = tokens(input.after);
process.stdout.write(before !== null && before === after ? "same" : "different");
"""

# A CSS string or comment, whichever starts first: a `/*` inside a string is no comment.
CSS_STRING_OR_COMMENT = re.compile(r'"(?:[^"\\\n]|\\.)*"|\'(?:[^\'\\\n]|\\.)*\'|/\*.*?\*/', re.S)
# An unquoted url() holding `/*`, where CSS reads no comment and the pattern above would.
CSS_BARE_URL_WITH_COMMENT_MARK = re.compile(r"url\(\s*[^\"')\s][^)]*/\*")

# A Go struct field with a tag: its name(s) and type (or an embedded type), the tag, and at most
# a line comment after it. `return` is excluded: `return `...`` is the one statement of that shape.
GO_TAGGED_FIELD = re.compile(r"^\s*(?!return\b)([\w.*]+(?:\s*,\s*\w+)*(?:\s+[^`=:]*?)?)\s*`([^`]*)`\s*(?://.*)?$")
# A whole struct tag, in the form reflect.StructTag reads: key:"quoted value" pairs.
GO_TAG = re.compile(r'^(?:[A-Za-z_][\w-]*:"(?:[^"\\]|\\.)*"(?: +|$))+$')
# huma's `doc:"..."`: the field's description in the API document, which no code reads.
GO_DOC_VALUE = re.compile(r'(^| )doc:"(?:[^"\\]|\\.)*"')


def _git(*args: str, cwd: str | None = None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["git", *args], capture_output=True, text=True, cwd=cwd, check=False)


def changed_lines(base: str, head: str, path: str, cwd: str | None = None) -> list[str]:
    """The added and removed content lines for one path, without their +/- marker.

    `-U0` so context lines are not mistaken for changes, and `--ignore-all-space`
    so a reindent is not either.
    """
    out = _git(
        "diff", "-U0", "--ignore-all-space", f"{base}...{head}", "--", path, cwd=cwd
    ).stdout
    lines = []
    for line in out.splitlines():
        if line.startswith(("+++", "---", "@@", "diff ", "index ", "new file", "deleted file")):
            continue
        if line.startswith(("+", "-")):
            lines.append(line[1:])
    return lines


def is_cosmetic(tree: str, base: str, head: str, path: str) -> bool:
    """Whether the change to `path` cannot affect behaviour, so no test could notice.

    A `feat` commit that adjusts a doc comment alongside its real work leaves this
    gate reporting the comment's file as an uncovered behaviour change, because
    reverting a comment of course breaks nothing. That is a false positive, and this
    gate's whole claim on a contributor's attention is that it does not produce them
    — yoloAI's specimen was a two-line doc-comment edit on `applyBrokerOption`,
    reported identically to a real missing test.

    Both tests below are *exact within their guard* and decline to classify whenever
    they cannot be sure. Declining means the file is probed as before, so the worst
    case is the behaviour we already had.

    * **Go**: every changed line is a `//` comment or blank, and neither version of
      the file contains `/*` anywhere. Without that second condition a changed line
      inside a block comment is indistinguishable from code by inspection, and a
      guard that reads `*p = 0` as a comment would suppress a real finding. Or, under
      the same guard, the two versions differ only in comments and in the text of struct
      tags' `doc:"..."` values (`same_but_doc_text`).
    * **Python**: the two versions parse to the same AST once function and class
      docstrings are left out (`_code_of`). That covers `#` comments, formatting and
      those docstrings together. A module's docstring stays in: the gate scripts hand
      it to argparse as their `--help` (`description=__doc__`), so rewording it changes
      what a person is shown. A docstring of a function or class is read by nothing in
      them; one rewording a renamed path in fetch_ffmpeg.py's `tools_dir` failed a
      check-pr as a change no test covered (2026-10-06).
    * **TypeScript**: TypeScript's own parser reads both versions without error and finds the same
      tokens in each (`_SAME_TOKENS`), a comment being trivia between tokens and none itself. A type
      is a token, so a change of types is still probed. No changed line may hold a comment a tool
      reads (`DIRECTIVE`: `@ts-expect-error`, an eslint or vitest pragma). A missing node or
      typescript declines.
    * **CSS**: the two versions are the same text once comments are taken out and white space
      outside strings is run together (`_css_code`), under the same guard on directives. Two
      comments reworded in system-problem-reports.tsx and icons.css failed a 15-minute check-pr as
      changes no test covered (2026-12-15).
    """
    if TS_SOURCE.search(path) or CSS_SOURCE.search(path):
        changed = changed_lines(base, head, path, cwd=tree)
        shown = [_git("show", f"{rev}:{path}", cwd=tree) for rev in (base, head)]
        if not changed or any(DIRECTIVE.search(line) for line in changed) or any(s.returncode != 0 for s in shown):
            return False
        before, after = shown[0].stdout, shown[1].stdout
        if TS_SOURCE.search(path):
            return same_tokens(path, before, after)
        code = _css_code(before)
        return code is not None and code == _css_code(after)

    if GO_SOURCE.search(path):
        before = _git("show", f"{base}:{path}", cwd=tree).stdout
        after = _git("show", f"{head}:{path}", cwd=tree).stdout
        if "/*" in before or "/*" in after:
            return False  # cannot tell a block-comment line from code
        changed = changed_lines(base, head, path, cwd=tree)
        return bool(changed) and (all(
            not line.strip() or line.strip().startswith("//") for line in changed
        ) or same_but_doc_text(before, after))

    if PY_SOURCE.search(path):
        try:
            before = _code_of(_git("show", f"{base}:{path}", cwd=tree).stdout)
            after = _code_of(_git("show", f"{head}:{path}", cwd=tree).stdout)
        except SyntaxError:
            return False  # unparseable on either side; let the probe speak
        return before == after

    return False


def same_tokens(path: str, before: str, after: str) -> bool:
    """Whether two versions of a TypeScript source parse to the same tokens, comments apart."""
    try:
        done = subprocess.run(["node", "-e", _SAME_TOKENS], cwd=WEB, capture_output=True, text=True, check=False,
                              input=json.dumps({"fileName": Path(path).name, "before": before, "after": after}),
                              timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return False
    return done.returncode == 0 and done.stdout == "same"


def _css_code(text: str) -> str | None:
    """A stylesheet without its comments, white space outside its strings run together; None when
    what is a comment cannot be told."""
    if CSS_BARE_URL_WITH_COMMENT_MARK.search(text):
        return None
    parts, end = [], 0
    for found in CSS_STRING_OR_COMMENT.finditer(text):
        parts.append(" ".join(text[end:found.start()].split()))
        if not found.group().startswith("/*"):
            parts.append(found.group())
        end = found.end()
    parts.append(" ".join(text[end:].split()))
    code = " ".join(part for part in parts if part)
    return None if "/*" in parts[-1] else code


def _code_of(source: str) -> str:
    """A Python file's syntax tree without its functions' and classes' docstrings, as text to compare.

    A docstring is the first statement of a body when it is a string constant. One that is a
    body's only statement is kept, as `pass` would have to take its place.
    """
    tree = ast.parse(source)
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and len(node.body) > 1:
            first = node.body[0]
            if isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant) and isinstance(
                first.value.value, str
            ):
                node.body = node.body[1:]
    return ast.dump(tree)


def same_but_doc_text(before: str, after: str) -> bool:
    """Whether two versions of a Go file differ only in comment lines, in the line comment after a
    struct tag, and in the text of a struct tag's `doc:"..."` value.

    huma reads `doc` for the field's description in the API document and nothing else, so
    rewording it changes api/openapi.json's prose and no behaviour. Everything else in the tag
    (the json name, pattern, enum, required, a second doc key's position) must match, and a line
    this cannot read as a whole tag is compared as it stands, so the answer declines to "no".
    """
    return _without_doc_text(before) == _without_doc_text(after)


def _without_doc_text(text: str) -> list[str]:
    lines = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("//"):
            continue
        field = GO_TAGGED_FIELD.match(line)
        if field and GO_TAG.match(field.group(2)):
            lines.append(" ".join(field.group(1).split()) + " `" + GO_DOC_VALUE.sub(r'\1doc:""', field.group(2)) + "`")
        else:
            lines.append(" ".join(stripped.split()))
    return lines


# A Go lexeme, as same_go_code reads one: a comment, a string or rune, a run of white space, a word, or any
# other character. A string is read whole, so a `//` inside one is no comment.
GO_LEXEME = re.compile(r"//[^\n]*|/\*.*?\*/|`[^`]*`|\"(?:\\.|[^\"\\\n])*\"|'(?:\\.|[^'\\\n])*'|\s+|\w+|.", re.S)
# A comment the toolchain reads, kept as code: a build constraint, an embed, a line directive, cgo's.
GO_DIRECTIVE = re.compile(r"^//(go:|line |export |extern |\s*\+build)")


def go_code(source: str) -> list[str] | None:
    """A Go file's code as its lexemes, comments aside, where a line ends kept (Go ends a statement at
    one) but not how many; None for a cgo file, whose comment before `import "C"` is C code."""
    if 'import "C"' in source:
        return None
    code: list[str] = []
    for lexeme in GO_LEXEME.findall(source):
        if lexeme.startswith("//") and not GO_DIRECTIVE.match(lexeme):
            continue
        if lexeme.startswith("/*") or lexeme.isspace():
            lexeme = "\n" if "\n" in lexeme else ""
        if lexeme and not (lexeme == "\n" and (not code or code[-1] == "\n")):
            code.append(lexeme)
    return code


def same_go_code(before: str, after: str) -> bool:
    """Whether two versions of a Go file hold the same code, comments and the lines between them aside:
    what a test of it compiles is the same. Only a test reading the source as text could tell them
    apart (internal/archtest's, which revert_red_known.known holds to its trees exactly)."""
    code = go_code(before)
    return code is not None and code == go_code(after)


# A Go comment, line or block.
GO_COMMENT = re.compile(r"//[^\n]*|/\*.*?\*/", re.S)


def is_package_clause_only(tree: str, path: str) -> bool:
    """Whether a Go file holds nothing but its package clause and comments: a new `doc.go`, whose
    revert nothing can notice. Each took the whole suite twice, 100 s, to say so (check-pr's
    timings, 2026-10-13)."""
    if not GO_SOURCE.search(path):
        return False
    try:
        text = (Path(tree) / path).read_text(encoding="utf-8")
    except OSError:
        return False
    return len(GO_COMMENT.sub(" ", text).split()) == 2 and GO_COMMENT.sub(" ", text).split()[0] == "package"
