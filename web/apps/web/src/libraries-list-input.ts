// SPDX-License-Identifier: MPL-2.0

/**
 * What a pointer and the keys do in the list of a person's libraries (libraries-list.tsx, D722 §5):
 * a mouse drags a row, a finger carries one it has pressed and held, the keys step one its menu's
 * Move took, and each drives the one move (library-order-moving.ts). Also what opens a row's menu,
 * what closes the list and where focus goes as it opens and closes. The list draws; it calls these.
 */

import { useEffect, useRef, type RefObject } from "react";

import { isMenuKey } from "./card-hold.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import type { Command } from "./input-buttons.ts";
import { useCommands } from "./input-told.ts";
import { useLatest } from "./latest.ts";
import { placeMove, stepMove } from "./library-move.ts";
import type { LibraryOrderMoving } from "./library-order-moving.ts";

/**
 * How long a finger rests on a row before it carries it, in ms (D722 §5, the handoff's "about
 * 0.5 s"): the platforms' own long press. A justified constant.
 */
export const fingerTakesAfterMs = 500;

/**
 * How far a pointer travels from where it went down before the press is no click, in CSS px: a
 * mouse then drags the row, and a finger that has not yet held long enough is scrolling the list. A
 * justified constant, the platforms' own slop for a drag.
 */
export const dragStartsPastPx = 6;

/** The attribute a row carries: its library's id. */
export const libraryRowAttribute = "data-library-id";

/**
 * The attribute of a control that opens the list from outside its opener's place, a phone's
 * drawer's Libraries row (navigation-panel.tsx): the press that opens the list there is no press
 * outside it.
 */
export const opensLibrariesListAttribute = "data-opens-libraries-list";

/** The class of a row's link, which a pointer presses to move the row. */
const linkClass = "libraries-list__link";

/** The class of a row's "…", which opens its menu. */
export const rowMoreClass = "libraries-list__more";

/** The class of the line between the favorites and the rest. */
export const lineClass = "libraries-list__line";

/** A press on a row that may become a move: where it went down, and what it has become. */
interface RowPress {
  readonly libraryId: number;
  readonly pointerId: number;
  readonly isFinger: boolean;
  readonly x: number;
  readonly y: number;
  /** The finger's hold being timed, where it is one. */
  readonly holding: ReturnType<typeof setTimeout> | undefined;
  /** Whether the row is taken: the press is a move, and its release drops it. */
  readonly isCarrying: boolean;
}

/** The list's parts on the page: the list itself, and the rail's item that opens it. */
export interface LibrariesListParts {
  readonly list: RefObject<HTMLElement | null>;
  readonly opener: RefObject<HTMLElement | null>;
}

/** The row a press or a key is on, where it is on a row's link. */
function rowAt(target: EventTarget | null): HTMLElement | null {
  const link = target instanceof Element ? target.closest(`.${linkClass}`) : null;
  return link?.closest<HTMLElement>(`[${libraryRowAttribute}]`) ?? null;
}

/** The id of the library a row is of. */
function libraryIdOf(row: HTMLElement): number {
  return Number(row.getAttribute(libraryRowAttribute));
}

/** The height of the middle of an element on the screen. */
function middleOf(element: Element): number {
  const box = element.getBoundingClientRect();
  return box.top + box.height / 2;
}

/**
 * Where a pointer at height y would put the library libraryId in list: after how many of the other
 * rows, by their middles, and whether above the line's middle.
 */
function placeAt(
  list: HTMLElement,
  libraryId: number,
  y: number,
): { readonly before: number; readonly isAboveLine: boolean } {
  const rows = Array.from(list.querySelectorAll<HTMLElement>(`[${libraryRowAttribute}]`));
  const others = rows.filter((row) => libraryIdOf(row) !== libraryId);
  const line = list.querySelector(`.${lineClass}`);
  return {
    before: others.filter((row) => middleOf(row) < y).length,
    isAboveLine: line === null || y < middleOf(line),
  };
}

/** Keeps the click that follows a drop from following the row's link: the release was the drop's. */
function swallowTheDropsClick(): void {
  const swallow = (event: Event): void => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  // A release's click comes in the release's own task; one that has not come by the next is none.
  setTimeout(() => {
    window.removeEventListener("click", swallow, { capture: true });
  }, 0);
}

