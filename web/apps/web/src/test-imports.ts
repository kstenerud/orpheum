// SPDX-License-Identifier: MPL-2.0

/**
 * Test-only: the app's sources and what each loads as it loads, its static imports followed, which
 * the tests of what a page loads before it draws read (home-imports.test.ts). Never imported by the
 * app.
 */

/** Every source file of the app, as text, tests left out, by its path. */
// Untyped at the call: vitest keeps no cached transform of a file holding "import.meta.glob(", whose
// matches change as files come and go; one given its type at the call escaped that, and a test read
// a stale list of sources (2026-10-26; glob-cache.test.ts).
export const sources: Record<string, string> = import.meta.glob(
  ["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);

/** What a source imports as it loads: its static imports, never `import type` or `import()`. */
export function staticImportsOf(source: string): string[] {
  const imports = source.matchAll(/^import\s+(?!type\s)(?:[^;]*?\sfrom\s+)?"([^"]+)";/gmsu);
  return [...imports].map((each) => each[1] ?? "");
}

/** The app's own path that specifier names from the file at path, or undefined for a package. */
function ownPathOf(path: string, specifier: string): string | undefined {
  if (!specifier.startsWith("./")) {
    return undefined;
  }
  const directory = path.slice(0, path.lastIndexOf("/"));
  return `${directory}/${specifier.slice(2)}`;
}

/** Each of the app's files entry loads as it loads, the home page's by default, by what loaded it first. */
export function loadedAtStart(entry = "./client-main.tsx"): Map<string, string> {
  const loadedBy = new Map<string, string>([[entry, ""]]);
  const toRead = [entry];
  for (let path = toRead.pop(); path !== undefined; path = toRead.pop()) {
    toRead.push(...newlyLoaded(path, loadedBy));
  }
  return loadedBy;
}

/** What path loads that nothing loaded before, noted in loadedBy; the app's own of them, to read. */
function newlyLoaded(path: string, loadedBy: Map<string, string>): string[] {
  const own: string[] = [];
  for (const specifier of staticImportsOf(sources[path] ?? "")) {
    const ownPath = ownPathOf(path, specifier);
    const key = ownPath ?? specifier;
    if (!loadedBy.has(key)) {
      loadedBy.set(key, path);
      own.push(...(ownPath === undefined ? [] : [ownPath]));
    }
  }
  return own;
}

/** How what loaded path came to load it, the client's entry first. */
export function chainTo(loadedBy: ReadonlyMap<string, string>, path: string): string {
  const chain = [path];
  for (let by = loadedBy.get(path); by !== undefined && by !== ""; by = loadedBy.get(by)) {
    chain.unshift(by);
  }
  return chain.join(" → ");
}
