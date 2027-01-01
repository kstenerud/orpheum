# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for revert_red_web.py: an added web file is probed against the tests that import
# ABOUTME: it, found before its revert deletes it, not the whole suite (D279).
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import check_revert_red as rr  # noqa: E402
import revert_red_web as web  # noqa: E402
from gitrepo import Repo  # noqa: E402

SRC = "web/apps/web/src"
FILES = {
    f"{SRC}/sign.tsx": "export function Sign() { return null; }\n",
    f"{SRC}/row.tsx": 'import { Sign } from "./sign.tsx";\nexport const Row = Sign;\n',
    f"{SRC}/list.tsx": 'export { Row } from "./row.tsx";\n',
    f"{SRC}/list.test.tsx": 'import { Row } from "./list.tsx";\nRow;\n',
    f"{SRC}/row.test.tsx": 'import { Row } from "./row";\nRow;\n',
    f"{SRC}/other.test.tsx": 'import "./other.tsx";\n',
    f"{SRC}/other.tsx": "export {};\n",
    "web/packages/sdk/src/api.test.ts": 'import { x } from "../../../apps/web/src/sign.tsx";\nx;\n',
}


class ImportingTests(unittest.TestCase):
    def test_the_tests_that_import_a_file_directly_or_through_others_and_no_other(self):
        repo = Repo(FILES)
        self.assertEqual(web.importing_tests(str(repo.root), f"{SRC}/sign.tsx"),
                         ["apps/web/src/list.test.tsx", "apps/web/src/row.test.tsx", "packages/sdk/src/api.test.ts"])
        self.assertEqual(web.importing_tests(str(repo.root), f"{SRC}/other.tsx"), ["apps/web/src/other.test.tsx"])

    def test_a_file_no_test_imports_or_that_is_not_there_has_no_scope(self):
        repo = Repo({**FILES, f"{SRC}/alone.tsx": "export {};\n"})
        self.assertIsNone(web.added_file_scope(str(repo.root), f"{SRC}/alone.tsx"))
        self.assertIsNone(web.added_file_scope(str(repo.root), f"{SRC}/missing.tsx"))
        scope = web.added_file_scope(str(repo.root), f"{SRC}/other.tsx")
        self.assertEqual(scope, [*web.PROBE_RUN, "apps/web/src/other.test.tsx"])


class ChangedFileOrder(unittest.TestCase):
    def test_a_changed_web_files_probe_runs_its_direct_tests_then_the_type_check_before_its_related_set(self):
        # The test-regime audit of 2026-10-31, R3: eight files' related runs, 110-140 s green each,
        # came before a type check red in 30 s.
        repo = Repo(FILES)
        path = f"{SRC}/sign.tsx"
        with repo.cwd():
            runs = [attempt.command for attempt in rr.attempts_for(rr.Change(path, "M"), rr.scope_for(path))]
        direct = web.importing_tests(str(repo.root), path, depth=1)
        self.assertEqual(runs[:3], [*([[*web.PROBE_RUN, *direct]] if direct else []), rr.TYPECHECK,
                                    rr.scope_for(path)][:3])
        self.assertEqual(runs.count(rr.TYPECHECK), 1, "the type check once, early")

    def test_the_tests_its_commits_wrote_that_reach_it_run_first_browser_mode_after_the_type_check(self):
        # revert-red-cost-2026-12-19.md, proposal 2: `vitest related` was 69% of a run's probing.
        repo = Repo(FILES)
        base = repo.commit("chore: base")
        path = f"{SRC}/sign.tsx"
        repo.commit("feat(web): a sign that says more\n\nIt said nothing.", {
            path: "export function Sign() { return 'more'; }\n",
            f"{SRC}/sign-more.test.tsx": 'import { Row } from "./row.tsx";\nRow;\n',
            f"{SRC}/sign.browser.test.tsx": 'import { Sign } from "./sign.tsx";\nSign;\n',
            f"{SRC}/other.test.tsx": 'import "./other.tsx";\n// changed\n',
        })
        with repo.cwd():
            runs = [attempt.command for attempt in rr.attempts_for(rr.Change(path, "M"), rr.scope_for(path),
                                                                   base, "HEAD")]
            unrelated = [attempt.command for attempt in rr.attempts_for(rr.Change(f"{SRC}/list.tsx", "M"),
                                                                        rr.scope_for(f"{SRC}/list.tsx"), base, "HEAD")]
        browser = [*web.BROWSER_PROBE_RUN, "apps/web/src/sign.browser.test.tsx"]
        self.assertEqual(runs[0], [*web.PROBE_RUN, "apps/web/src/sign-more.test.tsx"])
        # A browser-mode run costs minutes, the type check 30 s (dependency-graph-audit-2026-12-20.md).
        self.assertEqual(runs[runs.index(rr.TYPECHECK) + 1], browser, "browser mode right after the type check")
        self.assertLess(runs.index(browser), runs.index(rr.scope_for(path)), "related still after")
        self.assertFalse(any("apps/web/src/other.test.tsx" in run for run in runs),
                         "a test of the batch that does not reach it is not its")
        # list.tsx reaches none of the batch's tests' imports: its runs begin as before.
        self.assertEqual(unrelated[0], [*web.PROBE_RUN, "apps/web/src/list.test.tsx"])


