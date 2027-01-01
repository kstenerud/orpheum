// SPDX-License-Identifier: MPL-2.0

/**
 * The search as the picker and Browse use it (file-picker.md §6, §12): its magnifier, its field's keys
 * and its results' opening, apart from the picker's own behaviour (file-picker-hooks.ts) so that
 * Browse draws it without the rest of the picker.
 */

import type { RefObject } from "react";

import { useFolderSearch, type FolderSearch, type SearchedHost } from "./file-picker-finding.ts";
import { useSearchFocus } from "./file-picker-focus.ts";
import type { PathDraft, PickerMoves } from "./file-picker-model.ts";
import type { PickerPlace } from "./file-picker-path.ts";
import { layoutNow } from "./layout-decision.ts";

/** The search as the view draws it, with what its parts do (§2, §6). */
export interface PickerSearch extends FolderSearch {
  /** The magnifier: search on, what is typed in the path put away; and off. */
  readonly onToggle: () => void;
  /** A key in the search field; true where it is the field's to answer, its default not wanted. */
  readonly onKey: (key: string) => boolean;
  /** The field left: on a television, what is typed is matched, its keyboard closed without Done. */
  readonly onLeave: () => void;
  /** A result pressed: its folder opened, and the search ended. */
  readonly open: (place: PickerPlace) => void;
}

/** The arrows that match what a television's keyboard left unmatched, and leave the field (§6). */
const searchArrows = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

/**
 * The search, its magnifier and its field's keys (§6): Enter, Done on a television's keyboard, and
 * Down match what is typed and go to the first result, staying in the text, selected, where there is
 * none; another arrow matches it too, as a television's keyboard closed by Back sent no Enter.
 * Browse's search is this one too (library-folders-view.tsx).
 */
export function usePickerSearch(
  rootRef: RefObject<HTMLElement | null>,
  at: {
    readonly hosts: readonly SearchedHost[];
    readonly path: Pick<PathDraft, "clear">;
    readonly moves: Pick<PickerMoves, "go">;
  },
): PickerSearch {
  const search = useFolderSearch(at.hosts);
  const toFirstResult = useSearchFocus(rootRef, search.isOn);
  return {
    ...search,
    onToggle: () => {
      at.path.clear();
      search.toggle();
    },
    onKey: (key) => {
      if (key === "Enter" || key === "ArrowDown") {
        search.match();
        toFirstResult();
        return true;
      }
      if (searchArrows.has(key)) {
        search.match();
      }
      return false;
    },
    onLeave: () => {
      if (layoutNow().form === "television") {
        search.match();
      }
    },
    open: (place) => {
      search.close();
      at.moves.go(place);
    },
  };
}
