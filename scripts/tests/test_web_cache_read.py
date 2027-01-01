# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for the count of the files the web's eslint and prettier caches let a check skip,
# ABOUTME: recorded for the gate audit.
import contextlib
import hashlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import web_cache_read  # noqa: E402

# A stand-in for eslint run with its debug channel on: what it would say of two files skipped, one
# linted and a problem of its own, and the exit status of a run that found a problem.
ESLINT = """
import os, sys
assert os.environ["DEBUG"] == "eslint:eslint-helpers", os.environ.get("DEBUG")
for line in ("2027-01-01T02:38:06.043Z eslint:eslint-helpers Skipping file since it hasn't changed: /w/a.ts",
             "2027-01-01T02:38:06.044Z eslint:eslint-helpers Skipping file since it hasn't changed: /w/b.ts",
             '2027-01-01T02:38:06.053Z eslint:eslint-helpers File "/w/c.ts" read in 1 ms',
             '2027-01-01T02:38:07.621Z eslint:eslint-helpers File "/w/c.ts" linted in 1568 ms',
             "Oops! Something went wrong"):
    print(line, file=sys.stderr)
sys.exit(1)
"""


def flatted(entries):
    """entries, path to its content's checksum, as flatted writes file-entry-cache's file: each
    string and object in one list, referred to by its index."""
    count = len(entries)
    values = [[str(1 + index) for index in range(count)]]
    values += [{"key": str(1 + count + 4 * index), "value": str(2 + count + 4 * index)} for index in range(count)]
    for index, (path, checksum) in enumerate(entries.items()):
        at = 1 + count + 4 * index
        values += [path, {"size": 1, "mtime": 1, "hash": str(at + 2), "data": str(at + 3)}, checksum, {}]
    return json.dumps(values)


class Eslint(unittest.TestCase):
    def test_it_says_how_many_files_the_cache_skipped_and_passes_on_the_rest_and_the_status(self):
        said, errors = [], io.StringIO()
        with mock.patch.object(web_cache_read, "decided", lambda step, reason: said.append((step, reason))), \
                contextlib.redirect_stderr(errors):
            status = web_cache_read.main(["eslint", "--", sys.executable, "-c", ESLINT])
        self.assertEqual(status, 1)
        self.assertEqual(said, [("web-lint", "eslint's cache skipped 2 of 3 files; it linted 1")])
        self.assertEqual(errors.getvalue(), "Oops! Something went wrong\n", "its debug lines kept out")


class Prettier(unittest.TestCase):
    def test_it_counts_the_files_whose_content_the_cache_still_holds_before_the_run(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder / "same.ts").write_text("a\n")
            (folder / "changed.ts").write_text("b\n")
            cache = folder / ".prettier-cache"
            cache.write_text(flatted({str(folder / "same.ts"): hashlib.md5(b"a\n").hexdigest(),
                                      str(folder / "changed.ts"): hashlib.md5(b"was\n").hexdigest(),
                                      str(folder / "gone.ts"): hashlib.md5(b"c\n").hexdigest()}))
            self.assertEqual(web_cache_read.cache_held(cache), (1, 3))
            said = []
            with mock.patch.object(web_cache_read, "decided", lambda step, reason: said.append((step, reason))):
                status = web_cache_read.run_prettier([sys.executable, "-c", "raise SystemExit(2)"], cache)
            self.assertEqual(status, 2)
            self.assertEqual(said, [("web-format-check",
                                     "prettier's cache held 3 files, 1 of them unchanged: it skipped at most 1")])
            self.assertEqual(web_cache_read.cache_held(folder / "none"), (0, 0), "no cache: none held")
            cache.write_text("not json")
            self.assertEqual(web_cache_read.cache_held(cache), (0, 0))