class CommitsOwnTests(unittest.TestCase):
    def test_a_test_another_commit_of_the_batch_wrote_is_not_run_first(self):
        # dependency-graph-audit-2026-12-20.md: the whole batch's tests were 141 of a file's first run.
        repo = Repo(FILES)
        # A base of its own: the batch's tests are cached by base and head, and a base another test made
        # alike would hand it that test's.
        base = repo.commit("chore: the base of a batch of two commits")
        path = f"{SRC}/sign.tsx"
        repo.commit("feat(web): a sign that says more\n\nIt said nothing.", {
            path: "export function Sign() { return 'more'; }\n",
            f"{SRC}/sign-more.test.tsx": 'import { Row } from "./row.tsx";\nRow;\n',
        })
        repo.commit("test(web): a row of signs", {
            f"{SRC}/sign-row.test.tsx": 'import { Sign } from "./sign.tsx";\nSign;\n',
        })
        with repo.cwd():
            runs = [attempt.command for attempt in rr.attempts_for(rr.Change(path, "M"), rr.scope_for(path),
                                                                   base, "HEAD")]
        # sign-row.test.tsx imports it, so it runs with the tests importing it, not before them.
        self.assertEqual(runs[0], [*web.PROBE_RUN, "apps/web/src/sign-more.test.tsx"])


class NameReach(unittest.TestCase):
    """The tests using a name a file changed, which `vitest related`, following files, outnumbers: 501
    test files for a change nine use (dependency-graph-audit-2026-12-20.md, step 3)."""

    def test_the_tests_using_what_it_changed_run_after_the_type_check_and_before_related(self):
        repo = Repo(FILES)
        base = repo.commit("chore: the base of a change some tests use by name")
        path = f"{SRC}/sign.tsx"
        repo.commit("feat(web): a sign that says more\n\nIt said nothing.", {
            path: "export function Sign() { return 'more'; }\n",
            f"{SRC}/sign-more.test.tsx": 'import { Row } from "./row.tsx";\nRow;\n',
            f"{SRC}/sign-named.test.tsx": 'import { Row } from "./list.tsx";\nRow;\n',
        })
        reach = {path: ("apps/web/src/list.test.tsx", "apps/web/src/sign-named.test.tsx",
                        "apps/web/src/sign.browser.test.tsx", "packages/sdk/src/api.test.ts")}
        with repo.cwd(), mock.patch.object(rr, "web_reach", return_value=reach):
            runs = [attempt.command for attempt in rr.attempts_for(rr.Change(path, "M"), rr.scope_for(path),
                                                                   base, "HEAD")]
        # Its commits' tests by the names they use: sign-named uses Sign through the barrel, sign-more
        # imports it and uses none of what changed.
        self.assertEqual(runs[0], [*web.PROBE_RUN, "apps/web/src/sign-named.test.tsx"])
        named = [*web.PROBE_RUN, "apps/web/src/list.test.tsx"]
        self.assertIn(named, runs, "api.test.ts ran as importing it, the browser-mode one is left to its runs")
        self.assertGreater(runs.index(named), runs.index(rr.TYPECHECK))
        self.assertLess(runs.index(named), runs.index(rr.scope_for(path)), "related still after, for a green")

    def test_a_reach_that_cannot_tell_or_reaches_every_test_leaves_the_runs_as_they_were(self):
        for reach, first in ((None, "apps/web/src/sign-more.test.tsx"), (web.WIDE, "apps/web/src/sign-named.test.tsx")):
            with self.subTest(reach):
                own, _ = web.batch_tests_first(".", f"{SRC}/sign.tsx", ("apps/web/src/sign-more.test.tsx",
                                                                        "apps/web/src/sign-named.test.tsx"), reach)
                if reach is None:
                    self.assertEqual(own, [])  # no tree here: nothing imports it
                else:
                    self.assertIn(first, own[0].command, "every batch test reaches it")
                self.assertEqual(web.named_tests(f"{SRC}/sign.tsx", reach, set()), [])

    def test_the_branchs_reach_is_read_once_and_given_by_file(self):
        calls = []

        def reached(paths, by):
            calls.append(paths)
            by.update({"apps/web/src/a.test.ts": ["apps/web/src/a.ts", "packages/sdk/src/b.ts"],
                       "apps/web/src/c.test.ts": ["packages/sdk/src/b.ts"], "apps/web/src/a.ts": ["apps/web/src/a.ts"]})
            return ["apps/web/src/a.test.ts", "apps/web/src/c.test.ts"], ""

        changed = ["web/apps/web/src/a.ts", "web/packages/sdk/src/b.ts", "web/apps/web/src/d.ts",
                   "web/apps/web/src/e.d.ts"]
        reach = web.name_reach("the reach's base", "HEAD", changed, reached)
        self.assertIs(web.name_reach("the reach's base", "HEAD", changed, reached), reach)
        self.assertEqual(calls, [["apps/web/src/a.ts", "packages/sdk/src/b.ts", "apps/web/src/d.ts"]])
        self.assertEqual(reach, {"web/apps/web/src/a.ts": ("apps/web/src/a.test.ts",),
                                 "web/packages/sdk/src/b.ts": ("apps/web/src/a.test.ts", "apps/web/src/c.test.ts"),
                                 "web/apps/web/src/d.ts": ()})
        self.assertIsNone(web.name_reach("a base it cannot read", "HEAD", changed, lambda paths, by: (None, "no")))
        self.assertEqual(web.name_reach("a base every test is reached from", "HEAD", changed,
                                        lambda paths, by: ([web.WIDE], "a setup file")), web.WIDE)


