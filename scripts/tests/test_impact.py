# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: Tests for impact.py: check-pr's integration tier, full web lint and browser tier run only
# ABOUTME: what a change can reach, and everything when a change may reach anything.
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import browser_map  # noqa: E402
import impact  # noqa: E402
from gitrepo import GIT_ENV, Repo  # noqa: E402

REPO = Path(__file__).resolve().parent.parent.parent
PACKAGES = ["./internal/node/media", "./internal/core/scan"]


def integration_files_naming(root: Path, paths: tuple[str, ...]) -> list[str]:
    """The Go files, relative to root, of a folder holding an integration-tagged test (the Makefile's
    INTEGRATION_TEST_FILES), that name one of paths: every one an integration build may compile."""
    folders = {test.parent for top in ("cmd", "internal") for test in (root / top).rglob("*_test.go")
               if re.search(r"(?m)^//go:build integration$", test.read_text())}
    return sorted(str(go.relative_to(root)) for folder in folders for go in folder.glob("*.go")
                  if any(path in go.read_text() for path in paths))


class Integration(unittest.TestCase):
    def setUp(self):
        self.repo = Repo({"internal/node/media/media.go": "package media\n",
                          "internal/node/media/testdata/clip.txt": "a\n",
                          "internal/core/scan/scan.go": "package scan\n",
                          "internal/store/store.go": "package store\n"})
        self.base = self.repo.commit("chore: base")

    def scope(self, *paths: str) -> list[str]:
        deps = {"./internal/node/media": frozenset({"./internal/node/media", "./internal/store"}),
                "./internal/core/scan": frozenset({"./internal/core/scan"})}
        with self.repo.cwd():
            return impact.integration_scope(list(paths), PACKAGES, self.base, lambda _: deps)[0]

    def test_a_package_reaches_the_integration_packages_whose_tests_build_it(self):
        self.assertEqual(self.scope("internal/store/store.go"), ["./internal/node/media"])
        self.assertEqual(self.scope("internal/core/scan/scan.go"), ["./internal/core/scan"])

    def test_a_file_under_a_package_is_the_package_s_though_not_go(self):
        self.assertEqual(self.scope("internal/node/media/testdata/clip.txt"), ["./internal/node/media"])

    def test_what_builds_into_no_go_test_reaches_none(self):
        self.assertEqual(self.scope("docs/a.md", "web/apps/web/src/a.ts", "scripts/check_docs.py"), [])

    def test_the_api_spec_reaches_no_integration_package_and_no_integration_package_reads_it(self):
        # check-pr-verdict-audit-2026-12-20.md, proposal B: "in no Go package" ran all 14 for it.
        self.assertEqual(self.scope("api/openapi.json"), [])
        self.assertEqual(self.scope("api/other.json"), PACKAGES)
        self.assertEqual(integration_files_naming(REPO, impact.READ_BY_NO_INTEGRATION_TEST), [])
        # The check sees a file of an integration package that reads one, tagged or not.
        planted = self.repo.root
        self.repo.write({"internal/node/media/media_integration_test.go":
                         "//go:build integration\n\npackage media\n",
                         "internal/node/media/spec_test.go": 'package media\n\nconst p = "../../../api/openapi.json"\n'})
        self.assertEqual(integration_files_naming(planted, impact.READ_BY_NO_INTEGRATION_TEST),
                         ["internal/node/media/spec_test.go"])

    def test_what_may_reach_any_package_runs_them_all(self):
        self.assertEqual(self.scope("go.mod"), PACKAGES)
        self.assertEqual(self.scope("Makefile"), PACKAGES)
        self.assertEqual(self.scope("scripts/fetch_ffmpeg.py"), PACKAGES, "it pins the tier's FFmpeg")

    def test_a_deleted_package_s_files_are_still_its(self):
        self.repo.commit("refactor: no store", {"internal/store/store.go": None})
        self.assertEqual(self.scope("internal/store/store.go"), ["./internal/node/media"])


