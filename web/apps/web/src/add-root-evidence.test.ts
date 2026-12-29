// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { addedFolderEvidence } from "./add-root-evidence.ts";
import type { LibraryFolders } from "./folder-nesting.ts";
import { i18n } from "./i18n.ts";

/** A library's folder on the machine nodeName, read and nothing missing. */
function root(rootPath: string, nodeName = "nas"): NonNullable<LibraryFolders["roots"]>[number] {
  return { nodeName, rootPath, lastScanOutcome: "complete", missingMountPaths: [] };
}

/** Films (1), adding the folder, reads /tank/films; Series (2) reads /tank/media/series. */
const libraries: readonly LibraryFolders[] = [
  { id: 1, name: "Films", roots: [root("/tank/films")] },
  { id: 2, name: "Series", roots: [root("/tank/media/series"), root("/data/other", "attic")] },
];

/** What the picker says of the folder at path on hostName while one is added to Films. */
function said(path: string, hostName = "nas"): { confidence: string; words: string } {
  const { confidence, words } = addedFolderEvidence(
    i18n.t,
    { hostName, path },
    { id: 1, libraries },
  );
  return { confidence, words };
}

const seriesKeeps = "Series has a folder inside this one. Its videos stay in Series.";

describe("what the picker says of a folder added to a library (file-picker.md §5, D671)", () => {
  it("refuses one of the library's own folders, and one inside it", () => {
    expect(said("/tank/films")).toEqual({
      confidence: "refused",
      words: "This is already one of this library's folders.",
    });
    expect(said("/tank/films/new")).toEqual({
      confidence: "refused",
      words: "This is inside /tank/films, which this library already reads.",
    });
  });

  it("refuses another library's folder", () => {
    expect(said("/tank/media/series")).toEqual({
      confidence: "refused",
      words: "This is already a folder of Series.",
    });
  });

  it("says another library keeps the videos of its folder inside the one open", () => {
    expect(said("/tank/media")).toEqual({ confidence: "none", words: seriesKeeps });
    expect(said("/")).toEqual({ confidence: "none", words: seriesKeeps });
  });

  it("weighs only the folders on the machine open, and says nothing of a folder clear of them", () => {
    expect(said("/data")).toEqual({ confidence: "none", words: "" });
    expect(said("/data", "attic")).toEqual({ confidence: "none", words: seriesKeeps });
    expect(said("/tank/films", "attic")).toEqual({ confidence: "none", words: "" });
  });
});