class ColdCache(unittest.TestCase):
    """A cold cache, with a pass to narrow from, reads only what changed since it (the gate audit of
    2027-01-01: an agent's first lint read 2,370 of 2,375 files in 161 s)."""

    def setUp(self):
        self.said = []
        patched = mock.patch.object(web_cache_read, "decided", lambda step, reason: self.said.append((step, reason)))
        patched.start()
        self.addCleanup(patched.stop)
        environment = mock.patch.dict("os.environ", {"AREA_STAMP_CHANGED": "web/apps/web/src/a.ts",
                                                     "AREA_STAMP_PASSED": "passed-tree"})
        environment.start()
        self.addCleanup(environment.stop)

    def test_a_cold_cache_reads_what_changed_and_a_warm_one_or_one_with_no_pass_all(self):
        asked = []

        def scope_of(changed, passed):
            asked.append((changed, passed))
            return ["apps/web/src/a.ts", "apps/web/src/uses-a.ts"], "2 file(s)"
        self.assertEqual(web_cache_read.cold_scope("web-lint", 10, 100, scope_of),
                         ["apps/web/src/a.ts", "apps/web/src/uses-a.ts"])
        self.assertEqual(asked, [(["web/apps/web/src/a.ts"], "passed-tree")])
        self.assertIn("cold (10 of 100 files held)", self.said[0][1])
        self.assertIsNone(web_cache_read.cold_scope("web-lint", 50, 100, scope_of), "half held: warm")
        with mock.patch.dict("os.environ", {"AREA_STAMP_PASSED": ""}):
            self.assertIsNone(web_cache_read.cold_scope("web-lint", 0, 100, scope_of), "no pass to narrow from")
        self.assertIsNone(web_cache_read.cold_scope("web-lint", 0, 100, lambda changed, passed: (["."], "a config")))

    def test_prettier_reads_the_changed_files_there_and_every_one_where_its_configuration_changed(self):
        with tempfile.TemporaryDirectory() as directory:
            web = Path(directory) / "web"
            (web / "src").mkdir(parents=True)
            (web / "src" / "a.ts").write_text("a\n")
            with mock.patch.object(web_cache_read, "WEB", web):
                self.assertEqual(web_cache_read.prettier_scope(["web/src/a.ts", "web/src/gone.ts", "docs/x.md"], "t"),
                                 (["src/a.ts"], "1 changed web file(s)"))
                for config in (".editorconfig", "web/.prettierrc.json", "web/.prettierignore", "web/package.json",
                               "web/apps/web/package.json", "web/package-lock.json"):
                    with self.subTest(config):
                        self.assertEqual(web_cache_read.prettier_scope(["web/src/a.ts", config], "t")[0], ["."])

    def test_a_cold_lint_runs_the_packages_own_lint_on_the_narrowed_files_in_web(self):
        ran = []
        with mock.patch.object(web_cache_read, "eslint_fresh", return_value=0), \
                mock.patch.object(web_cache_read.impact, "web_sources", return_value=["x"] * 100), \
                mock.patch.object(web_cache_read, "eslint_scope", return_value=(["apps/web/src/a.ts"], "1 file(s)")), \
                mock.patch.object(web_cache_read, "run_eslint", lambda command, cwd: ran.append((command, cwd)) or 0):
            self.assertEqual(web_cache_read.main(["eslint", "--", "npm", "run", "lint"]), 0)
        command, cwd = ran[0]
        self.assertEqual(cwd, web_cache_read.WEB)
        self.assertEqual(command[:3], ["npx", "--no-install", "eslint"])
        self.assertIn("--cache", command, "the package's own lint, its cache warmed by the files it reads")
        self.assertEqual(command[-2:], ["--no-warn-ignored", "apps/web/src/a.ts"])

    def test_a_cold_check_with_nothing_to_read_passes_and_a_warm_one_runs_as_it_is(self):
        ran = []
        with mock.patch.object(web_cache_read, "eslint_fresh", return_value=0), \
                mock.patch.object(web_cache_read.impact, "web_sources", return_value=["x"] * 100), \
                mock.patch.object(web_cache_read, "eslint_scope", return_value=([], "nothing eslint reads changed")), \
                mock.patch.object(web_cache_read, "run_eslint", lambda command, cwd: ran.append(command) or 0):
            self.assertEqual(web_cache_read.main(["eslint", "--", "npm", "run", "lint"]), 0)
            self.assertEqual(ran, [])
            with mock.patch.object(web_cache_read, "eslint_fresh", return_value=100):
                self.assertEqual(web_cache_read.main(["eslint", "--", "npm", "run", "lint"]), 0)
            self.assertEqual(ran, [["npm", "run", "lint"]])

    def test_eslints_cache_is_read_as_its_fullest_file(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder / "a.ts").write_text("a\n")
            (folder / "b.ts").write_text("b\n")
            (folder / ".cache_one").write_text(flatted({str(folder / "a.ts"): hashlib.md5(b"a\n").hexdigest()}))
            (folder / ".cache_two").write_text(flatted({str(folder / "a.ts"): hashlib.md5(b"a\n").hexdigest(),
                                                        str(folder / "b.ts"): hashlib.md5(b"b\n").hexdigest()}))
            self.assertEqual(web_cache_read.eslint_fresh(folder), 2)
            self.assertEqual(web_cache_read.eslint_fresh(folder / "none"), 0)


class Wired(unittest.TestCase):
    def test_the_web_lint_and_format_check_run_through_it(self):
        makefile = (ROOT / "Makefile").read_text()
        self.assertIn("web-lint web -- $(PYTHON) scripts/web_cache_read.py eslint -- npm", makefile)
        self.assertIn("web-format-check web .editorconfig -- $(PYTHON) scripts/web_cache_read.py prettier -- npm",
                      makefile)


if __name__ == "__main__":
    unittest.main()
