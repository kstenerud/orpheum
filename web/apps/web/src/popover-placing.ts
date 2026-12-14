// SPDX-License-Identifier: MPL-2.0

/**
 * The platform part of a pop-up (popover.tsx) and of a dialog grown out of its button
 * (modal-dialog.tsx): measuring the screen, the button and what it holds, and laying it there as
 * these change; and the press on a grown one's tab that closes it.
 */

import { useEffect, type ReactNode, type RefObject } from "react";

import {
  besidePlace,
  grownPlace,
  listPlace,
  overOpenerPlace,
  type ScreenBox,
} from "./drop-down-place.ts";
import { useLatest } from "./latest.ts";
import { isPhoneWidth } from "./phone-width.ts";

/** The DOM event telling a pop-up what it holds changed in its place (tellPopoverContentChanged). */
const contentChangedEvent = "orpheum-popover-content-changed";

/**
 * Tells the pop-up from is in that what it holds changed in its place, a submenu's list taking its
 * list's (list-box.tsx's ListSubmenu, D490), or going: the pop-up is laid at its button again, as it
 * was at its opening (usePlacedAtOpener), so a taller list stays inside the screen.
 */
export function tellPopoverContentChanged(from: Element | null): void {
  from?.dispatchEvent(new Event(contentChangedEvent, { bubbles: true }));
}

/** What has focus inside dialog, other than dialog itself; undefined for nothing. */
function focusedIn(dialog: HTMLDialogElement): HTMLElement | undefined {
  const focused = document.activeElement;
  return focused instanceof HTMLElement && focused !== dialog && dialog.contains(focused)
    ? focused
    : undefined;
}

/** The nearest box around element, inside dialog, that scrolls its content; undefined for none. */
function scrollerOf(element: HTMLElement, dialog: HTMLDialogElement): HTMLElement | undefined {
  for (let at = element.parentElement; at !== null && at !== dialog; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (overflowY === "auto" || overflowY === "scroll") {
      return at;
    }
  }
  return undefined;
}

/** How a pop-up is laid at its button, besides the room at the screen's edges. */
export interface Placing {
  /**
   * Whether it opens from its top, its top at the button's, rather than its current choice laid over
   * the button: a menu's, which has no current choice, and a pop-up that holds no list.
   */
  readonly isFromItsTop: boolean;
  /**
   * A selector of its part laid over the button, centre on centre, so that it looks like the button
   * grown, where it fits (layPartOverOpener): 🔈's speaker, the slider above it (player-menus.tsx;
   * the owner, 2026-11-03). Undefined for none.
   */
  readonly partOverOpener?: string | undefined;
  /**
   * Whether it grows out of its button as a tab at its foot, laid on the button and showing what the
   * button shows (Popover's tab, grownPlace): the player's menus over the film.
   */
  readonly isGrownFromOpener?: boolean | undefined;
  /**
   * Whether it stands beside its button, past the button's end, its foot at the button's
   * (besidePlace): the menus of the navigation's rail, which runs down the screen's side (D722 §10).
   */
  readonly isBesideOpener?: boolean | undefined;
}

/**
 * Lays dialog, an open pop-up, beside the button that opened it (besidePlace), cut at the room's
 * top where it is taller, its list scrolling. Its `data-placed` says `beside`.
 */