class WebLint(unittest.TestCase):
    def scope(self, *paths: str) -> list[str]:
        return impact.web_lint_scope(list(paths), "base",
                                     lambda base, sources: (["apps/web/src/importer.tsx", *sources], ""))[0]

    def test_a_web_source_lints_with_what_its_reach_names(self):
        self.assertEqual(self.scope("web/apps/web/src/a.ts", "docs/a.md"),
                         ["apps/web/src/importer.tsx", "apps/web/src/a.ts"])

    def test_nothing_eslint_reads_lints_nothing(self):
        self.assertEqual(self.scope("docs/a.md", "internal/a.go", "web/apps/web/src/a.css"), [])

    def test_a_configuration_or_a_declaration_lints_everything(self):
        for path in ("web/eslint.config.js", "web/tsconfig.base.json", "web/package-lock.json",
                     "web/apps/web/src/env.d.ts"):
            self.assertEqual(self.scope(path), ["."], path)

    def test_a_reach_that_cannot_tell_lints_everything(self):
        self.assertEqual(impact.web_lint_scope(["web/apps/web/src/a.ts"], "base",
                                               lambda base, sources: (None, "a.ts declares a global"))[0], ["."])


SRC = "web/apps/web/src"
# The base every Reach test changes: a.ts exports two things; b.ts uses one, c.ts the other; d.ts
# passes a's Body on in a declaration of its own, which e.ts uses; index.ts re-exports a by name and
# whole, and f.ts and g.ts use one name of each.
REACH_BASE = {
    f"{SRC}/a.ts": "export type Body = { a: number };\n"
                   "export const make = (a: number): Body => ({ a });\n"
                   "export const count = (a: number): number => a + 1;\n",
    f"{SRC}/b.ts": 'import { make } from "./a.ts";\nexport const b: number = make(1).a;\n',
    f"{SRC}/c.ts": 'import { count } from "./a.ts";\nexport const c: number = count(1);\n',
    f"{SRC}/d.ts": 'import type { Body } from "./a.ts";\nexport const wrap = (body: Body): { body: Body } => ({ body });\n'
                   "export const plain = (n: number): number => n;\n",
    f"{SRC}/e.ts": 'import { wrap } from "./d.ts";\nexport const e: number = wrap({ a: 1 }).body.a;\n',
    f"{SRC}/e2.ts": 'import { plain } from "./d.ts";\nexport const e2: number = plain(1);\n',
    f"{SRC}/index.ts": 'export { make as made } from "./a.ts";\nexport * from "./c.ts";\n',
    f"{SRC}/f.ts": 'import { made } from "./index.ts";\nexport const f: number = made(1).a;\n',
    f"{SRC}/g.ts": 'import { c } from "./index.ts";\nexport const g: number = c;\n',
}