/**
 * A row carried by a pointer in the list at `list`: a mouse's press that travels past
 * dragStartsPastPx takes the row and carries it, as does a finger's that rests fingerTakesAfterMs
 * first; the release drops it, and a press that became neither is the link's own click. A finger
 * that travels before it has held is scrolling, and a gesture the browser takes back puts the row
 * where it was.
 */
class RowCarrying {
  private press: RowPress | undefined;

  constructor(
    private readonly list: HTMLElement,
    private readonly moving: () => LibraryOrderMoving,
  ) {}

  /** Forgets the press, its hold's timer with it. */
  readonly end = (): void => {
    clearTimeout(this.press?.holding);
    this.press = undefined;
  };

  readonly pressed = (event: PointerEvent): void => {
    const row = rowAt(event.target);
    if (row === null || event.button !== 0 || !event.isPrimary || this.press !== undefined) {
      return;
    }
    const isFinger = event.pointerType !== "mouse";
    const libraryId = libraryIdOf(row);
    this.press = {
      libraryId,
      pointerId: event.pointerId,
      isFinger,
      x: event.clientX,
      y: event.clientY,
      holding: isFinger
        ? setTimeout(() => {
            this.carry(libraryId);
          }, fingerTakesAfterMs)
        : undefined,
      isCarrying: false,
    };
  };

  readonly travelled = (event: PointerEvent): void => {
    const { press } = this;
    if (press?.pointerId !== event.pointerId) {
      return;
    }
    if (!press.isCarrying) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= dragStartsPastPx) {
        return;
      }
      if (press.isFinger) {
        this.end();
        return;
      }
      this.carry(press.libraryId);
    }
    const { before, isAboveLine } = placeAt(this.list, press.libraryId, event.clientY);
    this.moving().moveTo((move) => placeMove(move, before, isAboveLine));
  };

  readonly released = (event: PointerEvent): void => {
    if (this.press?.pointerId !== event.pointerId) {
      return;
    }
    if (this.press.isCarrying) {
      this.moving().drop();
      swallowTheDropsClick();
    }
    this.end();
  };

  readonly takenBack = (event: PointerEvent): void => {
    if (this.press?.pointerId !== event.pointerId) {
      return;
    }
    if (this.press.isCarrying) {
      this.moving().cancel();
    }
    this.end();
  };

  /** A finger carrying a row is not scrolling the list under it. */
  readonly touched = (event: TouchEvent): void => {
    if (this.press?.isCarrying === true) {
      event.preventDefault();
    }
  };

  /** Takes the pressed row: the press is a move from here, and its release drops it. */
  private carry(libraryId: number): void {
    if (this.press?.libraryId !== libraryId) {
      return;
    }
    this.press = { ...this.press, isCarrying: true };
    this.moving().take(libraryId, "pointer");
  }
}

/** A link is the browser's to drag as an address; in the list a drag is the row's. */
function keepTheLinkUndragged(event: DragEvent): void {
  if (rowAt(event.target) !== null) {
    event.preventDefault();
  }
}

/** Moves a row of the list by a pointer (RowCarrying). */
function useRowsCarried(list: RefObject<HTMLElement | null>, moving: LibraryOrderMoving): void {
  const movingRef = useLatest(moving);
  useEffect(() => {
    const element = list.current;
    if (element === null) {
      return undefined;
    }
    const carrying = new RowCarrying(element, () => movingRef.current);
    element.addEventListener("pointerdown", carrying.pressed);
    element.addEventListener("touchmove", carrying.touched, { passive: false });
    element.addEventListener("dragstart", keepTheLinkUndragged);
    window.addEventListener("pointermove", carrying.travelled);
    window.addEventListener("pointerup", carrying.released);
    window.addEventListener("pointercancel", carrying.takenBack);
    return () => {
      carrying.end();
      element.removeEventListener("pointerdown", carrying.pressed);
      element.removeEventListener("touchmove", carrying.touched);
      element.removeEventListener("dragstart", keepTheLinkUndragged);
      window.removeEventListener("pointermove", carrying.travelled);
      window.removeEventListener("pointerup", carrying.released);
      window.removeEventListener("pointercancel", carrying.takenBack);
    };
  }, [list, movingRef]);
}

/**
 * Opens a row's menu, its "…", from the row's link: at a mouse's secondary button, and at the Menu
 * key or Shift+F10 (card-hold.ts's isMenuKey). A finger's long press, which a browser also tells as
 * a context menu, is the hold that carries the row, so it opens nothing, the browser's own menu
 * for a link included.
 */