function layBeside(
  dialog: HTMLDialogElement,
  at: { readonly opener: DOMRect; readonly box: DOMRect; readonly room: ScreenBox },
): void {
  const place = besidePlace({ opener: at.opener, popUp: at.box, room: at.room });
  dialog.setAttribute("data-placed", "beside");
  dialog.style.setProperty("left", `${String(place.left)}px`);
  dialog.style.setProperty("top", `${String(place.top)}px`);
  if (place.height !== undefined) {
    dialog.style.setProperty("max-height", `${String(place.height)}px`);
  }
  focusedIn(dialog)?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/**
 * Lays dialog, an open pop-up, with its part that partSelector finds, if it names one, over the
 * button that opened it, centre on centre (overOpenerPlace), so that it looks like the button grown,
 * where it fits there inside the room at the screen's edges; says whether it did. Its `data-placed`
 * says `grown`.
 */
function layPartOverOpener(
  dialog: HTMLDialogElement,
  at: {
    readonly partSelector: string | undefined;
    readonly opener: DOMRect;
    readonly box: DOMRect;
    readonly room: ScreenBox;
  },
): boolean {
  const part =
    at.partSelector === undefined
      ? undefined
      : dialog.querySelector(at.partSelector)?.getBoundingClientRect();
  if (part === undefined) {
    return false;
  }
  const { box } = at;
  const place = overOpenerPlace({
    opener: at.opener,
    popUp: box,
    part: {
      left: part.left - box.left,
      top: part.top - box.top,
      width: part.width,
      height: part.height,
    },
    room: at.room,
  });
  if (place === undefined) {
    return false;
  }
  dialog.setAttribute("data-placed", "grown");
  dialog.style.setProperty("left", `${String(place.left)}px`);
  dialog.style.setProperty("top", `${String(place.top)}px`);
  return true;
}

/**
 * The part of the screen dialog, an open pop-up, may cover: the screen less the room at its edges
 * (.popover__room, tokens.css), as the browser lays that room out.
 */
function roomOf(dialog: HTMLDialogElement): ScreenBox {
  return (
    dialog.querySelector(".popover__room")?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    }
  );
}

/**
 * Scrolls the content of dialog, an open pop-up laid at its button, so that focused, its current
 * choice, comes to the button's middle as far as it can, as a select's list opens, on a big screen;
 * and then brings it into view with the context its scroller keeps around it (its scroll-padding,
 * list-box.css): a neighbour either side, though that moves the choice off the button's middle
 * (D408 §3).
 */
