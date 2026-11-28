// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { sourcesHere } from "./test-sources.ts";

/**
 * The components that may say "Loading…" in their own markup, each for its reason: the Cast
 * dialog's, which the work on the cast's screens holds for now (the UI audit of 2026-11-28,
 * Duplication 2, left to it).
 */
const drawsItsOwnLoading = new Set(["cast-dialog.tsx"]);

/** Each place a component draws a state's note itself rather than through StatusNote, as `file: markup`. */
function handDrawnNotes(
  sources: readonly (readonly [string, string])[],
  pattern: RegExp,
): string[] {
  return sources.flatMap(([name, text]) =>
    [...text.matchAll(pattern)].map((match) => `${name}: ${match[0]}`),
  );
}

/** "Loading…" in an element of a component's own: a bare paragraph, or a page's own class. */
const ownLoading = /<p[^>]*>\{t\("common\.loading"\)\}<\/p>|title__loading/gu;

/**
 * The components that may draw an empty list's note of their own: the library's Browse page's,
 * which the work on that page holds for now (the UI audit of 2026-11-28, Duplication 3, left to it).
 */
const drawsItsOwnEmpty = new Set(["library-browse.tsx"]);

/** An empty list's note in a class of a component's own. */
const ownEmpty = /className="[a-z-]+__empty"/gu;

describe("a page's state is said by StatusNote alone (ui.md rule 1, D538)", () => {
  it("says a list is empty as StatusNote's empty note, the same on Home as on a list's page", () => {
    const components = sourcesHere(".tsx").filter(([name]) => !drawsItsOwnEmpty.has(name));
    expect(components.map(([name]) => name)).toContain("home.tsx");
    expect(handDrawnNotes(components, ownEmpty)).toEqual([]);
  });

  it("finds an empty note drawn by hand, so the check above can fail", () => {
    expect(handDrawnNotes([["a.tsx", '<p className="home__empty">']], ownEmpty)).toEqual([
      'a.tsx: className="home__empty"',
    ]);
  });

  it("says Loading… as StatusNote's loading note, muted and pulsing wherever it is", () => {
    const components = sourcesHere(".tsx").filter(([name]) => !drawsItsOwnLoading.has(name));
    expect(components.map(([name]) => name)).toContain("loaded.tsx");
    expect(handDrawnNotes(components, ownLoading)).toEqual([]);
  });

  it("finds a Loading… drawn by hand, so the check above can fail", () => {
    expect(
      handDrawnNotes(
        [
          ["a.tsx", '<p>{t("common.loading")}</p>'],
          ["b.tsx", '<output className="title__loading">{words}</output>'],
        ],
        ownLoading,
      ),
    ).toEqual(['a.tsx: <p>{t("common.loading")}</p>', "b.tsx: title__loading"]);
  });
});
