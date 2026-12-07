# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for check_tests_read_code.py: a test that reads a source file fails make check
# ABOUTME: unless its file is listed with a reason, and a listed file that reads none fails too.
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_tests_read_code as crc  # noqa: E402


class ReadsCode(unittest.TestCase):
    """D642: a test states what it expects; it does not read the code to find it."""

    def test_a_go_test_reading_a_source_file_by_name_does(self) -> None:
        self.assertTrue(crc.reads_code("a/a_test.go", 'raw, err := os.ReadFile("errors.go")\n'))
        self.assertTrue(crc.reads_code("a/a_test.go", 'x, _ := parser.ParseFile(set, "errors.go", nil, 0)\n'))
        self.assertTrue(crc.reads_code("a/a_test.go", 'raw, _ := os.ReadFile(filepath.Join("..", "web", "abr.ts"))\n'))

    def test_a_go_test_walking_sources_by_suffix_or_path_does(self) -> None:
        walk = 'filepath.WalkDir(root, visit)\n'
        self.assertTrue(crc.reads_code("a/a_test.go", walk + 'if strings.HasSuffix(path, ".go") {\n'))
        self.assertTrue(crc.reads_code("a/a_test.go", 'const file = "../../deploy/omv/compose.yaml"\n'
                                                      "raw, err := os.ReadFile(file)\n"))
        self.assertTrue(crc.reads_code("a/a_test.go", 'names, _ := filepath.Glob(filepath.Join(dir, "*.sql"))\n'))

    def test_a_go_test_reading_data_or_its_own_fixture_does_not(self) -> None:
        self.assertFalse(crc.reads_code("a/a_test.go", 'raw, _ := os.ReadFile(filepath.Join("testdata", "x.sql"))\n'))
        self.assertFalse(crc.reads_code("a/a_test.go", 'raw, _ := os.ReadFile("testdata/vectors.json")\n'))
        self.assertFalse(crc.reads_code("a/a_test.go", 'write(t, dir, "index.html")\nraw, _ := os.ReadFile(made)\n'))
        self.assertFalse(crc.reads_code("a/a_test.go", 'page, _ := fs.ReadFile(files, "index.html")\n'))
        self.assertFalse(crc.reads_code("a/a_test.go", '// os.ReadFile("errors.go") was how\nx := 1\n'))

    def test_the_architecture_tests_and_code_that_is_no_test_are_not_looked_at(self) -> None:
        reading = 'raw, err := os.ReadFile("errors.go")\n'
        self.assertFalse(crc.reads_code("internal/archtest/a_test.go", reading))
        self.assertFalse(crc.reads_code("a/a.go", reading))
        self.assertFalse(crc.reads_code("web/apps/web/src/a.ts", 'import text from "./b.ts?raw";\n'))

    def test_a_web_test_reading_a_source_does(self) -> None:
        name = "web/apps/web/src/a.test.ts"
        self.assertTrue(crc.reads_code(name, 'import text from "./main.ts?raw";\n'))
        self.assertTrue(crc.reads_code(name, 'const all = import.meta.glob("./**/*.ts", { query: "?raw" });\n'))
        self.assertTrue(crc.reads_code(name, 'const page = readFileSync(path.join(here, "../index.html"), "utf8");\n'))
        self.assertTrue(crc.reads_code(name, "for (const file of readdirSync(folder)) {\n"
                                             "  if (/\\.tsx?$/u.test(file)) {\n"))
        self.assertTrue(crc.reads_code(name, 'const sheets = sourcesHere(".css");\n'))
        self.assertTrue(crc.reads_code("web/e2e/a.spec.ts", 'const tokens = sourceHere("tokens.css");\n'))

    def test_a_web_test_reading_data_or_importing_its_module_does_not(self) -> None:
        name = "web/packages/sdk/src/a.test.ts"
        vectors = 'readFileSync(new URL("../../../../internal/core/api/testdata/x.json", import.meta.url), "utf8");\n'
        self.assertFalse(crc.reads_code(name, 'import { limit } from "./limits.ts";\n' + vectors))
        self.assertFalse(crc.reads_code(name, 'import.meta.glob("../../../../../api/openapi.json", { eager: true });\n'))
        self.assertFalse(crc.reads_code(name, 'const written = readFileSync(path.join(made, "out.json"), "utf8");\n'
                                              'expect(slow).toEqual(["apps/web/src/play.test.tsx"]);\n'))


class TheList(unittest.TestCase):
    def check(self, files: dict[str, str], allow: str) -> list[str]:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "scripts").mkdir()
            (root / crc.ALLOW).write_text(allow, encoding="utf-8")
            for name, text in files.items():
                (root / name).parent.mkdir(parents=True, exist_ok=True)
                (root / name).write_text(text, encoding="utf-8")
            return crc.problems(root, sorted(files))

    READING = 'raw, err := os.ReadFile("errors.go")\n'

    def test_a_test_reading_code_fails_unless_its_file_is_listed_with_a_reason(self) -> None:
        found = self.check({"a/a_test.go": self.READING}, "# none\n")
        self.assertEqual(len(found), 1)
        self.assertIn("a/a_test.go: reads a source file", found[0])
        self.assertEqual(self.check({"a/a_test.go": self.READING}, "a/a_test.go | every error code is documented\n"), [])
        self.assertIn("has no reason", self.check({"a/a_test.go": self.READING}, "a/a_test.go\n")[0])

    def test_a_listed_file_that_reads_no_code_or_is_gone_fails(self) -> None:
        allow = "a/a_test.go | once read errors.go\n"
        self.assertIn("no longer reads a source file", self.check({"a/a_test.go": "x := 1\n"}, allow)[0])
        self.assertIn("no longer reads a source file", self.check({}, allow)[0])

    def test_a_file_listed_twice_fails(self) -> None:
        allow = "a/a_test.go | one\na/a_test.go | two\n"
        self.assertIn("listed twice", self.check({"a/a_test.go": self.READING}, allow)[0])


if __name__ == "__main__":
    unittest.main()