class ShippedSourceReaders(unittest.TestCase):
    """The Go tests that read every shipped source as text run for a web or shell file's revert:
    check-pr called en-lab.ts green on revert though the owner's-domains guard fails with it reverted
    (2026-10-31)."""

    def test_a_web_or_shell_files_probe_runs_them_after_its_own_tests_and_before_the_wide_run(self):
        repo = Repo({**FILES, "install.sh": "echo hello\n"})
        guards = [rr.go_test(package, tests=[test]) for package, test in rr.GO_SHIPPED_SOURCE_READERS]
        for path, first in ((f"{SRC}/sign.tsx", rr.scope_for(f"{SRC}/sign.tsx")),
                            ("install.sh", [*rr.PY_TESTS_COMMAND, "scripts/tests/test_install_script.py"])):
            with self.subTest(path), repo.cwd():
                runs = [attempt.command for attempt in rr.attempts_for(rr.Change(path, "M"), first)]
                for guard in guards:
                    self.assertIn(guard, runs)
                    self.assertGreater(runs.index(guard), runs.index(first))
                    wide = rr.wide_scope(path)
                    if wide is not None and wide in runs:
                        self.assertLess(runs.index(guard), runs.index(wide))

    def test_each_one_named_is_a_test_in_its_package(self):
        # A run of a name no test has passes, matching nothing, so a renamed guard would go unnoticed.
        root = Path(__file__).resolve().parents[2]
        for package, test in rr.GO_SHIPPED_SOURCE_READERS:
            sources = "".join(file.read_text(encoding="utf-8") for file in (root / package).glob("*_test.go"))
            self.assertIn(f"func {test}(t *testing.T)", sources, f"{package} has no {test}")


class AddedFileProbe(unittest.TestCase):
    def test_an_added_web_file_is_probed_first_against_the_tests_importing_it(self):
        repo = Repo({path: text for path, text in FILES.items() if not path.endswith("sign.tsx")})
        base = repo.commit("chore: base")
        repo.commit("feat(web): a sign\n\nThere was none.", {f"{SRC}/sign.tsx": FILES[f"{SRC}/sign.tsx"]})
        ran: list[list[str]] = []

        # A probe's test runs go through run_whole_group (revert_red_run.py); its git through subprocess.
        # They fail only while the added file is gone, as tests that notice it do (A45).
        def fake_run(command, _cwd, _timeout, _env=None):
            ran.append(list(command))
            failed = 0 if (repo.root / SRC / "sign.tsx").exists() else 1
            return subprocess.CompletedProcess(command, failed, "FAIL apps/web/src/row.test.tsx", "")

        with repo.cwd(), mock.patch.object(rr, "run_whole_group", side_effect=fake_run), \
                mock.patch.object(rr, "browser_tier_command", return_value=["make", "browser-tier"]):
            outcome = rr.probe_unclaimed(str(repo.root), base, "HEAD", rr.Change(f"{SRC}/sign.tsx", "A"), 60)
        self.assertEqual(ran[0], [*web.PROBE_RUN, "apps/web/src/list.test.tsx", "apps/web/src/row.test.tsx",
                                  "packages/sdk/src/api.test.ts"])
        # The test file that failed once more with the file back, which passes, so the red stands;
        # never the whole suite (the owner, 2026-10-28: only the tests that failed run again).
        self.assertEqual((outcome.verdict, ran[1:]), ("RED_TEST", [[*web.PROBE_RUN, "apps/web/src/row.test.tsx"]]),
                         "red from the importing tests, no whole suite")
        self.assertTrue((repo.root / SRC / "sign.tsx").exists(), "the file is put back")