function useRowMenuOpened(list: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = list.current;
    if (element === null) {
      return undefined;
    }
    let isLastPressAFingers = false;
    const open = (row: HTMLElement): void => {
      row.querySelector<HTMLElement>(`.${rowMoreClass}`)?.click();
    };
    const pressed = (event: PointerEvent): void => {
      isLastPressAFingers = event.pointerType !== "mouse";
    };
    const asked = (event: MouseEvent): void => {
      const row = rowAt(event.target);
      if (row === null) {
        return;
      }
      event.preventDefault();
      if (!isLastPressAFingers) {
        open(row);
      }
    };
    const keyed = (event: KeyboardEvent): void => {
      const row = rowAt(event.target);
      if (row !== null && isMenuKey(event)) {
        event.preventDefault();
        open(row);
      }
    };
    element.addEventListener("pointerdown", pressed);
    element.addEventListener("contextmenu", asked);
    element.addEventListener("keydown", keyed);
    return () => {
      element.removeEventListener("pointerdown", pressed);
      element.removeEventListener("contextmenu", asked);
      element.removeEventListener("keydown", keyed);
    };
  }, [list]);
}

/** What a key does to the row the keys move: Up and Down step it, and OK, pressed and not held on, drops it. */
function moveByKey(moving: LibraryOrderMoving, command: Command, isHeldOn: boolean): void {
  if (command === "up" || command === "down") {
    moving.moveTo((move) => stepMove(move, command));
  } else if (command === "select" && !isHeldOn) {
    moving.drop();
  }
}

/** Whether target is a row's link, or in one: the list's left edge, the rail beside it. */
function isOnALink(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(`.${linkClass}`) !== null;
}

/**
 * What the keys do in the list. While a row is moved by them, Up and Down step it, OK drops it and
 * Back puts it back, focus kept on its link as it moves; Back also puts back a row a pointer
 * carries. With no row moved, Back closes the list, and so does Left from a row's link, towards the
 * rail it opened from, as Left closes any chooser (the owner, 2026-10-28: "moving left/right while
 * in a chooser or menu closes it"); Right goes to the row's menu.
 */
function useListKeys(
  list: RefObject<HTMLElement | null>,
  moving: LibraryOrderMoving,
  close: () => void,
): void {
  useCommands(list, (detail, event) => {
    if (event.defaultPrevented) {
      return;
    }
    const { command } = detail;
    if (moving.movedBy === undefined) {
      if (command === "back" || (command === "left" && isOnALink(event.target))) {
        event.preventDefault();
        close();
      }
      return;
    }
    if (command === "back") {
      event.preventDefault();
      moving.cancel();
    } else if (moving.movedBy === "keys") {
      event.preventDefault();
      moveByKey(moving, command, detail.hold === "continue");
    }
  });
  const { movedId, movedBy, order } = moving;
  useEffect(() => {
    if (movedBy !== "keys" || movedId === undefined) {
      return;
    }
    const row = list.current?.querySelector(`[${libraryRowAttribute}="${String(movedId)}"]`);
    focusWithTheBrowsersRing(row?.querySelector<HTMLElement>(`.${linkClass}`) ?? null);
  }, [list, movedId, movedBy, order]);
}

/**
 * Whether focus stands on a control outside list: what closed the list then took it, a phone's
 * drawer opened in its place (navigation-tabs.tsx), and it is not taken back to the list's opener.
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
      if (!isInList || target.closest(`.${linkClass}`) !== null) {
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
      list.current?.querySelector<HTMLElement>(`.${linkClass}[aria-current="page"]`) ??
      list.current?.querySelector<HTMLElement>(`.${linkClass}`);
    if (isOpen) {
      focusWithTheBrowsersRing(first ?? null);
    } else if (!isFocusTakenElsewhere(list.current)) {
      focusWithTheBrowsersRing(opener.current, { preventScroll: true });
    }
  }, [isOpen, list, opener]);
}

/** Everything a pointer and the keys do in the list (this file's head), for the list at parts. */
export function useLibrariesListInput(
  parts: LibrariesListParts,
  moving: LibraryOrderMoving,
  opening: { readonly isOpen: boolean; readonly onClose: () => void },
): void {
  useRowsCarried(parts.list, moving);
  useRowMenuOpened(parts.list);
  useListKeys(parts.list, moving, opening.onClose);
  useListOpening(parts, opening.isOpen, opening.onClose);
}
