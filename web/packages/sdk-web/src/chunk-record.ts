// SPDX-License-Identifier: MPL-2.0

/**
 * The browser map's record of what each built script holds (scripts/browser_map.py): every file of
 * the repository's own that went into each chunk of a build, by the script's path as a page fetches
 * it. With the scripts each browser test was seen to load (web/e2e/browser-map.ts), revert-red and
 * test-e2e-reached run a source file's change in only the tests that loaded a chunk holding it. The
 * web client and the cast receiver both record theirs (the gate audit of 2026-12-22), which is why it
 * is here: a receiver change runs the specs that opened the receiver, not every spec. Written by a
 * build only when ORPHEUM_BROWSER_MAP_DIR is set, as check-pr's full browser run sets it.
 */

/** One file of a build's output, as Rollup hands it to a plugin: a chunk lists its modules. */
export type BuiltFile =
  { readonly type: "chunk"; readonly moduleIds: readonly string[] } | { readonly type: "asset" };

/**
 * Each chunk's own files, by the chunk's path under the site (served, the path a page fetches less its
 * leading "/": "cast/" for the receiver's, "" for the client's): the repository's files, relative to
 * its root, without a query (`?client`, `?worker`). A dependency's (node_modules) and Vite's virtual
 * modules ("\0…") are no file a branch changes, and are left out.
 */
export function chunkModules(
  bundle: Readonly<Record<string, BuiltFile>>,
  repoRoot: string,
  served = "",
): Record<string, string[]> {
  const prefix = repoRoot.endsWith("/") ? repoRoot : `${repoRoot}/`;
  const chunks: Record<string, string[]> = {};
  for (const [fileName, file] of Object.entries(bundle)) {
    if (file.type !== "chunk") {
      continue;
    }
    const own = file.moduleIds
      .map((id) => id.split("?")[0] ?? id)
      .filter((id) => id.startsWith(prefix) && !id.includes("/node_modules/"))
      .map((id) => id.slice(prefix.length));
    chunks[`${served}${fileName}`] = [...new Set(own)].toSorted();
  }
  return chunks;
}

/**
 * How a build writes a file, with node's fs, which a page has not: makeDirectory makes a directory
 * and its parents (mkdirSync's recursive), writeFileSync writes the whole file.
 */
export interface RecordWriter {
  makeDirectory(directory: string): void;
  writeFileSync(file: string, text: string): void;
}

/** Where a build records its chunks, and as what. */
export interface ChunkRecord {
  /** ORPHEUM_BROWSER_MAP_DIR: nothing is written when it is unset or empty. */
  readonly directory: string | undefined;
  /** The record's name, modules-<build>.json: "client", "sw", "cast". */
  readonly build: string;
  readonly repoRoot: string;
  /** The build's path under the site, as chunkModules takes it. */
  readonly served?: string;
}

/**
 * A Vite plugin writing a build's chunk record (chunkModules) into the browser map's directory once
 * the bundle is written; nothing when no directory is given, as outside check-pr's browser run.
 */
export function recordChunkModules(
  record: ChunkRecord,
  write: RecordWriter,
): {
  name: string;
  apply: "build";
  writeBundle(options: unknown, bundle: Readonly<Record<string, BuiltFile>>): void;
} {
  return {
    name: "orpheum-chunk-modules",
    apply: "build",
    writeBundle(_options, bundle) {
      const { directory } = record;
      if (directory === undefined || directory === "") {
        return;
      }
      write.makeDirectory(directory);
      write.writeFileSync(
        `${directory}/modules-${record.build}.json`,
        JSON.stringify(chunkModules(bundle, record.repoRoot, record.served)),
      );
    },
  };
}