if __name__ == "__main__":
    unittest.main()


class ModulesRead(unittest.TestCase):
    """What a vitest run of some tests reads: their imports, relative and through the workspace's
    packages, and the configurations; unknown when a test's module reads files by path."""

    def test_the_tests_imports_through_relative_paths_and_packages_and_the_configuration(self):
        repo = Repo({**FILES, f"{SRC}/uses-sdk.test.tsx": 'import { x } from "@orpheum/sdk";\nx;\n',
                     "web/packages/sdk/package.json": '{"exports": {".": "./src/index.ts"}}\n',
                     "web/packages/sdk/src/index.ts": 'export * from "./x.ts";\n',
                     "web/packages/sdk/src/x.ts": "export const x = 1;\n",
                     "web/vitest.config.ts": 'import "./e2e/timings.ts";\n',
                     "web/e2e/timings.ts": 'import "node:fs";\n'})
        root = str(repo.root)
        self.assertEqual(web.modules_read(root, ["apps/web/src/list.test.tsx"]),
                         [f"{SRC}/list.test.tsx", f"{SRC}/list.tsx", f"{SRC}/row.tsx", f"{SRC}/sign.tsx",
                          "web/e2e/timings.ts", "web/packages/sdk/package.json", "web/vitest.config.ts"])
        self.assertEqual(web.modules_read(root, ["apps/web/src/uses-sdk.test.tsx"]),
                         [f"{SRC}/uses-sdk.test.tsx", "web/e2e/timings.ts", "web/packages/sdk/package.json",
                          "web/packages/sdk/src/index.ts", "web/packages/sdk/src/x.ts", "web/vitest.config.ts"])

    def test_a_packages_module_by_its_subpath_and_a_setup_file_its_configuration_names(self):
        # dependency-graph-audit-2026-12-20.md, step 2: the SDK's modules are imported by their own
        # paths, and a setup file is named by a string, not imported; a key missing either keeps a
        # red that has gone stale.
        repo = Repo({**FILES, f"{SRC}/uses-sdk.test.tsx": 'import { x } from "@orpheum/sdk/x";\nimport "@orpheum/sdk/test-y";\nx;\n',
                     "web/packages/sdk/package.json": '{"exports": {"./*": "./src/*.ts", "./test-*": null}}\n',
                     "web/packages/sdk/src/x.ts": 'import { z } from "./z.ts";\nexport const x = z;\n',
                     "web/packages/sdk/src/z.ts": "export const z = 1;\n",
                     "web/packages/sdk/src/test-y.ts": "export {};\n",
                     "web/vitest.config.ts": 'export default { test: { setupFiles: ["./apps/web/src/mounts.setup.ts"] } };\n',
                     f"{SRC}/mounts.setup.ts": 'import "./sign.tsx";\n'})
        self.assertEqual(web.modules_read(str(repo.root), ["apps/web/src/uses-sdk.test.tsx"]),
                         [f"{SRC}/mounts.setup.ts", f"{SRC}/sign.tsx", f"{SRC}/uses-sdk.test.tsx",
                          "web/packages/sdk/package.json", "web/packages/sdk/src/x.ts", "web/packages/sdk/src/z.ts",
                          "web/vitest.config.ts"])

    def test_a_test_whose_modules_read_files_by_path_or_that_is_not_there_reads_what_is_unknown(self):
        repo = Repo({**FILES, f"{SRC}/reads.test.ts": 'import { readFileSync } from "node:fs";\nreadFileSync;\n',
                     f"{SRC}/globs.test.ts": 'import "./globbed.ts";\n',
                     f"{SRC}/globbed.ts": 'export const all = import.meta.glob("./*.ts");\n'})
        root = str(repo.root)
        self.assertIsNone(web.modules_read(root, ["apps/web/src/reads.test.ts"]))
        self.assertIsNone(web.modules_read(root, ["apps/web/src/globs.test.ts"]))
        self.assertIsNone(web.modules_read(root, ["apps/web/src/missing.test.ts"]))

    def test_a_test_reading_files_by_literal_names_beside_it_reads_them_wherever_they_are(self):
        # The gate audit of 2027-01-01: 6 of the 9 reading modules a type check red's tests reached
        # read the API's document or a fixture by a literal name.
        repo = Repo({**FILES, f"{SRC}/api.test.ts":
                     'import { readFileSync, writeFileSync } from "node:fs";\nimport path from "node:path";\n'
                     'import "./sign.tsx";\n'
                     'const doc = readFileSync(path.join(import.meta.dirname, "../../../../api", "openapi.json"));\n'
                     'const page = readFileSync(new URL("./row.tsx", import.meta.url), "utf8");\n'
                     'writeFileSync(somewhere, doc + page);\n',
                     "api/openapi.json": "{}\n"})
        self.assertEqual(web.modules_read(str(repo.root), ["apps/web/src/api.test.ts"]),
                         ["api/openapi.json", f"{SRC}/api.test.ts", f"{SRC}/row.tsx", f"{SRC}/sign.tsx"])

    def test_a_read_no_literal_names_leaves_what_is_read_unknown(self):
        reads = {
            "alias": 'import { readFileSync as read } from "node:fs";\nread(new URL("./x", import.meta.url));\n',
            "namespace": 'import * as fs from "node:fs";\nfs.readFileSync(new URL("./x", import.meta.url));\n',
            "actual": 'const fs = await vi.importActual("node:fs");\n',
            "template": 'import { readFileSync } from "node:fs";\n'
                        'readFileSync(new URL(`./${name}`, import.meta.url));\n',
            "listing": 'import { readdirSync } from "node:fs";\nreaddirSync(path.join(web, kind));\n',
        }
        repo = Repo({**FILES, **{f"{SRC}/{kind}.test.ts": text for kind, text in reads.items()}})
        for kind in reads:
            with self.subTest(kind):
                self.assertIsNone(web.modules_read(str(repo.root), [f"apps/web/src/{kind}.test.ts"]))


