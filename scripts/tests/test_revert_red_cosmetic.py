# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the changes revert-red reads as cosmetic: a doc tag, a Python docstring, and a comment
# ABOUTME: reworded in a TypeScript or CSS file, each beside the change like it that is not. Split from
# ABOUTME: test_branch_gates.py by concern.
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import revert_red_cosmetic as cosmetic  # noqa: E402
from gitrepo import Repo  # noqa: E402


class RevertRedDocTags(unittest.TestCase):
    """A struct tag's doc text is the API document's prose: rewording it is cosmetic, nothing else is."""

    PATH = "internal/api/nodes.go"
    BEFORE = ("package api\n\ntype NodeBody struct {\n"
              "\tName        string `json:\"name\"`\n"
              "\tIsConnected bool   `doc:\"Whether it said hello\" json:\"isConnected\"`\n"
              "}\n\nfunc tag() string {\n\treturn `doc:\"a\"`\n}\n")

    def changed(self, old: str, new: str) -> str:
        assert old in self.BEFORE, old
        return self.BEFORE.replace(old, new)

    def test_only_the_doc_text_and_comments_changing_is_cosmetic(self):
        reworded = self.changed('doc:"Whether it said hello" json:"isConnected"`',
                                'doc:"Whether it is \\"connected\\" now" json:"isConnected"` '
                                '//nolint:lll // one struct tag')
        self.assertTrue(cosmetic.same_but_doc_text(self.BEFORE, reworded))

    def test_anything_else_in_the_tag_or_the_code_is_not(self):
        for old, new in (
            ('json:"isConnected"', 'json:"connected"'),
            ('json:"isConnected"`', 'json:"isConnected" pattern:"x"`'),
            ('`doc:"Whether it said hello" ', '`'),
            ('`json:"name"`', '`doc:"x" json:"name"`'),
            ('bool   `doc', 'int    `doc'),
            ('return `doc:"a"`', 'return `doc:"b"`'),
        ):
            with self.subTest(new=new):
                self.assertFalse(cosmetic.same_but_doc_text(self.BEFORE, self.changed(old, new)))

    def test_revert_red_reports_a_doc_text_change_as_cosmetic_and_a_block_comment_declines(self):
        for extra, expected in (("", True), ("/* a block comment */\n", False)):
            repo = Repo({self.PATH: self.BEFORE + extra})
            base = repo.commit("chore: base")
            repo.commit("fix(api): say what connected means\n\nIt said hello.",
                        {self.PATH: self.changed("said hello", "is connected now") + extra})
            with self.subTest(extra=extra), repo.cwd():
                self.assertEqual(cosmetic.is_cosmetic(str(repo.root), base, "HEAD", self.PATH), expected)


class RevertRedPythonDocstrings(unittest.TestCase):
    """A function's or class's docstring is cosmetic; a module's, which is --help, and code are not."""

    PATH = "scripts/tool.py"
    BEFORE = ('"""Usage: tool PATH."""\n\nimport argparse\n\n\n'
              'def where(root):\n    """Where it is kept: root/.tools."""\n    return root + "/.tools"\n\n\n'
              'class Tool:\n    """A tool."""\n\n    name = "t"\n\n\n'
              'def main():\n    return argparse.ArgumentParser(description=__doc__)\n')

    def is_cosmetic_change(self, old: str, new: str) -> bool:
        assert old in self.BEFORE, old
        repo = Repo({self.PATH: self.BEFORE})
        base = repo.commit("chore: base")
        repo.commit("fix(tool): say it\n\nSaid.", {self.PATH: self.BEFORE.replace(old, new)})
        with repo.cwd():
            return cosmetic.is_cosmetic(str(repo.root), base, "HEAD", self.PATH)

    def test_a_function_or_class_docstring_reworded_is_cosmetic(self):
        self.assertTrue(self.is_cosmetic_change("root/.tools.", "root/.tools, or the image's."))
        self.assertTrue(self.is_cosmetic_change('"""A tool."""', '"""A tool, pinned."""'))

    def test_the_module_docstring_and_code_are_not(self):
        self.assertFalse(self.is_cosmetic_change("Usage: tool PATH.", "Usage: tool [PATH]."))
        self.assertFalse(self.is_cosmetic_change('"/.tools"', '"/tools"'))
        self.assertFalse(self.is_cosmetic_change('name = "t"', 'name = "u"'))


