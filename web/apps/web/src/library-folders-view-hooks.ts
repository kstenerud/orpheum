// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of library-folders-view.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./file-picker-words.ts";
import { useState } from "react";
import type { PathFieldDraft } from "./file-picker-parts-model.ts";
import { cleanPath } from "./file-picker-path.ts";

/** A path from the library's top, "/2024/Summer", as the folder its route names; "/" the top. */
export function folderOf(path: string): string | undefined {
  const folder = cleanPath(path).slice(1);
  return folder === "" ? undefined : folder;
}

/** Browse's path field: the folder's path from the library's top, until something else is typed. */
export function useBrowsePath(
  folder: string | undefined,
  onOpen: (folder: string | undefined) => void,
): PathFieldDraft & { readonly isEdited: boolean; readonly clear: () => void } {
  const shownPath = `/${folder ?? ""}`;
  // What is typed, kept while the folder it was typed at is the one shown.
  const [typed, setTyped] = useState<{ readonly at: string; readonly text: string }>();
  const edited = typed?.at === shownPath ? typed.text : undefined;
  const clear = (): void => {
    setTyped(undefined);
  };
  return {
    text: edited ?? shownPath,
    isEdited: edited !== undefined,
    edit: (text) => {
      setTyped({ at: shownPath, text });
    },
    submit: () => {
      clear();
      onOpen(folderOf(edited ?? shownPath));
    },
    tab: () => undefined,
    leave: clear,
    clear,
  };
}
