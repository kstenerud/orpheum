// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef, type RefObject } from "react";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

// Continue Watching's and Next Up's hide (continue-watching.tsx): where focus goes once a row is gone.

/** A hide waiting for the rows without its row, and the row whose card focus then goes to. */
interface FocusAfterHide {
  readonly hiddenId: number;
  readonly nextId: number | undefined;
}

/**
 * Where focus goes once a hidden row is gone (D419 §3): the card after it, or before it when it was
 * the last, or Undo when no card is left; nothing moves when the hide was refused and the row stays.
 */
export function useFocusAfterHide<Row extends { readonly id: number }>(
  rows: readonly Row[],
  onHide: (row: Row) => void,
): {
  readonly sectionRef: RefObject<HTMLElement | null>;
  readonly undoRef: RefObject<HTMLButtonElement | null>;
  readonly hide: (row: Row) => void;
} {
  const sectionRef = useRef<HTMLElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef<FocusAfterHide | undefined>(undefined);
  useEffect(() => {
    const pending = pendingRef.current;
    if (pending === undefined) {
      return;
    }
    pendingRef.current = undefined;
    if (rows.some((row) => row.id === pending.hiddenId)) {
      return;
    }
    const nextIndex = rows.findIndex((row) => row.id === pending.nextId);
    const card =
      nextIndex < 0
        ? undefined
        : sectionRef.current?.querySelectorAll<HTMLElement>(".poster-card__link")[nextIndex];
    focusWithTheBrowsersRing(card ?? undoRef.current);
  }, [rows]);
  const hide = (row: Row): void => {
    const index = rows.indexOf(row);
    pendingRef.current = { hiddenId: row.id, nextId: (rows[index + 1] ?? rows[index - 1])?.id };
    onHide(row);
  };
  return { sectionRef, undoRef, hide };
}
