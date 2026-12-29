// SPDX-License-Identifier: MPL-2.0

/**
 * Where a library's folder sits among the other libraries' folders on its node (D671 §1, §11): what
 * is under a folder is the library's with the folder deepest above it, so a folder inside another
 * library's is that inner library's alone, and the Libraries page says so of both.
 */

import type { components } from "@orpheum/sdk/gen/api";

type Root = components["schemas"]["RootBody"];

/** A library, as far as its folders and name go. */
export interface LibraryFolders {
  readonly id: number;
  readonly name: string;
  readonly roots?: readonly Root[] | null;
}

/** A folder of a library, named with its library. */
interface NamedFolder {
  readonly path: string;
  readonly library: string;
}

/**
 * A folder's place among the others: the other library's folder it is inside, where the folder
 * deepest above it is another library's, and the other libraries' folders inside it whose deepest
 * folder above is this one.
 */
export interface FolderNesting {
  readonly within?: NamedFolder;
  readonly holds: readonly NamedFolder[];
}

/** Whether path is at above or inside it. */
export function isAtOrInside(path: string, above: string): boolean {
  return path === above || path.startsWith(above === "/" ? "/" : `${above}/`);
}

/** A folder on the node, with the library it is a folder of. */
interface Folder extends NamedFolder {
  readonly libraryId: number;
}

/** The folder of folders deepest above path, none where none is above it. */
function deepestAbove(folders: readonly Folder[], path: string): Folder | undefined {
  return folders
    .filter((folder) => folder.path !== path && isAtOrInside(path, folder.path))
    .reduce<Folder | undefined>(
      (deepest, folder) =>
        deepest === undefined || folder.path.length > deepest.path.length ? folder : deepest,
      undefined,
    );
}

/** Where root, a folder of the library libraryId, sits among the folders of libraries. */
export function folderNesting(
  root: Root,
  libraryId: number,
  libraries: readonly LibraryFolders[],
): FolderNesting {
  const folders: Folder[] = libraries.flatMap((library) =>
    (library.roots ?? [])
      .filter((each) => each.nodeName === root.nodeName)
      .map((each) => ({ path: each.rootPath, library: library.name, libraryId: library.id })),
  );
  const above = deepestAbove(folders, root.rootPath);
  const holds = folders
    .filter((folder) => folder.libraryId !== libraryId)
    .filter((folder) => deepestAbove(folders, folder.path)?.path === root.rootPath)
    .map(({ path, library }) => ({ path, library }));
  return above === undefined || above.libraryId === libraryId
    ? { holds }
    : { within: { path: above.path, library: above.library }, holds };
}
