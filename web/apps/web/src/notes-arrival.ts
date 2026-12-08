// SPDX-License-Identifier: MPL-2.0

import { useLayoutEffect, useRef, type RefObject } from "react";

import { focusableSelector } from "./focus-engine.ts";
import { arrivalValue, focusStartAttribute } from "./focus-navigation.ts";

// A title's head (title-head.tsx TitleHead): where its notes are the head's arrival.

/**
 * Makes the notes the head's arrival where the title has nothing to play, its "…" offers nothing and
 * the notes say something (D420), a stop for focus then and only then; marked on the drawn head, as
 * what the "…" offers and what the notes say are decided by the components inside them.
 */
export function useNotesArrival(hasMainAction: boolean): {
  readonly overflowRef: RefObject<HTMLSpanElement | null>;
  readonly notesRef: RefObject<HTMLDivElement | null>;
} {
  const overflowRef = useRef<HTMLSpanElement>(null);
  const notesRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const notes = notesRef.current;
    if (notes === null) {
      return;
    }
    const isArrival =
      !hasMainAction &&
      overflowRef.current?.querySelector(focusableSelector) === null &&
      notes.textContent.trim() !== "";
    if (isArrival) {
      notes.setAttribute(focusStartAttribute, arrivalValue);
      notes.tabIndex = 0;
    } else {
      notes.removeAttribute(focusStartAttribute);
      notes.removeAttribute("tabindex");
    }
  });
  return { overflowRef, notesRef };
}
