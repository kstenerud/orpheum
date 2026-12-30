// SPDX-License-Identifier: MPL-2.0

/**
 * What the file picker says of a folder open while one is added to a library (file-picker.md §5,
 * D671), from the libraries the page has read, asking the server nothing: a folder already the
 * library's, inside one of its folders or another library's folder is doubtful, a note saying why the
 * add would be refused, and never refused on sight (D890 §4); one holding another library's folder
 * says that library keeps the videos there (D671 §1). The add itself decides, and says any refusal in
 * the picker's requestor (D884 §1).
 */

import "./libraries-words.ts";

import type { TFunction } from "i18next";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { Evidence, EvidenceOf } from "./file-picker-evidence.ts";
import type { PickerPlace } from "./file-picker-path.ts";
import { isAtOrInside, type LibraryFolders } from "./folder-nesting.ts";

/** A library's folder on the machine open, with the library it is a folder of. */
interface Folder {
  readonly path: string;
  readonly libraryId: number;
  readonly library: string;
}

/** The folders of libraries on the machine named nodeName. */
function foldersOn(nodeName: string, libraries: readonly LibraryFolders[]): Folder[] {
  return libraries.flatMap((library) =>
    (library.roots ?? [])
      .filter((root) => root.nodeName === nodeName)
      .map((root) => ({ path: root.rootPath, libraryId: library.id, library: library.name })),
  );
}

/** Doubtful, a note saying why: a folder the add would refuse, its Use plain and working (D890 §4). */
function wouldBeRefused(why: string): Evidence {
  return { confidence: "doubtful", words: "", notes: [why] };
}

/**
 * The evidence for adding the folder at place to the library libraryId: wouldBeRefused where it is
 * one of its folders, inside one, or another library's folder; else the libraries with a folder
 * inside it named, whose videos stay theirs; else nothing to say.
 */
export function addedFolderEvidence(
  t: TFunction,
  place: PickerPlace,
  library: { readonly id: number; readonly libraries: readonly LibraryFolders[] },
): Evidence {
  const folders = foldersOn(place.hostName, library.libraries);
  const own = folders.filter((folder) => folder.libraryId === library.id);
  const others = folders.filter((folder) => folder.libraryId !== library.id);
  if (own.some((folder) => folder.path === place.path)) {
    return wouldBeRefused(t("libraries.addRootAlready"));
  }
  const covering = own.find((folder) => isAtOrInside(place.path, folder.path));
  if (covering !== undefined) {
    return wouldBeRefused(t("libraries.addRootInside", { covering: covering.path }));
  }
  const taken = others.find((folder) => folder.path === place.path);
  if (taken !== undefined) {
    return wouldBeRefused(t("libraries.addRootTaken", { library: taken.library }));
  }
  const holding = new Set(
    others
      .filter((folder) => isAtOrInside(folder.path, place.path))
      .map((folder) => folder.library),
  );
  return {
    confidence: "none",
    words: [...holding].map((name) => t("libraries.addRootHolds", { library: name })).join(" "),
  };
}

/**
 * The file picker's evidence for adding a folder to the library libraryId, from libraries. The same
 * function while they stay, so the picker asks once per folder.
 */
export function useAddedFolderEvidence(
  libraryId: number,
  libraries: readonly LibraryFolders[],
): EvidenceOf {
  const { t } = useTranslation();
  return useCallback(
    (place) => Promise.resolve(addedFolderEvidence(t, place, { id: libraryId, libraries })),
    [t, libraryId, libraries],
  );
}