function scrollFocusedToOpener(
  dialog: HTMLDialogElement,
  focused: HTMLElement,
  at: { readonly opener: DOMRect; readonly isPhone: boolean },
): void {
  const laid = focused.getBoundingClientRect();
  if (!at.isPhone) {
    scrollerOf(focused, dialog)?.scrollBy({
      top: laid.top + laid.height / 2 - (at.opener.top + at.opener.height / 2),
    });
  }
  focused.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/**
 * The focused element's place in its list (its `li`, else itself) and the places either side of it,
 * where there are, as their top and bottom below the list's top, box: what a cut list must keep
 * (drop-down-place.ts's focusedAndBeside).
 */
function besideOf(focused: HTMLElement, box: DOMRect): { top: number; bottom: number } {
  const place = focused.closest("li") ?? focused;
  const above = place.previousElementSibling ?? place;
  const below = place.nextElementSibling ?? place;
  return {
    top: above.getBoundingClientRect().top - box.top,
    bottom: below.getBoundingClientRect().bottom - box.top,
  };
}

/**
 * Lays dialog, an open pop-up that grows out of its button (grownPlace), its tab on the button, and
 * says by its `data-tab-at` whether the tab is at its `start` or `end`, where the menu's corner above
 * it is square. Its `data-placed` says `grown`. What has focus is brought into view, its list cut.
 */
function layGrown(
  dialog: HTMLDialogElement,
  at: { readonly opener: DOMRect; readonly box: DOMRect; readonly room: ScreenBox },
): void {
  const { opener, box } = at;
  const place = grownPlace({ opener, popUp: box, room: at.room });
  dialog.setAttribute("data-placed", "grown");
  dialog.setAttribute("data-grow", place.isDown ? "down" : "up");
  const tabAt = tabAtOf(place.tabOffset, box.width - opener.width);
  if (tabAt === undefined) {
    dialog.removeAttribute("data-tab-at");
  } else {
    dialog.setAttribute("data-tab-at", tabAt);
  }
  dialog.style.setProperty("--popover-tab-offset", `${String(place.tabOffset)}px`);
  dialog.style.setProperty("left", `${String(place.left)}px`);
  dialog.style.setProperty("top", `${String(place.top)}px`);
  if (place.height !== undefined) {
    dialog.style.setProperty("max-height", `${String(place.height)}px`);
  }
  focusedIn(dialog)?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/**
 * Lays the pop-up where its placing puts it other than at its button as a list is: grown out of the
 * button, beside it, or a part of it over the button. Says whether it did.
 */
function layAwayFromOpener(
  dialog: HTMLDialogElement,
  at: Placing,
  boxes: { readonly opener: DOMRect; readonly box: DOMRect; readonly room: ScreenBox },
): boolean {
  if (at.isGrownFromOpener === true) {
    layGrown(dialog, boxes);
    return true;
  }
  if (at.isBesideOpener === true) {
    layBeside(dialog, boxes);
    return true;
  }
  return layPartOverOpener(dialog, { partSelector: at.partOverOpener, ...boxes });
}

/**
 * Lays dialog, an open pop-up, at opener (drop-down-place.ts), inside the room at the screen's edges
 * (roomOf): its part over the button where it names one and that fits (layPartOverOpener), else as
 * a list is; on a big screen, where the room's edge cuts it, cuts it to the height shown, its content
 * scrolling within it (a list, list-box.css), and brings what has focus in it, its current choice,
 * to the button (scrollFocusedToOpener). A pop-up shown from its top (isFromItsTop) has no choice to
 * lay over the button: its top is the button's, as a phone's is, and its content is not scrolled to
 * the button.
 */
function layAtOpener(
  dialog: HTMLDialogElement,
  at: { readonly opener: HTMLElement } & Placing,
): void {
  const openerBox = at.opener.getBoundingClientRect();
  const isPhone = isPhoneWidth();
  dialog.style.setProperty("--popover-opener-width", `${String(openerBox.width)}px`);
  dialog.style.setProperty("--popover-opener-height", `${String(openerBox.height)}px`);
  dialog.style.removeProperty("max-height");
  dialog.style.removeProperty("--popover-tab-offset");
  const box = dialog.getBoundingClientRect();
  const room = roomOf(dialog);
  if (layAwayFromOpener(dialog, at, { opener: openerBox, box, room })) {
    return;
  }
  dialog.setAttribute("data-placed", isPhone ? "over" : "at");
  const focused = at.isFromItsTop ? undefined : focusedIn(dialog);
  const focusedBox = focused?.getBoundingClientRect();
  const { left, top, height } = listPlace({
    opener: openerBox,
    list: box,
    focusedMiddle:
      focusedBox === undefined ? undefined : focusedBox.top + focusedBox.height / 2 - box.top,
    focusedAndBeside: focused === undefined ? undefined : besideOf(focused, box),
    room,
    isPhone,
  });
  dialog.style.setProperty("left", `${String(left)}px`);
  dialog.style.setProperty("top", `${String(top)}px`);
  if (height < box.height) {
    dialog.style.setProperty("max-height", `${String(height)}px`);
  }
  if (focused !== undefined) {
    scrollFocusedToOpener(dialog, focused, { opener: openerBox, isPhone });
  }
}

/**
 * Lays the open pop-up at the button that opened it (layAtOpener), as it opens, after what it holds
 * has focused its current choice, and again as the screen changes size and as what it holds changes
 * in its place (tellPopoverContentChanged). The dialog's `data-placed`
 * says how: `at` a big screen's button, `over` a phone's, `grown` out of it (layPartOverOpener), or
 * `beside` it (layBeside).
 */
export function usePlacedAtOpener(
  ref: RefObject<HTMLDialogElement | null>,
  openerRef: RefObject<HTMLElement | null>,
  placing: Placing,
): void {
  const { isFromItsTop, partOverOpener, isGrownFromOpener, isBesideOpener } = placing;
  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) {
      return undefined;
    }
    const lay = (): void => {
      if (openerRef.current !== null) {
        layAtOpener(dialog, {
          opener: openerRef.current,
          isFromItsTop,
          partOverOpener,
          isGrownFromOpener,
          isBesideOpener,
        });
      }
    };
    lay();
    window.addEventListener("resize", lay);
    dialog.addEventListener(contentChangedEvent, lay);
    // Grown out of its button, its bottom is the button's whatever its height: laid again as its
    // panel's size changes, what it holds arriving after it opens (a dialog's code loaded later, the
    // owner, 2026-11-23: Cast's ran off the screen's bottom the first time) or changing while open.
    const panel = dialog.querySelector(".popover__panel");
    const sized =
      isGrownFromOpener === true && panel !== null && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(lay)
        : undefined;
    if (panel !== null) {
      sized?.observe(panel);
    }
    return () => {
      window.removeEventListener("resize", lay);
      dialog.removeEventListener(contentChangedEvent, lay);
      sized?.disconnect();
    };
  }, [ref, openerRef, isFromItsTop, partOverOpener, isGrownFromOpener, isBesideOpener]);
}

