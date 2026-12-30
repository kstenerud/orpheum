// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of library-folders.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./file-picker-words.ts";
import { useState } from "react";

/**
 * The row focus arrives on in folder: the folder it came up from, where the one shown before was
 * below it, so going up and down again keeps a person's place (file-picker.md §2).
 */
export function useCameFrom(folder: string | undefined): string | undefined {
  const [seen, setSeen] = useState({ folder, before: folder });
  if (seen.folder !== folder) {
    setSeen({ folder, before: seen.folder });
  }
  const before = seen.folder === folder ? seen.before : seen.folder;
  if (before === undefined || before === folder) {
    return undefined;
  }
  const above = folder === undefined ? "" : `${folder}/`;
  if (!before.startsWith(above)) {
    return undefined;
  }
  const next = before.slice(above.length).split("/")[0] ?? "";
  return `folder:${above}${next}`;
}
