// SPDX-License-Identifier: MPL-2.0

/**
 * The platform part of a modal dialog (modal-dialog.tsx): the dialogs on the screen, one opened from
 * another stacking over it (D885 §1), and where a confirm's focus arrives (D538 §4).
 */

import { useLayoutEffect, type RefObject } from "react";

import { choiceArrivalIn } from "./focus-navigation.ts";

/**
 * The dialogs on the screen, the top one last: a dialog opened from a dialog stacks over it, the one
 * under it darkened with the page (D885 §1).
 */
const shownDialogs: HTMLDialogElement[] = [];

/** The attribute marking a dialog another covers: shown, its own darkening not (modal-dialog.css). */
const coveredAttribute = "data-covered";

/**
 * Marks the dialog under the one in ref covered as it opens, and uncovers it as this one closes
 * (D885 §1): the page's darkening is then this one's alone, over the one under it too. Called before
 * useModalLayer, so the one under it is uncovered before focus is given back into it.
 */
export function useCoversTheOneUnder(ref: RefObject<HTMLDialogElement | null>): void {
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog === null) {
      return undefined;
    }
    shownDialogs.at(-1)?.setAttribute(coveredAttribute, "");
    shownDialogs.push(dialog);
    return () => {
      const at = shownDialogs.indexOf(dialog);
      shownDialogs.splice(at, 1);
      if (at === shownDialogs.length) {
        shownDialogs.at(-1)?.removeAttribute(coveredAttribute);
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