class Reach(unittest.TestCase):
    def setUp(self):
        self.repo = Repo(REACH_BASE)
        self.base = self.repo.commit("chore: base")

    def reach(self, files: dict[str, str | None]) -> list[str] | None:
        self.repo.write(files)
        with self.repo.cwd():
            scoped, why = impact.reach(self.base, [path.removeprefix("web/") for path in files])
        return None if scoped is None else sorted(path.removeprefix("apps/web/src/") for path in scoped)

    def test_a_change_inside_a_body_lints_the_file_alone(self):
        self.assertEqual(self.reach({f"{SRC}/a.ts": REACH_BASE[f"{SRC}/a.ts"].replace("a + 1", "a + 2")}), ["a.ts"])

    def test_an_export_s_changed_type_lints_what_uses_it_and_not_what_uses_another(self):
        changed = REACH_BASE[f"{SRC}/a.ts"].replace("count = (a: number): number", "count = (a: number): string")
        self.assertEqual(self.reach({f"{SRC}/a.ts": changed.replace("a + 1", "`${a}`")}), ["a.ts", "c.ts"],
                         "c.ts uses count, and its own c is declared a number still, so g.ts sees nothing new")

    def test_a_change_passes_through_a_star_re_export(self):
        self.assertEqual(self.reach({f"{SRC}/c.ts": 'import { count } from "./a.ts";\n'
                                                    "export const c: string = String(count(1));\n"}),
                         ["c.ts", "g.ts", "index.ts"], "g.ts uses c through index.ts's export *")

    def test_a_changed_type_follows_a_declaration_naming_it(self):
        changed = REACH_BASE[f"{SRC}/a.ts"].replace("{ a: number }", "{ a: number; b?: string }")
        self.assertEqual(self.reach({f"{SRC}/a.ts": changed}),
                         ["a.ts", "b.ts", "d.ts", "e.ts", "f.ts", "index.ts"],
                         "make and Body changed: b.ts and d.ts use them, e.ts d's wrap of Body, f.ts index's "
                         "made; c.ts, e2.ts and g.ts use none of it")

    def test_a_new_export_lints_nothing_but_its_file(self):
        self.assertEqual(self.reach({f"{SRC}/a.ts": REACH_BASE[f"{SRC}/a.ts"] + "export const more = 1;\n"}),
                         ["a.ts"], "index.ts re-exports only a.ts's make")

    def test_a_deprecation_reaches_what_uses_it(self):
        changed = REACH_BASE[f"{SRC}/a.ts"].replace("export const count", "/** @deprecated Use make. */\nexport const count")
        self.assertIn("c.ts", self.reach({f"{SRC}/a.ts": changed}))

    def test_a_namespace_or_dynamic_import_uses_every_export(self):
        self.repo.commit("chore: more", {f"{SRC}/n.ts": 'import * as a from "./a.ts";\nexport const n: number = a.count(1);\n',
                                         f"{SRC}/l.ts": 'export const l = async (): Promise<number> => (await import("./a.ts")).count(1);\n'})
        self.base = self.repo.git("rev-parse", "HEAD")
        changed = REACH_BASE[f"{SRC}/a.ts"].replace("{ a: number }", "{ a: number; b?: string }")
        reached = self.reach({f"{SRC}/a.ts": changed})
        self.assertIn("n.ts", reached)
        self.assertIn("l.ts", reached)

    def test_a_new_or_undeclarable_file_changes_every_export(self):
        inferred = REACH_BASE[f"{SRC}/a.ts"].replace("(a: number): number => a + 1", "(a: number) => a + 2")
        self.assertEqual(self.reach({f"{SRC}/a.ts": inferred}), ["a.ts", "b.ts", "c.ts", "d.ts", "e.ts", "f.ts", "index.ts"],
                         "count's type is inferred, so every export of a.ts may have changed: e.ts sees Body "
                         "through d.ts's wrap; g.ts uses c.ts's c, declared a number still")

    def test_a_global_lints_everything(self):
        self.assertIsNone(self.reach({f"{SRC}/a.ts": REACH_BASE[f"{SRC}/a.ts"] + "declare global { var x: number }\n"}))

    def test_a_gone_file_lints_what_changed_with_it(self):
        self.assertEqual(self.reach({f"{SRC}/c.ts": None, f"{SRC}/g.ts": None,
                                     f"{SRC}/index.ts": 'export { make as made } from "./a.ts";\n'}),
                         ["f.ts", "index.ts"], "index.ts's export * changed, so each of its exports may have")
        self.assertEqual(self.reach({f"{SRC}/e2.ts": None}), [])


CLIENT = "web/apps/web/src/a.ts"
OTHER = "web/apps/web/src/b.ts"
WORKER = "web/apps/web/src/sw.ts"
SHEET = "web/apps/web/src/poster.css"
SPEC = "web/e2e/shell.spec.ts"


