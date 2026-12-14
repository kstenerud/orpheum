// SPDX-License-Identifier: MPL-2.0

/**
 * The platform part of a pop-up's closing (popover.tsx): at a choice pressed in it, at full screen's
 * change, at Left or Right but where focus moves along a row or a caret; and the core's log told of a
 * Left or Right that left it open.
 */

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { reportFailure } from "@orpheum/sdk";

import { focusTargetsIn, rowAttribute } from "./focus-engine.ts";
import { caretOf } from "./focus-own-arrows.ts";
import { directionOfKey, keyCodeOf } from "./input-buttons.ts";
import { commandEventName } from "./input-commands.ts";

/**
 * The attribute that marks a part of a pop-up whose buttons change something in it, a stepper's or
 * the volume's, as the player's ⁝ and 🔈 hold (player-menus.tsx): pressing one keeps the pop-up open,
 * for the next press.
 */
export const keepsOpenAttribute = "data-keeps-open";

/**
 * The way to close a pop-up, telling tellClosed, and whether it was told to (isClosingRef): it closes
 * a render later, so a Left or Right that closed it is not told as one that left it open
 * (useStuckArrowTold).
 */
export function useCloseMarked(tellClosed: () => void): {
  readonly onClose: () => void;
  readonly isClosingRef: RefObject<boolean>;
} {
  const isClosingRef = useRef(false);
  const onClose = useCallback(() => {
    isClosingRef.current = true;
    tellClosed();
  }, [tellClosed]);
  return { onClose, isClosingRef };
}

/** What has focus, in a few words for the core's log: its tag and classes, and whether in it. */
function focusedDescribed(popover: Element | null): string {
  const focused = document.activeElement;
  if (focused === null || focused === document.body) {
    return "nothing";
  }
  const where = popover?.contains(focused) === true ? "in the list" : "outside the list";
  const named = [focused.tagName.toLowerCase(), ...focused.classList].join(".");
  return `${named} ${where}`;
}

/**
 * Tells the core's log of a Left or Right that left the pop-up open, but in a text field, which keeps
 * them (isTakenInPopUp): on the owner's Fire TV (Silk 138, spatial navigation) neither closed it
 * with focus on a place, where Chromium and Firefox close it by the same key (2026-10-28;
 * idiosyncrasies.md). It says which key came, whether something had
 * taken it before the app heard it and after, and where focus was, so the next check on the device
 * shows which layer kept it. isClosingRef says it was told to close, which it does a render later;
 * one that something in the pop-up took as its command, a submenu's opening or return (D490), kept
 * nothing.
 */
export function useStuckArrowTold(
  ref: RefObject<HTMLElement | null>,
  isClosingRef: RefObject<boolean>,
): void {
  useEffect(() => {
    const checks = new Set<ReturnType<typeof setTimeout>>();
    let takenWithin = 0;
    const commanded = (event: Event): void => {
      if (event.defaultPrevented) {
        takenWithin += 1;
      }
    };
    const content = ref.current;
    content?.addEventListener(commandEventName, commanded);
    const heard = (event: KeyboardEvent): void => {
      const direction = directionOfKey(event.key, keyCodeOf(event));
      // A text field keeps Left and Right, and a row moves along them, the pop-up open (isTakenInPopUp).
      if (direction !== "left" && direction !== "right") {
        return;
      }
      if (isInTextField() || isAlongARow(direction === "left" ? -1 : 1)) {
        return;
      }
      const isTakenBefore = event.defaultPrevented;
      const focused = focusedDescribed(ref.current);
      const takenBefore = takenWithin;
      const check = setTimeout(() => {
        checks.delete(check);
        if (!isClosingRef.current && takenWithin === takenBefore) {
          reportFailure(
            new Error(
              `a drop-down stayed open at ${direction}: key ${event.key}, keyCode ${String(keyCodeOf(event))}, code ${event.code}, taken before the app ${String(isTakenBefore)}, taken after ${String(event.defaultPrevented)}, focus on ${focused}`,
            ),
          );
        }
      }, 0);
      checks.add(check);
    };
    // At the window, capturing: before the app's input layer and anything else of the page.
    globalThis.addEventListener("keydown", heard, true);
    return () => {
      content?.removeEventListener(commandEventName, commanded);
      globalThis.removeEventListener("keydown", heard, true);
      for (const check of checks) {
        clearTimeout(check);
      }
    };
  }, [ref, isClosingRef]);
}

/**
 * Closes the pop-up as the page enters or leaves full screen, a layout's change under it: on a Fire
 * TV Silk's Back leaves full screen and is no key the page hears, so it is the one press that closes
 * it there (D407 §8; idiosyncrasies.md, a modal dialog removed while open).
 */