class TypeCheckReads(unittest.TestCase):
    """What a type check red over reverted files rests on: the files importing them, what those
    import, the configurations and what declares for every file; not the rest of the client."""

    def test_the_importers_their_imports_and_what_declares_for_every_file_and_no_other(self):
        repo = Repo({**FILES,
                     f"{SRC}/shapes.ts": "export const shape = 1;\n",
                     f"{SRC}/row.tsx": 'import { Sign } from "./sign.tsx";\nimport { shape } from "./shapes.ts";\n'
                                       "export const Row = Sign ?? shape;\n",
                     f"{SRC}/globals.d.ts": "declare const build: string;\n",
                     f"{SRC}/augments.ts": 'declare module "vitest" {}\n',
                     "web/tsconfig.json": "{}\n",
                     "web/apps/web/tsconfig.app.json": "{}\n",
                     f"{SRC}/apart.ts": "export const apart = 1;\n"})
        repo.commit("chore: base")
        reads = web.type_check_reads(str(repo.root), [f"{SRC}/sign.tsx"])
        self.assertIsNotNone(reads)
        for read in (f"{SRC}/sign.tsx", f"{SRC}/row.tsx", f"{SRC}/list.tsx", f"{SRC}/list.test.tsx",
                     f"{SRC}/row.test.tsx", "web/packages/sdk/src/api.test.ts", f"{SRC}/shapes.ts",
                     f"{SRC}/globals.d.ts", f"{SRC}/augments.ts", "web/tsconfig.json",
                     "web/apps/web/tsconfig.app.json"):
            self.assertIn(read, reads)
        for apart in (f"{SRC}/apart.ts", f"{SRC}/other.tsx", f"{SRC}/other.test.tsx"):
            self.assertNotIn(apart, reads)

    def test_a_path_not_a_web_file_of_the_tree_rests_on_what_is_unknown(self):
        repo = Repo({**FILES, "internal/x.go": "package x\n"})
        repo.commit("chore: base")
        self.assertIsNone(web.type_check_reads(str(repo.root), [f"{SRC}/missing.tsx"]))
        self.assertIsNone(web.type_check_reads(str(repo.root), ["internal/x.go"]))
        self.assertIsNone(web.type_check_reads(str(repo.root), []))