class Browser(unittest.TestCase):
    def setUp(self):
        self.repo = Repo({CLIENT: "1\n", OTHER: "1\n", WORKER: "1\n", "internal/a.go": "package a\n",
                          SHEET: ".poster { color: red; }\n", SPEC: "a\n", ".gitignore": ".dev/\n"})
        self.commit = self.repo.commit("chore: base")
        self.map = self.repo.root / ".dev" / "browser-map"
        self.map.mkdir(parents=True)
        (self.map / browser_map.COMPLETE).write_text(self.commit + "\n")
        (self.map / "modules-client.json").write_text(json.dumps({"assets/a.js": [CLIENT], "assets/b.js": [OTHER]}))
        (self.map / browser_map.SERVICE_WORKER_MODULES).write_text(json.dumps({"sw.js": [WORKER]}))
        for n, (test, tokens, scripts) in enumerate([("chromium a", [], ["assets/a.js"]),
                                                     ("chromium b", ["class:poster", "tag:div"], ["assets/b.js"]),
                                                     ("firefox unvouched", [], None)]):
            (self.map / "chromium").mkdir(exist_ok=True)
            (self.map / "chromium" / f"{n}.json").write_text(json.dumps({"test": test, "tokens": tokens,
                                                                       "scripts": scripts}))

    def scope(self, changes: dict[str, str | None]) -> list[str] | None:
        self.repo.commit("fix: a change", changes)
        with self.repo.cwd():
            return impact.browser_scope(self.map)[0]

    def test_the_scope_chosen_is_recorded_with_why_for_the_audit(self):
        said = []
        with mock.patch.object(impact, "browser_scope", lambda: (None, "no complete browser map")), \
                mock.patch.object(impact, "decided", lambda step, why, out: said.append((step, why))), \
                mock.patch("sys.stdout"):
            impact.main(["browser"])
        self.assertEqual(said, [("browser", "no complete browser map")])

    def test_a_worktree_with_no_map_reads_the_main_checkout_s_under_the_same_ancestor_check(self):
        # The owner, 2026-12-22: an agent's worktree ran every end-to-end test for want of a map.
        tree = Path(tempfile.mkdtemp(prefix="impact-worktree-")) / "agent"
        self.repo.git("worktree", "add", "-q", "-b", "agent", str(tree))
        (tree / CLIENT).write_text("2\n")
        subprocess.run(["git", "-C", str(tree), "commit", "-qam", "fix: a in the worktree"], check=True,
                       env={**os.environ, **GIT_ENV})
        own = tree / ".dev" / "browser-map"
        cwd = os.getcwd()
        try:
            os.chdir(tree)
            self.assertEqual(impact.browser_scope(own)[0], ["chromium a", "firefox unvouched"])
            (self.map / browser_map.COMPLETE).write_text("0" * 40 + "\n")
            self.assertEqual(impact.browser_scope(own), (None, f"the browser map's commit {'0' * 12} is not behind HEAD"))
        finally:
            os.chdir(cwd)

    def test_a_map_whose_commit_yoloai_apply_copied_narrows_from_the_copy(self):
        # The gate audit, 2026-12-29: yoloai apply gave the map's commit a new hash, and every
        # end-to-end test ran because the old one was not behind HEAD.
        main = self.repo.git("rev-parse", "--abbrev-ref", "HEAD")
        self.repo.git("checkout", "-q", "-b", "sandbox")
        mapped = self.repo.commit("fix: b in the sandbox", {OTHER: "2\n"})
        (self.map / browser_map.COMPLETE).write_text(mapped + "\n")
        self.repo.git("checkout", "-q", main)
        # -x words the copy's message apart, so its hash differs as yoloai apply's does.
        self.repo.git("-c", "user.name=t", "-c", "user.email=t@t", "cherry-pick", "-x", mapped)
        self.assertEqual(self.scope({CLIENT: "2\n"}), ["chromium a", "firefox unvouched"])

    def test_a_client_source_runs_the_tests_that_loaded_it(self):
        self.assertEqual(self.scope({CLIENT: "2\n", "docs/a.md": "x\n"}), ["chromium a", "firefox unvouched"])

    def test_a_change_of_types_alone_runs_no_test_its_chunk_loaded(self):
        mapped = self.repo.commit("chore: a is code", {CLIENT: "export const a = 1;\n"})
        (self.map / browser_map.COMPLETE).write_text(mapped + "\n")
        self.assertEqual(self.scope({CLIENT: "export const a: number = 1;\n"}), ["firefox unvouched"])

    def test_the_change_is_read_from_the_map_s_commit_not_check_pr_s_base(self):
        self.repo.commit("fix: b, checked before", {OTHER: "2\n"})
        self.assertEqual(self.scope({CLIENT: "2\n"}), ["chromium a", "chromium b", "firefox unvouched"])

    def test_what_the_map_cannot_place_runs_every_test(self):
        for path, why in (("internal/a.go", "the server changed"), ("web/e2e/pages.ts", "every spec's helpers"),
                          (WORKER, "every page registers the service worker"),
                          ("web/apps/web/src/new.ts", "no chunk holds a new file"),
                          ("web/apps/web/vite.config.ts", "the build's configuration")):
            self.setUp()
            self.assertIsNone(self.scope({path: "changed\n"}), why)

    def test_a_file_only_unit_tests_load_runs_no_test_and_one_a_page_may_load_runs_every_one(self):
        # The gate audit of 2026-12-28: a unit test's helper, in no build and loaded by no spec, ran every
        # end-to-end test, 178 s; the owner agreed it runs none (2026-12-28).
        helper, deeper = "web/apps/web/src/test-app.tsx", "web/apps/web/src/test-app-fixtures.ts"
        unit = {"web/apps/web/src/a.test.tsx": 'import { app } from "./test-app.tsx";\n',
                helper: 'import { fixture } from "./test-app-fixtures";\n', deeper: "export const fixture = 1;\n"}
        self.repo.commit("test: a helper", unit)
        self.assertEqual(self.scope({helper: 'import { fixture } from "./test-app-fixtures";\n// 2\n'}),
                         ["firefox unvouched"], "a helper only a unit test loads: no test the map vouches for")
        self.assertEqual(self.scope({deeper: "export const fixture = 2;\n"}), ["firefox unvouched"], "through a helper")
        for loader, why in (("web/apps/web/src/main.tsx", "a build's source loads it"),
                            ("web/e2e/pages.ts", "a spec's helper loads it"),
                            ("web/apps/web/src/test-worker.ts", "a page's worker names it"),
                            ("web/apps/web/index.html", "a page's entry")):
            self.setUp()
            self.repo.commit("test: a helper", unit)
            named = "/src/test-app-fixtures.ts" if loader.endswith(".html") else "./test-app-fixtures.ts"
            named = "../apps/web/src/test-app-fixtures.ts" if loader.startswith("web/e2e") else named
            self.repo.commit("feat: loaded", {loader: f'new URL("{named}", import.meta.url);\n'})
            self.assertIsNone(self.scope({deeper: "export const fixture = 2;\n"}), why)

    def test_the_api_s_spec_is_placed_by_the_client_made_of_it(self):
        # The gate audit of 2026-12-28: the spec changed with its client and ran every test, 180 s.
        self.assertEqual(self.scope({"api/openapi.json": "{}\n"}), ["firefox unvouched"], "the spec alone")
        self.setUp()
        self.assertEqual(self.scope({"api/openapi.json": "{}\n", CLIENT: "2\n"}), ["chromium a", "firefox unvouched"],
                         "with the client made of it")

    def test_a_stylesheet_runs_the_tests_whose_pages_drew_what_its_changed_rules_select(self):
        self.assertEqual(self.scope({SHEET: ".poster { color: blue; }\n"}), ["chromium b", "firefox unvouched"])

    def test_a_new_stylesheet_or_a_rule_for_every_page_runs_every_test(self):
        self.assertIsNone(self.scope({"web/apps/web/src/new.css": ".poster { color: red; }\n"}))
        self.setUp()
        self.assertIsNone(self.scope({SHEET: ".poster { color: red; }\n:root { --a: 1; }\n"}))

    def test_a_changed_spec_runs_whole_beside_the_tests_the_map_names(self):
        self.assertEqual(self.scope({SPEC: "b\n", CLIENT: "2\n"}), ["chromium a", "firefox unvouched", "shell.spec.ts"])
        self.setUp()
        self.assertEqual(self.scope({SPEC: None, "web/e2e/acceptance.spec.ts": "x\n"}), ["firefox unvouched"])

    def test_given_paths_and_a_tree_it_places_those_changes_as_they_differ_from_that_tree(self):
        # make check's end-to-end step asks from the tree it last passed on (e2e_reached.py).
        self.repo.commit("fix: b, since the map", {OTHER: "2\n", SHEET: ".poster { color: blue; }\n"})
        with self.repo.cwd():
            passed = self.repo.git("write-tree")
            self.repo.write({CLIENT: "2\n"})
            self.assertEqual(impact.browser_scope(self.map, paths=[CLIENT], since=passed)[0],
                             ["chromium a", "firefox unvouched"], "not b, changed before the pass")
            self.repo.write({SHEET: ".poster { color: blue; }\n"})
            self.assertEqual(impact.browser_scope(self.map, paths=[SHEET], since=passed)[0], ["firefox unvouched"],
                             "the sheet is as it was at the pass: no rule changed since")

    def test_a_map_stamped_with_a_tree_narrows_from_that_tree_alone(self):
        # make check's whole run on a tree with uncommitted changes records a map of that tree
        # (e2e_reached.tree_map; the owner, 2027-01-01: "go with your recommendations").
        with self.repo.cwd():
            self.repo.write({OTHER: "2\n"})
            mapped = self.repo.git("write-tree").strip()
            (self.map / browser_map.COMPLETE).write_text(mapped + "\n")
            self.repo.write({CLIENT: "2\n"})
            self.assertEqual(impact.browser_scope(self.map, paths=[CLIENT], since=mapped)[0],
                             ["chromium a", "firefox unvouched"])
            self.assertIsNone(impact.browser_scope(self.map, paths=[CLIENT], since=self.commit)[0],
                              "from another tree, a tree's map is no commit behind HEAD")
            self.assertIsNone(impact.browser_scope(self.map)[0], "check-pr's reading, of no since")

    def test_a_map_of_no_commit_behind_head_runs_every_test(self):
        (self.map / browser_map.COMPLETE).write_text("0" * 40 + "\n")
        self.assertIsNone(self.scope({CLIENT: "2\n"}))
        (self.map / browser_map.COMPLETE).unlink()
        self.assertIsNone(self.scope({CLIENT: "3\n"}))


