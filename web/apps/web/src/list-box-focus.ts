// SPDX-License-Identifier: MPL-2.0

/**
 * The platform part of a pop-up's list (list-box.tsx): its focused entry kept in its view, its
 * current entry focused as it opens, a submenu's entry focused again as its list returns, and a
 * picker screen's return at Left, Back and the browser's Back.
 */

import { use, useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { firstFocusTargetIn, isFocusTarget } from "./focus-engine.ts";
import { caretOf } from "./focus-own-arrows.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import { isAlongARow } from "./popover-closing.ts";
import { useCommands } from "./input-told.ts";
import { tellPopoverContentChanged } from "./popover-placing.ts";
import { ServicesContext } from "./services.ts";

/**
 * Brings a focused entry of the list into its view with the context its scroll padding keeps, an
 * entry either side (list-box.css; D408 §3), where the list scrolls within itself: Firefox left an
 * entry partly below its end in view (the browser test, 2026-10-28), which a remote's focus could
 * then not show whole, and with no padding the entry moved to sat against the list's edge. A focus a
 * pointer's press gives moves nothing (the Firefox browser test, 2026-11-28: a press on an entry at
 * the list's end scrolled it 106 px under the pointer, and the release chose nothing).
 */
export function useFocusedEntryShown(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const list = ref.current;
    if (list === null) {
      return undefined;
    }
    // Not at a pointer's press: the entry pressed is in view already, and a list moved between the
    // press and its release puts another entry under the pointer, so the press chooses nothing.
    let isPressed = false;
    const pressed = (): void => {
      isPressed = true;
    };
    const released = (): void => {
      isPressed = false;
    };
    const show = (event: FocusEvent): void => {
      if (event.target instanceof HTMLElement && !isPressed) {
        event.target.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    };
    list.addEventListener("focusin", show);
    list.addEventListener("pointerdown", pressed, true);
    document.addEventListener("pointerup", released, true);
    document.addEventListener("pointercancel", released, true);
    return () => {
      list.removeEventListener("focusin", show);
      list.removeEventListener("pointerdown", pressed, true);
      document.removeEventListener("pointerup", released, true);
      document.removeEventListener("pointercancel", released, true);
    };
  }, [ref]);
}

/** An entry marked as the current one: a page's link (`page`), a chosen button (`true`). */
const currentSelector = '[aria-current]:not([aria-current="false"])';

/**
 * Focuses the list's current entry as it opens, the choice a chooser shows (route-chooser.tsx),
 * marked aria-current, else, and always where isFromItsTop, its first (the owner's Fire TV,
 * 2026-10-29: "The menu opens up partially scrolled down ... rather than showing from the top of the
 * list"). Focused without scrolling the page, which a pop-up's opening never moves; the list shows it
 * within itself (useFocusedEntryShown), and the pop-up lays it at its button (popover.tsx).
 */
export function useCurrentEntryFocused(
  ref: RefObject<HTMLElement | null>,
  isFromItsTop: boolean,
): void {
  useEffect(() => {
    const list = ref.current;
    if (list !== null) {
      focusCurrentEntryIn(list, isFromItsTop);
    }
  }, [ref, isFromItsTop]);
}

/** Focuses list's current entry, else, and always where isFromItsTop, its first (useCurrentEntryFocused). */
function focusCurrentEntryIn(list: HTMLElement, isFromItsTop: boolean): void {
  const current = isFromItsTop ? null : list.querySelector<HTMLElement>(currentSelector);
  const onCurrent =
    current === null || isFocusTarget(current) ? current : firstFocusTargetIn(current);
  focusWithTheBrowsersRing(onCurrent ?? firstFocusTargetIn(list), { preventScroll: true });
}

/**
 * Focuses a submenu's entry (ListSubmenu) again as its list returns, and tells the pop-up what it
 * holds changed in its place as the list opens or returns (tellPopoverContentChanged), so it is laid
 * at its button again.
 */
export function useSubmenuEntryRefocused(
  entryRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
): void {
  const wasOpenRef = useRef(false);
  useLayoutEffect(() => {
    if (wasOpenRef.current === isOpen) {
      return;
    }
    wasOpenRef.current = isOpen;
    if (!isOpen) {
      focusWithTheBrowsersRing(entryRef.current, { preventScroll: true });
    }
    tellPopoverContentChanged(entryRef.current);
  }, [entryRef, isOpen]);
}

/** Focuses a picker screen's current entry as it opens, else its Back (PickerScreen). */
export function usePickerScreenFocused(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    if (ref.current !== null) {
      focusCurrentEntryIn(ref.current, false);
    }
  }, [ref]);
}

/**
 * Returns from a picker screen (PickerScreen) at Back and at Left, but in a text field, where Left
 * is the caret's, and in a row of controls with one left of the focused, a stepper's, where Left
 * moves along it (isAlongARow); and at the browser's Back, by an entry held in the history while it
 * is open.
 */
export function useBackReturnsFromPicker(
  ref: RefObject<HTMLElement | null>,
  onBackRef: RefObject<() => void>,
): void {
  useCommands(ref, (detail, event) => {
    const focused = document.activeElement;
    const isLeft =
      detail.command === "left" &&
      (focused === null || caretOf(focused) === undefined) &&
      !isAlongARow(-1);
    if (detail.command === "back" || isLeft) {
      event.preventDefault();
      onBackRef.current();
    }
  });
  const navigation = use(ServicesContext)?.navigation;
  useEffect(
    () =>
      navigation?.holdBack(() => {
        onBackRef.current();
      }),
    [navigation, onBackRef],
  );
}
