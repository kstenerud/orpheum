// SPDX-License-Identifier: MPL-2.0

/** Whether a pop-up (popover.tsx's PopoverButton) is open, and its opening and closing told. */

import { useCallback, useEffect, useState, type RefObject } from "react";

import { useLatest } from "./latest.ts";

/** How a pop-up is open: not, by a press of its button, or by a mouse resting on it (R53). */
type OpenedBy = "closed" | "press" | "hover";

/**
 * Whether the pop-up is open, and the way to open or close it, telling onOpenChange each time, as the
 * player's overlay holds its time (D407 §6). A press of its button opens or closes it (press); where
 * it opens on hover (R53: the speaker's slider), a mouse entering the button opens it (hover), a press
 * then keeping it open, and isHoverOpened says it closes as the mouse leaves (useHoverLeaveCloses).
 */
export function usePopUpOpen(onOpenChange: ((isOpen: boolean) => void) | undefined): {
  readonly isOpen: boolean;
  readonly isHoverOpened: boolean;
  readonly close: () => void;
  readonly press: () => void;
  readonly hover: (pointerType: string) => void;
} {
  const [openedBy, setOpenedBy] = useState<OpenedBy>("closed");
  const onOpenChangeRef = useLatest(onOpenChange);
  const openAs = useCallback(
    (now: OpenedBy) => {
      setOpenedBy(now);
      onOpenChangeRef.current?.(now !== "closed");
    },
    [onOpenChangeRef],
  );
  const close = useCallback(() => {
    openAs("closed");
  }, [openAs]);
  const isOpen = openedBy !== "closed";
  const press = useCallback(() => {
    // Opened by the mouse resting on it, a press keeps it open; it does not close what it just saw.
    const isClosing = openedBy === "press";
    openAs(isClosing ? "closed" : "press");
  }, [openAs, openedBy]);
  const hover = useCallback(
    (pointerType: string) => {
      // A mouse alone: a finger's touch is a press, and a television has no pointer (R53).
      if (pointerType === "mouse" && !isOpen) {
        openAs("hover");
      }
    },
    [openAs, isOpen],
  );
  return { isOpen, isHoverOpened: openedBy === "hover", close, press, hover };
}

/** Whether point lies in box, or within slackPx of it. */
function isNear(
  point: { readonly clientX: number; readonly clientY: number },
  box: DOMRect,
  slackPx: number,
): boolean {
  return (
    point.clientX >= box.left - slackPx &&
    point.clientX <= box.right + slackPx &&
    point.clientY >= box.top - slackPx &&
    point.clientY <= box.bottom + slackPx
  );
}

/** How far past the pop-up and its button a mouse may stray before it closes, a hand's wobble. */
const strayPx = 8;

/**
 * Closes a pop-up a mouse opened by resting on its button (usePopUpOpen's hover) as the mouse leaves
 * it and its button (R53), with no button held, so a drag of its slider that strays keeps it. Heard
 * at the document: over a modal dialog the page under it hears nothing, and the move that leaves can
 * be the first over the backdrop.
 */
export function useHoverLeaveCloses(
  parts: {
    readonly popUpRef: RefObject<HTMLElement | null>;
    readonly openerRef: RefObject<HTMLElement | null>;
  },
  isHoverOpened: boolean,
  close: () => void,
): void {
  const { popUpRef, openerRef } = parts;
  useEffect(() => {
    if (!isHoverOpened) {
      return;
    }
    const moved = (event: PointerEvent): void => {
      if (event.pointerType !== "mouse" || event.buttons !== 0) {
        return;
      }
      const boxes = [popUpRef.current, openerRef.current].flatMap((part) =>
        part === null ? [] : [part.getBoundingClientRect()],
      );
      if (!boxes.some((box) => isNear(event, box, strayPx))) {
        close();
      }
    };
    document.addEventListener("pointermove", moved, true);
    return () => {
      document.removeEventListener("pointermove", moved, true);
    };
  }, [popUpRef, openerRef, isHoverOpened, close]);
}