class RevertRedWebComments(unittest.TestCase):
    """A comment reworded in a TypeScript or CSS file is cosmetic; a type, a string, a pragma or a rule
    is not (two comments failed a check-pr, 2026-12-15)."""

    TSX = ('/**\n * The reports of the account menu.\n */\n'
           'export function Reports({ name }: { name: string }): JSX.Element {\n'
           '  // The newest first.\n'
           '  const where = "http://example.test/* not a comment */";\n'
           '  // @ts-expect-error the fixture is loose\n'
           '  const count: number = name;\n'
           '  return (\n    <p title={where}>\n      {/* the name */}\n      // shown {name} {count}\n    </p>\n  );\n}\n')
    CSS = ('/* The icons of the account menu. */\n'
           '.icon {\n  content: "/* kept */  twice";\n  margin: 0 /* none */ auto;\n}\n'
           '/* stylelint-disable-next-line no-descending-specificity */\n.icon svg { width: 1rem; }\n')

    def is_cosmetic_change(self, path: str, text: str, old: str, new: str) -> bool:
        assert old in text, old
        repo = Repo({path: text})
        base = repo.commit("chore: base")
        repo.commit("feat(web): say it\n\nSaid.", {path: text.replace(old, new)})
        with repo.cwd():
            return cosmetic.is_cosmetic(str(repo.root), base, "HEAD", path)

    def test_a_typescript_comment_reworded_is_cosmetic(self):
        for old, new in (("of the account menu", "of the rows of their own"),
                         ("// The newest first.", "// The newest first,\n  // as ever."),
                         ("{/* the name */}", "{/* who */}")):
            with self.subTest(new=new):
                self.assertTrue(self.is_cosmetic_change("web/apps/web/src/reports.tsx", self.TSX, old, new))

    def test_a_type_a_string_jsx_text_a_pragma_or_code_in_typescript_is_not(self):
        for old, new in (("name: string", "name: number"),
                         ("/* not a comment */", "/* nor this */"),
                         ("// shown", "// seen"),
                         ("the fixture is loose", "the fixture is wrong"),
                         ("// The newest first.", "const first = 1;"),
                         ("count: number = name", "count: number = 1"),
                         ("return (", "return ((")):
            with self.subTest(new=new):
                self.assertFalse(self.is_cosmetic_change("web/apps/web/src/reports.tsx", self.TSX, old, new))

    def test_a_css_comment_reworded_is_cosmetic(self):
        for old, new in (("of the account menu", "of the frames' lists"), ("/* none */", "/* no margin above */")):
            with self.subTest(new=new):
                self.assertTrue(self.is_cosmetic_change("web/apps/web/src/icons.css", self.CSS, old, new))

    def test_a_css_string_a_pragma_a_rule_or_a_bare_url_is_not(self):
        for old, new in (("/* kept */", "/* dropped */"),
                         ("  twice", " twice"),
                         ("no-descending-specificity", "declaration-no-important"),
                         ("width: 1rem", "width: 2rem"),
                         ("margin: 0 /* none */ auto", "margin: 0auto")):
            with self.subTest(new=new):
                self.assertFalse(self.is_cosmetic_change("web/apps/web/src/icons.css", self.CSS, old, new))
        bare = self.CSS + ".a { background: url(img/*.png); }\n"
        self.assertFalse(self.is_cosmetic_change("web/apps/web/src/icons.css", bare, "of the account menu", "of x"))


if __name__ == "__main__":
    unittest.main()


class GoCode(unittest.TestCase):
    """A Go file's code, comments aside: what keeps a revert-red verdict across a reworded doc.go."""

    def test_comments_and_the_lines_between_them_are_not_code(self):
        before = 'package a\n\n// A.\nvar s = "// kept" + `/* kept */`\n'
        self.assertTrue(cosmetic.same_go_code(before, '// Package a.\n//\n/* B,\n more. */\npackage a\n\n'
                                                      'var s = "// kept" /* c */ + `/* kept */` // d\n'))

    def test_code_a_string_a_directive_or_a_line_ending_is(self):
        before = 'package a\n\nvar s = "x"\nvar t = 1\n'
        for after, why in (('package a\n\nvar s = "y"\nvar t = 1\n', "a string"),
                           ('package a\n\nvar s = "x"\nvar t = 2\n', "a number"),
                           ('package a\n\nvar s = "x"; var t = 1\n', "a line ending"),
                           ('//go:build linux\n\npackage a\n\nvar s = "x"\nvar t = 1\n', "a build constraint")):
            self.assertFalse(cosmetic.same_go_code(before, after), why)
        cgo = 'package a\n\n// int x;\nimport "C"\n'
        self.assertFalse(cosmetic.same_go_code(cgo, cgo.replace("int x;", "int y;")), "cgo's preamble is C")
