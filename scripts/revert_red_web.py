# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: revert-red's web scope for a file the branch added: the test files that import it, read
# ABOUTME: from the import graph before the probe deletes it, which vitest's own graph then cannot.
"""The tests that can notice an added web file, found before its revert deletes it (D279).

A file the branch modified is scoped by `vitest related`, which follows vitest's own import graph to
the tests that import it. A file the branch *added* is reverted by deleting it, and `vitest related`
cannot follow a file that is not there: it found nothing, so every added component fell through to
the whole web suite, about a minute each, five of them in one batch (2026-10-11). Read from the tree
while the file is still in it, the relative imports (`./x.tsx`, `../y.ts`) give the same answer in
milliseconds, and the probe runs just those tests. When none is found the probe goes on as before,
widening to the whole suite, so this only ever makes a red come sooner.
"""

from __future__ import annotations

import json
import re
import threading
from collections.abc import Callable
from types import ModuleType
from pathlib import Path

from revert_red_attempts import TS_SOURCE, Attempt
from revert_red_commands import vitest
from revert_red_tags import TYPECHECK

# A relative import or re-export: `from "./x.tsx"`, `import "./x.css"`, `import("./x.ts")`.
RELATIVE_IMPORT = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}/[^"']+)["']""")
SOURCE_GLOBS = ("packages/*/src/**/*.ts", "packages/*/src/**/*.tsx", "apps/*/src/**/*.ts", "apps/*/src/**/*.tsx")
TEST_FILE = re.compile(r"\.test\.tsx?$")
RESOLVE_SUFFIXES = ("", ".ts", ".tsx", "/index.ts", "/index.tsx")


def _resolve(importer: Path, specifier: str) -> Path | None:
    base = (importer.parent / specifier)
    for suffix in RESOLVE_SUFFIXES:
        candidate = Path(str(base) + suffix)
        if candidate.is_file():
            return candidate.resolve()
    return None


def importing_tests(tree: str, path: str, depth: int | None = None) -> list[str]:
    """The test files under web/ that import `path` (relative to the tree), directly or through other
    files, by relative imports; relative to web/, sorted. Empty when none does, or `path` is not a
    file of the tree. `depth` 1 keeps only the tests importing `path` itself, as the spot check
    does (spot_check.py); None follows every importer."""
    web = Path(tree) / "web"
    target = (Path(tree) / path).resolve()
    if not target.is_file():
        return []
    importers: dict[Path, set[Path]] = {}
    for pattern in SOURCE_GLOBS:
        for source in web.glob(pattern):
            if "node_modules" in source.parts:
                continue
            try:
                text = source.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            for specifier in RELATIVE_IMPORT.findall(text):
                imported = _resolve(source, specifier)
                if imported is not None:
                    importers.setdefault(imported, set()).add(source.resolve())
    seen = {target}
    frontier = [target]
    level = 0
    while frontier and (depth is None or level < depth):
        level += 1
        following = []
        for current in frontier:
            for importer in importers.get(current, ()):
                if importer not in seen:
                    seen.add(importer)
                    following.append(importer)
        frontier = following
    web_root = web.resolve()
    return sorted(str(found.relative_to(web_root)) for found in seen
                  if found != target and TEST_FILE.search(found.name))


# The web client's own packages, by the name its files import them by and the subpath after it, at
# the module their package.json's "exports" give for it: `@orpheum/player`, `@orpheum/sdk/session`.
WORKSPACE_IMPORT = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(?\s*)["']@orpheum/([\w-]+)((?:/[\w./-]+)?)["']""")
# A module a run's configuration names by its path, relative to web/: a setup file.
CONFIGURED_MODULE = re.compile(r"""["'](\./[\w./-]+\.tsx?)["']""")
# What every vitest run reads besides its tests' modules: the configurations, with what they import,
# and what installs the packages.
RUN_CONFIGURATION = ("vitest.config.ts", "vitest.browser.config.ts", "apps/web/vite.config.ts", "package.json",
                     "package-lock.json", "tsconfig.json", "tsconfig.base.json", "apps/web/package.json",
                     "apps/web/tsconfig.json", "packages/sdk/package.json", "packages/sdk/tsconfig.json",
                     "packages/sdk-web/package.json", "packages/sdk-web/tsconfig.json",
                     "packages/player/package.json", "packages/player/tsconfig.json")
# A module that reads files no import names: what it reads cannot be known from its imports.
READS_UNNAMED = re.compile(r"""["']node:fs(?:/promises)?["']|import\.meta\.glob""")


def _imported(web: Path, source: Path, text: str) -> list[Path]:
    """The web files source imports: relatively, or a workspace package's entry point."""
    found = [imported for specifier in RELATIVE_IMPORT.findall(text)
             if (imported := _resolve(source, specifier.split("?", 1)[0])) is not None]
    for package, subpath in WORKSPACE_IMPORT.findall(text):
        entry = workspace_module(web, package, subpath)
        if entry is not None and entry.is_file():
            found.append(entry.resolve())
    if source.name.startswith("vitest") and source.parent == web:
        found += [named.resolve() for specifier in CONFIGURED_MODULE.findall(text) if (named := web / specifier).is_file()]
    return found


def workspace_module(web: Path, package: str, subpath: str) -> Path | None:
    """The module `@orpheum/<package><subpath>` names, by its package.json's "exports": the key for
    it, or a `./*` pattern's target with the rest put in; None when it exports nothing there, or
    keeps it private (a null target)."""
    try:
        exports = json.loads((web / "packages" / package / "package.json").read_text(encoding="utf-8")).get("exports")
    except (OSError, ValueError):
        return None
    key = "." + subpath
    if isinstance(exports, str):
        return web / "packages" / package / exports if key == "." else None
    if not isinstance(exports, dict):
        return None
    if key in exports:
        target = exports[key]
    else:
        target = None
        for pattern, value in exports.items():
            head, star, tail = pattern.partition("*")
            if star and key.startswith(head) and key.endswith(tail) and len(key) >= len(head) + len(tail):
                if value is None:
                    return None
                target = target or value.replace("*", key[len(head):len(key) - len(tail)])
    return web / "packages" / package / target if isinstance(target, str) else None


def _closure(web: Path, roots: set[Path], refuses_unnamed: bool) -> set[Path] | None:
    """roots and the web files they import, directly or through others; None when refuses_unnamed
    and one of them reads files no import names, or one cannot be read."""
    seen = set(roots)
    frontier = list(roots)
    while frontier:
        following = []
        for current in frontier:
            if current.suffix not in (".ts", ".tsx"):
                continue
            try:
                text = current.read_text(encoding="utf-8", errors="replace")
            except OSError:
                return None
            if refuses_unnamed and READS_UNNAMED.search(text):
                return None
            for imported in _imported(web, current, text):
                if imported not in seen and imported.is_relative_to(web):
                    seen.add(imported)
                    following.append(imported)
        frontier = following
    return seen


def modules_read(tree: str, tests: list[str]) -> list[str] | None:
    """Every file a vitest run of tests (relative to web/) reads, relative to the tree: the tests and
    what they import, directly or through other files, and the runs' configurations with theirs; None
    when one of the tests' modules reads files by a path no import names (node:fs, import.meta.glob),
    or a test is not in the tree. The configurations' own reads (the timings they write) decide no
    test's result. Revert-red keys a web verdict by these files (revert_red_known.py) where it once
    took the whole web client, which any web commit changed."""
    web = (Path(tree) / "web").resolve()
    roots = {(web / test).resolve() for test in tests}
    if not roots or not all(root.is_file() for root in roots):
        return None
    configuration = _closure(web, {(web / name).resolve() for name in RUN_CONFIGURATION if (web / name).is_file()},
                             refuses_unnamed=False)
    modules = _closure(web, roots, refuses_unnamed=True)
    if configuration is None or modules is None:
        return None
    top = Path(tree).resolve()
    return sorted(str(path.relative_to(top)) for path in configuration | modules)


VITEST_RUN = vitest("run", first_red=False)
# A probe's run, which its first red settles; the spot check runs VITEST_RUN to its end, to list every
# failure.
PROBE_RUN = vitest("run")


def added_file_scope(tree: str, path: str) -> list[str] | None:
    """The vitest run of the tests importing an added web file, or None when none does."""
    tests = importing_tests(tree, path)
    return [*PROBE_RUN, *tests] if tests else None


# A probe's run of browser-mode test files, in Chromium and Firefox (web/vitest.browser.config.ts).
BROWSER_PROBE_RUN = vitest("run", browser=True)


def batch_tests_first(tree: str, path: str, batch_tests: tuple[str, ...],
                      reach: Reach = None) -> tuple[list[Attempt], list[Attempt]]:
    """A changed web file's runs of the tests its own commits added or changed (`batch_tests`,
    relative to web/, revert_red_changes.web_tests_beside) that reach it by imports: those outside
    browser mode, to run first, and those in it, to run after the type check. They are the likeliest
    to notice its revert, and a red there spares `vitest related`, 739 s of one run's 1,071 s of
    probing (revert-red-cost-2026-12-19.md, proposal 2; the owner's go the same day). A browser-mode
    run costs minutes where the type check costs 30 s, so it waits on it (dependency-graph-audit-2026-12-20.md).
    Given the branch's name-level reach (name_reach), a test reaches it when it uses a name it changed;
    without one, or for a file the reach did not read, when it imports it, relative imports alone."""
    named = reach.get(path) if isinstance(reach, dict) else None
    reaching = set(batch_tests) if reach == WIDE else set(named) if named is not None else set(importing_tests(tree, path))
    own = [test for test in batch_tests if test in reaching]
    unit = [test for test in own if ".browser.test." not in test]
    browser = [test for test in own if ".browser.test." in test]
    return ([Attempt([*PROBE_RUN, *unit], ", found by the tests its commits wrote")] if unit else [],
            [Attempt([*BROWSER_PROBE_RUN, *browser], ", found by the browser-mode tests its commits wrote")]
            if browser else [])


def direct_then_types(tree: str, path: str, batch_tests: tuple[str, ...] = (), reach: Reach = None) -> list[Attempt]:
    """A changed web file's first runs: the tests its commits wrote that reach it (batch_tests_first),
    then the tests importing it itself (browser-mode files left to their own runs), then the type
    check, as other_builds makes it, then its commits' browser-mode tests, then the tests using a name
    it changed (named_tests), before every test that reaches it."""
    own, own_browser = batch_tests_first(tree, path, batch_tests, reach)
    direct = [test for test in importing_tests(tree, path, depth=1) if ".browser.test." not in test]
    first = [Attempt([*PROBE_RUN, *direct], ", found by the tests that import it")] if direct else []
    ran = {test for attempt in [*own, *first] for test in attempt.command[len(PROBE_RUN):]}
    return [*own, *(attempt for attempt in first if attempt not in own),
            Attempt(TYPECHECK, ", found by the type check", None, True), *own_browser,
            *named_tests(path, reach, ran)]


# Where a name-level reach (name_reach) says every test is reached: a change no name can follow.
WIDE = "*"
# The branch's name-level reach: the tests, relative to web/, using a name each changed web source
# (relative to the root) changed; WIDE when every test is reached; None when it cannot tell.
Reach = dict[str, tuple[str, ...]] | str | None


def named_tests(path: str, reach: Reach, ran: set[str]) -> list[Attempt]:
    """The run of the tests outside browser mode that use a name path changed, those already run
    left out, before `vitest related`: it follows files, and every test importing the SDK's barrel
    imports all of it, 501 test files for a change nine use (dependency-graph-audit-2026-12-20.md,
    step 3). A red there spares it; a green goes on to it, so a test the names missed still runs.
    None to run when the reach cannot tell, or reaches every test."""
    named = reach.get(path) if isinstance(reach, dict) else None
    if named is None:
        return []
    tests = [test for test in named if ".browser.test." not in test and test not in ran]
    return [Attempt([*PROBE_RUN, *tests], ", found by the tests using what it changed")] if tests else []


_REACHES: dict[tuple[str, str], Reach] = {}
_REACHING = threading.Lock()


def name_reach(base: str, head: str, changed: list[str],
               reached: Callable[[list[str], dict[str, list[str]]], tuple[list[str] | None, str]]) -> Reach:
    """The tests using a name each of changed (web sources relative to the root) changed since base:
    one call of reached (web_tests.reached_tests over them, relative to web/, filling the changes
    reaching each test), 21 s for a branch's 241 files, made once per base and head however many
    probes ask. A source the reach cannot read (a declaration file) is left out, and its file probed
    as before."""
    with _REACHING:
        if (base, head) not in _REACHES:
            readable = [path.removeprefix("web/") for path in changed if not path.endswith(".d.ts")]
            by: dict[str, list[str]] = {}
            tests, _ = reached(readable, by) if readable else ([], "")
            _REACHES[(base, head)] = None if tests is None else WIDE if tests == [WIDE] else _inverted(by, readable)
        return _REACHES[(base, head)]


def _inverted(by: dict[str, list[str]], changed: list[str]) -> dict[str, tuple[str, ...]]:
    """From the changes reaching each test, relative to web/, the tests each change reaches, by its
    path relative to the root: none for one no test uses a name of."""
    tests_of: dict[str, set[str]] = {f"web/{change}": set() for change in changed}
    for test, changes in by.items():
        if TEST_FILE.search(test):
            for change in changes:
                tests_of.setdefault(f"web/{change}", set()).add(test)
    return {path: tuple(sorted(tests)) for path, tests in tests_of.items()}


def branch_reach(root: str, base: str, head: str, changed: list[str], web_tests: ModuleType) -> Reach:
    """The tests using a name each changed web source (of changed, the branch's added and modified
    paths) changed (name_reach), read from root's working tree, at head, by web_tests (the module,
    passed in so that what imports this one does not reach it); None without a base, or TypeScript
    to read with."""
    typescript = Path(root, "web", "node_modules", "typescript")
    if not (base and head and typescript.is_dir()):
        return None
    sources = [path for path in changed if TS_SOURCE.search(path) and web_tests.WEB_SOURCE.match(path)]
    return name_reach(base, head, sources, lambda paths, by: web_tests.reached_tests(
        base, paths, web_tests.UNIT, typescript, by=by))