class Wiring(unittest.TestCase):
    MAKEFILE = (REPO / "Makefile").read_text()

    def recipe(self, target: str) -> str:
        found = re.search(rf"(?ms)^{re.escape(target)}:.*?\n\n", self.MAKEFILE)
        assert found is not None, target
        return found.group(0)

    def test_check_pr_s_whole_steps_run_what_the_change_reaches_and_everything_by_hand(self):
        lint = self.recipe("web-lint-full")
        self.assertIn("scripts/impact.py web-lint --base '$(BASE)')\" || files=.", lint)
        self.assertIn("elif [ -z '$(BASE)' ]; then npm --prefix web run --silent lint:full", lint)
        integration = self.recipe("test-integration")
        self.assertIn("scripts/impact.py integration --base '$(BASE)' $(INTEGRATION_PACKAGES))\" ||", integration)
        self.assertIn('test-integration-run INTEGRATION_PACKAGES="$$packages"', integration)

    def test_a_narrowed_browser_run_records_no_map_and_a_whole_one_does(self):
        browser = self.recipe("test-browser")
        self.assertIn('only="$$($(PYTHON) scripts/impact.py browser)" || only=all', browser)
        narrowed = browser.split("*) ", 1)[1]
        self.assertIn('ORPHEUM_E2E_ONLY="$$only" $(MAKE) --no-print-directory browser-tier', narrowed)
        self.assertNotIn("ORPHEUM_BROWSER_MAP_DIR", narrowed)
        # Made beside the kept map, which a failed run leaves standing (proposal C), and put in place by
        # emptying the folder, never removing it: in check-pr's tree it is a link to the working tree's.
        whole = browser.split("all) ", 1)[1].split(";;", 1)[0]
        self.assertIn('ORPHEUM_BROWSER_MAP_DIR="$$next" $(MAKE) --no-print-directory browser-tier && ', whole)
        self.assertLess(whole.index("browser-tier"), whole.index("find $(BROWSER_MAP_DIR)/ -mindepth 1 -delete"))
        self.assertNotIn("rm -rf $(BROWSER_MAP_DIR)", browser)


if __name__ == "__main__":
    unittest.main()
