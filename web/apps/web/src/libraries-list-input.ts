// SPDX-License-Identifier: MPL-2.0

/**
 * What a press and the keys do in the list of a person's libraries (libraries-list.tsx, D722 §5):
 * what closes the list and where focus goes as it opens and closes. The list changes nothing, so a
 * press on a row is its link's (the owner, 2026-12-15: "Libraries shouldn't be editable from the
 * popup"); Your libraries moves them (library-order-input.ts). The list draws; it calls these.
 */

import { useEffect, useRef, type RefObject } from "react";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import { useCommands } from "./input-told.ts";
import { useLatest } from "./latest.ts";
import { rowLinkClass } from "./library-row-marks.ts";

/**
 * The attribute of a control that opens the list from outside its opener's place, the panel's
 * Libraries row (navigation-panel.tsx): the press that opens the list there is no press outside it.
 */
export const opensLibrariesListAttribute = "data-opens-libraries-list";

/** The list's parts on the page: the list itself, and the rail's item that opens it. */
export interface LibrariesListParts {
  readonly list: RefObject<HTMLElement | null>;
  readonly opener: RefObject<HTMLElement | null>;
}

/** Whether target is a link in the list, or in one: a row's, or Edit's at its head. */
function isOnALink(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("a") !== null;
}

/**
 * What the keys do in the list: Back closes it, and so does Left from a link, towards the rail it
 * opened from, as Left closes any chooser (the owner, 2026-10-28: "moving left/right while in a
 * chooser or menu closes it").
 */
function useListKeys(list: RefObject<HTMLElement | null>, close: () => void): void {
  useCommands(list, (detail, event) => {
    if (event.defaultPrevented) {
      return;
    }
    const { command } = detail;
    if (command === "back" || (command === "left" && isOnALink(event.target))) {
      event.preventDefault();
      close();
    }
  });
}

/**
 * Whether focus stands on a control outside list: what closed the list then took it, the panel
 * opened in its place (navigation-tabs.tsx), and it is not taken back to the list's opener.
 */
function isFocusTakenElsewhere(list: HTMLElement | null): boolean {
  const focused = document.activeElement;
  return focused !== null && focused !== document.body && list?.contains(focused) !== true;
}

/**
 * Closes the list at a press outside it and its opener, and at a press on a link in it, heard at
 * the document after what the press does, so the link's route is followed first
 * (navigation-behaviour.ts's usePressCloses, for the same reason). Focus goes to the row of the
 * library the person is in, else the first, as the list opens, and back to its opener as it closes
 * unless what closed it took focus.
 */
function useListOpening(parts: LibrariesListParts, isOpen: boolean, close: () => void): void {
  const closeRef = useLatest(close);
  const { list, opener } = parts;
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    const pressed = (event: MouseEvent): void => {
      const { target } = event;
      if (
        !(target instanceof Element) ||
        opener.current?.contains(target) === true ||
        target.closest(`[${opensLibrariesListAttribute}]`) !== null
      ) {
        return;
      }
      const isInList = list.current?.contains(target) === true;
      if (!isInList || isOnALink(target)) {
        closeRef.current();
      }
    };
    document.addEventListener("click", pressed);
    return () => {
      document.removeEventListener("click", pressed);
    };
  }, [isOpen, list, opener, closeRef]);
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen === wasOpenRef.current) {
      return;
    }
    wasOpenRef.current = isOpen;
    const first =
      list.current?.querySelector<HTMLElement>(`.${rowLinkClass}[aria-current="page"]`) ??
      list.current?.querySelector<HTMLElement>(`.${rowLinkClass}`);
    if (isOpen) {
      focusWithTheBrowsersRing(first ?? null);
    } else if (!isFocusTakenElsewhere(list.current)) {
      focusWithTheBrowsersRing(opener.current, { preventScroll: true });
    }
  }, [isOpen, list, opener]);
}

/** Everything a press and the keys do in the list (this file's head), for the list at parts. */
export function useLibrariesListInput(
  parts: LibrariesListParts,
  opening: { readonly isOpen: boolean; readonly onClose: () => void },
): void {
  useListKeys(parts.list, opening.onClose);
  useListOpening(parts, opening.isOpen, opening.onClose);
}
