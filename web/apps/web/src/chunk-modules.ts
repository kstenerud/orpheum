// SPDX-License-Identifier: MPL-2.0

/**
 * Which of a build's pages load a module before they run (pagesHolding), and what each weighs
 * (pageWeights): home-imports.test.ts builds the client and holds each page that does not play to
 * loading no hls.js, and each page to its budget. What each chunk holds, for the browser map, is
 * recorded by @orpheum/sdk-web/chunk-record, as the cast receiver's build records it too.
 */

/** A chunk of a build as a page's reach reads it: its modules, and the chunks it loads with it. */
export interface LinkedChunk {
  readonly type: "chunk";
  readonly moduleIds: readonly string[];
  /** The chunks it imports statically, by file name: each loads before it runs. */
  readonly imports: readonly string[];
}

/**
 * Which of pages, each a module of the build an entry or an `import()` loads (a lazily loaded
 * screen), load a module held matches before they run: the chunk holding the page's module holds
 * one, or statically imports, at any depth, a chunk that does. A chunk is no measure of a page: one
 * a page shares with what imports it statically has no entry module of its own. Sorted.
 */
export function pagesHolding(
  bundle: Readonly<Record<string, LinkedChunk | { readonly type: "asset" }>>,
  pages: readonly string[],
  held: (moduleId: string) => boolean,
): string[] {
  const chunks = new Map<string, LinkedChunk>();
  for (const [fileName, file] of Object.entries(bundle)) {
    if (file.type === "chunk") {
      chunks.set(fileName, file);
    }
  }
  return pages
    .filter((page) => {
      const holding = [...chunks.values()].find((chunk) => chunk.moduleIds.includes(page));
      return (
        holding !== undefined &&
        [...loadedWith(holding, chunks)].some((chunk) => chunk.moduleIds.some(held))
      );
    })
    .toSorted();
}

/** A chunk whose script is read too, for what a page weighs (pageWeights). */
export interface WeighedChunk extends LinkedChunk {
  /** Its script as built. */
  readonly code: string;
}

/**
 * What each of pages makes a browser fetch and parse before it runs: the sum of weigh over the
 * chunk holding the page's module and every chunk that one statically imports, at any depth. A page
 * no chunk holds is left out. This is the measure a person on a slow television waits on, and the
 * one home-imports.test.ts holds each page's budget to.
 */
export function pageWeights(
  bundle: Readonly<Record<string, WeighedChunk | { readonly type: "asset" }>>,
  pages: readonly string[],
  weigh: (code: string) => number,
): Record<string, number> {
  const chunks = new Map<string, WeighedChunk>();
  for (const [fileName, file] of Object.entries(bundle)) {
    if (file.type === "chunk") {
      chunks.set(fileName, file);
    }
  }
  const weightOf = new Map<WeighedChunk, number>();
  const weights: Record<string, number> = {};
  for (const page of pages.toSorted()) {
    const holding = [...chunks.values()].find((chunk) => chunk.moduleIds.includes(page));
    if (holding === undefined) {
      continue;
    }
    let total = 0;
    for (const chunk of loadedWith(holding, chunks)) {
      const weight = weightOf.get(chunk) ?? weigh(chunk.code);
      weightOf.set(chunk, weight);
      total += weight;
    }
    weights[page] = total;
  }
  return weights;
}

/** The chunk and every chunk it imports statically, at any depth. */
function loadedWith<Chunk extends LinkedChunk>(
  chunk: Chunk,
  chunks: ReadonlyMap<string, Chunk>,
): ReadonlySet<Chunk> {
  const loaded = new Set<Chunk>();
  const toRead = [chunk];
  for (let next = toRead.pop(); next !== undefined; next = toRead.pop()) {
    if (loaded.has(next)) {
      continue;
    }
    loaded.add(next);
    toRead.push(...next.imports.flatMap((name) => chunks.get(name) ?? []));
  }
  return loaded;
}