/**
 * Closes dialog, a pop-up grown out of its button, at a press on its tab, which lies where its
 * button is and so is pressed as the button would be to close it, or on its box beside the tab,
 * which shows nothing there: neither is its backdrop, which closes it already (modal-layer.ts).
 */
export function useGrownTabCloses(
  ref: RefObject<HTMLDialogElement | null>,
  isGrown: boolean,
  onClose: () => void,
): void {
  const onCloseRef = useLatest(onClose);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null || !isGrown) {
      return undefined;
    }
    const pressed = (event: MouseEvent): void => {
      const { target } = event;
      if (target instanceof Element && target.closest(".popover__tab") !== null) {
        onCloseRef.current();
        return;
      }
      // Its box beside the tab; a press outside the box the modal layer closes it for.
      const box = dialog.getBoundingClientRect();
      const isInItsBox =
        event.clientX >= box.left &&
        event.clientX <= box.right &&
        event.clientY >= box.top &&
        event.clientY <= box.bottom;
      if (target === dialog && isInItsBox) {
        onCloseRef.current();
      }
    };
    dialog.addEventListener("click", pressed);
    return () => {
      dialog.removeEventListener("click", pressed);
    };
  }, [ref, isGrown, onCloseRef]);
}

/**
 * What a dialog grows out of, as a menu does out of its button (Popover's tab): the button, and what
 * its tab shows, what the button shows.
 */
export interface GrownFrom {
  readonly openerRef: RefObject<HTMLElement | null>;
  readonly tab: ReactNode;
}

const noOpener: RefObject<HTMLElement | null> = { current: null };

/**
 * Lays dialog, open, grown out of grownFrom's button as a menu is (layGrown), as the screen changes
 * size too, and closes it at a press on its tab; does nothing where grownFrom is undefined.
 */
export function useGrownOutOf(
  ref: RefObject<HTMLDialogElement | null>,
  grownFrom: GrownFrom | undefined,
  onClose: () => void,
): void {
  usePlacedAtOpener(ref, grownFrom?.openerRef ?? noOpener, {
    isFromItsTop: true,
    isGrownFromOpener: grownFrom !== undefined,
  });
  useGrownTabCloses(ref, grownFrom !== undefined, onClose);
}

/**
 * Where a grown pop-up's tab stands at one of its corners: "start" where it starts at the pop-up's
 * start, "end" where it ends at its end (lastOffset, the pop-up's width less the opener's), within a
 * pixel's rounding; undefined between, where both its shoulders are drawn.
 */
function tabAtOf(tabOffset: number, lastOffset: number): "start" | "end" | undefined {
  const edgeRoom = 1;
  if (tabOffset < edgeRoom) {
    return "start";
  }
  return tabOffset > lastOffset - edgeRoom ? "end" : undefined;
}
