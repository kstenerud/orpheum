// SPDX-License-Identifier: MPL-2.0

/**
 * The platform part of a modal dialog (modal-dialog.tsx): the dialogs on the screen, one opened from
 * another replacing it (D538 §5), and where a confirm's focus arrives (D538 §4).
 */

import { useLayoutEffect, type RefObject } from "react";

import { choiceArrivalIn } from "./focus-navigation.ts";

/**
 * The dialogs on the screen, the one shown last: a dialog opened from a dialog replaces it, never
 * stacks on it (D538 §5), and closing it brings the one under it back.
 */
const shownDialogs: HTMLDialogElement[] = [];

/** The attribute marking a dialog another has replaced: still open, not shown (modal-dialog.css). */
const replacedAttribute = "data-replaced";

/**
 * Hides the dialog under the one in ref as it opens, and shows it again as this one closes (D538
 * §5). Hidden, not closed: what this one holds may be drawn inside the one under it, and a closed
 * dialog draws nothing. Called before useModalLayer, so the one under it is shown again before
 * focus is given back into it.
 */
export function useReplacesTheOneUnder(ref: RefObject<HTMLDialogElement | null>): void {
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog === null) {
      return undefined;
    }
    shownDialogs.at(-1)?.setAttribute(replacedAttribute, "");
    shownDialogs.push(dialog);
    return () => {
      const at = shownDialogs.indexOf(dialog);
      shownDialogs.splice(at, 1);
      if (at === shownDialogs.length) {
        shownDialogs.at(-1)?.removeAttribute(replacedAttribute);
      }
    };
  }, [ref]);
}

/**
 * Where a confirm's focus arrives (D538 §4): its least harmful choice at its foot, Cancel before the
 * dangerous action, never a box to tick in its body.
 */
export function confirmArrivalIn(root: HTMLElement): HTMLElement | undefined {
  return choiceArrivalIn(root.querySelector<HTMLElement>(".modal-dialog__foot") ?? root);
}