export function useFullScreenChangeCloses(close: () => void): void {
  useEffect(() => {
    document.addEventListener("fullscreenchange", close);
    return () => {
      document.removeEventListener("fullscreenchange", close);
    };
  }, [close]);
}

/**
 * Closes the pop-up when a link or a button in it is pressed (not one marked keepsOpenAttribute
 * inside it): after what it does, as a choice's route followed (link.tsx), heard at the document,
 * past the page's root. A press in a pop-up opened from it, a chooser's list in a list's Sort and
 * filter (listing-tools.tsx), is that one's alone: it closes, and this one, its whole content marked
 * to stay open, does not (D417). Heard on the pop-up itself, the close ran first, between the
 * browser's listeners, and it was gone before React heard the press at its root, so a link's own
 * handling never ran and the browser followed it (the browser test, 2026-10-28).
 */
export function useChoiceCloses(ref: RefObject<HTMLElement | null>, close: () => void): void {
  useEffect(() => {
    const chosen = (event: MouseEvent): void => {
      const popover = ref.current;
      const { target } = event;
      if (popover === null || !(target instanceof Element)) {
        return;
      }
      const keeper = target.closest(`[${keepsOpenAttribute}]`);
      if (
        target.closest("dialog") === popover &&
        target.closest('a, button, [role="button"], [role="menuitem"]') !== null &&
        (keeper === null || !popover.contains(keeper))
      ) {
        close();
      }
    };
    document.addEventListener("click", chosen);
    return () => {
      document.removeEventListener("click", chosen);
    };
  }, [ref, close]);
}

/**
 * A pop-up that is one control, as 🔈's volume is: Up and Down step it, wherever focus is in it, and
 * OK closes it, nothing in it moved to or pressed by a key (the owner, 2026-11-03: "When I select it
 * via keyboard and it opens, I should be able to press up and down to adjust it. Pressing select
 * should close it").
 */
export interface OneControl {
  readonly up: () => void;
  readonly down: () => void;
  /**
   * Where it is a row of controls, as 🔈's row of sliders is (D440 §2): moves to the one before
   * (-1) or after (1) at Left and Right, and says whether there was one to move to; at the row's
   * end, as in a pop-up of one control, Left and Right close it. Undefined for one control alone.
   */
  readonly across?: ((direction: -1 | 1) => boolean) | undefined;
}

/** Whether focus is in a text field, where Left and Right are the caret's (focus-engine.ts's caretOf). */
function isInTextField(): boolean {
  const focused = document.activeElement;
  return focused !== null && caretOf(focused) !== undefined;
}

/**
 * Whether Left (-1) or Right (1) moves along a row of the pop-up's column (focus-engine.ts's
 * rowAttribute), to a control of it beside the one focused, as an arrow does in any row: the input
 * layer moves it there, and the pop-up stays open.
 */
function isAlongARow(direction: -1 | 1): boolean {
  const focused = document.activeElement;
  const row = focused?.closest(`[${rowAttribute}]`);
  if (row === null || row === undefined || !(focused instanceof HTMLElement)) {
    return false;
  }
  const targets = focusTargetsIn(row);
  const at = targets.indexOf(focused);
  return at !== -1 && targets[at + direction] !== undefined;
}

/**
 * Left or Right in a pop-up (isTakenInPopUp): the caret's in a text field, a step along a row of its
 * column or of one control's, else closing it.
 */
function isAcrossTaken(
  direction: -1 | 1,
  oneControl: OneControl | undefined,
  onClose: () => void,
): boolean {
  if (isInTextField() || isAlongARow(direction)) {
    return false;
  }
  if (oneControl?.across?.(direction) !== true) {
    onClose();
  }
  return true;
}

/**
 * What a command does in a pop-up, closed by onClose: Left and Right close it, but from a text field,
 * a list's Sort and filter's name (listing-tools.tsx), where they are the caret's and, at its value's
 * edge, go where they would in a dialog's field, to nothing beside it in a column, not closing it; in
 * one that is one control, Up and Down step it and OK closes it, and in a row of them Left and Right
 * move along it before they close it at its end. Whether it took the command.
 */
export function isTakenInPopUp(
  command: string,
  oneControl: OneControl | undefined,
  onClose: () => void,
): boolean {
  if (command === "left" || command === "right") {
    return isAcrossTaken(command === "left" ? -1 : 1, oneControl, onClose);
  }
  if (oneControl !== undefined && command === "select") {
    onClose();
    return true;
  }
  if (oneControl !== undefined && (command === "up" || command === "down")) {
    oneControl[command]();
    return true;
  }
  return false;
}
