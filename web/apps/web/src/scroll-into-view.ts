// SPDX-License-Identifier: MPL-2.0

/**
 * Scrolling the element focus moved to into view (focus-navigation.ts): no further than it must be,
 * clear of the banner over the page's top and of the window's bottom edge, or of a phone's bar of
 * tabs over it, a row moved up to with its heading, and to the page's top where it shows there.
 */

import { coversBottomAttribute, coversTopAttribute, rowHeadingAttribute } from "./focus-engine.ts";

/**
 * The room kept between a focused element and the banner over it, or the window's bottom edge under
 * it, in CSS pixels: the focus ring's two widths and a little air (tokens.css). A justified
 * constant, the ring's geometry.
 */
const roomAroundFocusPx = 12;

/**
 * How far down the view a focused element's top must be to show clear of the banner over the page's
 * top, cover, the banner itself where the caller has it: the room kept below it; below nothing where
 * no banner covers the page.
 */
export function clearOfTheBannerPx(
  cover: Element | null = document.querySelector(`[${coversTopAttribute}]`),
): number {
  return (cover?.getBoundingClientRect().bottom ?? 0) + roomAroundFocusPx;
}

/**
 * How far down the window the page shows, in CSS pixels: to the top of the highest of what is fixed
 * over the page's bottom (coversBottomAttribute: a phone's bar of tabs, the bar of what plays over
 * them), else to the window's bottom edge.
 */
export function shownToThePx(): number {
  const height = document.documentElement.clientHeight;
  const covers = document.querySelectorAll(`[${coversBottomAttribute}]`);
  return Math.min(height, ...[...covers].map((cover) => cover.getBoundingClientRect().top));
}

/**
 * Scrolls element into view and clear of a banner (scrollIntoViewGently): no further than it must
 * be, but for a scroll up, which goes on to show the heading of a row moved up to, and to the page's
 * top where element shows whole there.
 */
function scrollClear(element: HTMLElement, isMovedTo: boolean): void {
  // Fixed to the window, nothing to scroll brings it clear, and the browser's own scroll moved the
  // page under it all the same.
  if (isFixedToTheWindow(element)) {
    return;
  }
  const from = window.scrollY;
  scrollNoFurtherThanItMust(element, isMovedTo);
  if (window.scrollY < from) {
    withItsRowsHeading(element, isMovedTo);
    toThePagesTopWhereItShowsThere(element);
  }
}

/**
 * Where focus was moved up to element in a row of posters whose heading is named
 * (rowHeadingAttribute), scrolls up on until the heading too is clear of the banner: a scroll no
 * further than element needed left the row's heading under the banner (the owner, 2026-12-14). It
 * goes no further than keeps element's focus ring whole above the window's bottom edge.
 */
function withItsRowsHeading(element: HTMLElement, isMovedTo: boolean): void {
  const heading = isMovedTo ? headingOfTheRowAround(element) : undefined;
  if (heading === undefined) {
    return;
  }
  const short = clearOfTheBannerPx() - heading.getBoundingClientRect().top;
  const shownTo = shownToThePx() - roomAroundFocusPx;
  const room = shownTo - element.getBoundingClientRect().bottom;
  const by = Math.min(short, room);
  if (by > 0) {
    window.scrollBy({ top: -by });
  }
}

/** The heading the row of posters around element names as its own (rowHeadingAttribute), if any. */
function headingOfTheRowAround(element: HTMLElement): HTMLElement | undefined {
  const id = element.closest(`[${rowHeadingAttribute}]`)?.getAttribute(rowHeadingAttribute);
  if (id === undefined || id === null) {
    return undefined;
  }
  return document.getElementById(id) ?? undefined;
}

/**
 * Scrolls element into view no further than it must be, across as in a row of tiles and down as on a
 * page, and clear of a banner over the page's top where it is on the page: an open dialog's control,
 * over the banner, moves no page under it (a drop-down's Close, the owner on a Fire TV, 2026-10-28).
 */
export function scrollIntoViewGently(element: HTMLElement, isMovedTo = false): void {
  // A test's DOM may have no scrolling at all.
  if (typeof element.scrollIntoView !== "function") {
    return;
  }
  if (fillsTheViewAlready(element.getBoundingClientRect())) {
    return;
  }
  scrollClear(element, isMovedTo);
  keepClearAsItsListIsLaidOut(element, isMovedTo);
}

/** Ends the watch keepClearAsItsListIsLaidOut keeps for the element last scrolled to, if one is kept. */
let endWatch: (() => void) | undefined;

/** How many frames after a scroll its list's rows are watched being laid out. */
const settlingFrames = 3;

/**
 * In a list whose items the browser skips laying out while they are off screen
 * (content-visibility: auto, the films' grid), a scroll goes by the skipped rows' guessed size, and
 * the rows it brings into view are laid out at their own size a frame later, moving element: on a
 * slow machine, past the window's edge (a desktop's window, 43 px, the v0.8.2 tag's CI, 2026-11-17).
 * As the list is laid out over the next few frames, element is scrolled into view again while it has
 * focus; never after, where a scroll of the reader's own would be undone.
 */
function keepClearAsItsListIsLaidOut(element: HTMLElement, isMovedTo: boolean): void {
  endWatch?.();
  const list = skippedItemAround(element)?.parentElement;
  if (list === null || list === undefined || typeof ResizeObserver === "undefined") {
    return;
  }
  let frame = 0;
  const watching = new ResizeObserver(() => {
    if (document.activeElement === element) {
      scrollClear(element, isMovedTo);
    }
  });
  const end = (): void => {
    watching.disconnect();
    cancelAnimationFrame(frame);
    if (endWatch === end) {
      endWatch = undefined;
    }
  };
  let framesLeft = settlingFrames;
  const countFrame = (): void => {
    framesLeft -= 1;
    if (framesLeft <= 0) {
      end();
    } else {
      frame = requestAnimationFrame(countFrame);
    }
  };
  endWatch = end;
  watching.observe(list);
  frame = requestAnimationFrame(countFrame);
}

/** The nearest of element's containers the browser may skip laying out (content-visibility: auto). */
function skippedItemAround(element: Element): Element | undefined {
  for (let at = element.parentElement; at !== null; at = at.parentElement) {
    if (getComputedStyle(at).contentVisibility === "auto") {
      return at;
    }
  }
  return undefined;
}

/**
 * Whether an element too tall to show whole under the banner already has most of that room: its top
 * clear of the banner and in the room's upper half, the rest running off the bottom. No scroll shows
 * it whole, so none is made: a film's video on a phone held sideways, given focus back as the cast's
 * picker closed, moved the whole page up for a frame as the cast began (the owner, 2026-11-28).
 */
function fillsTheViewAlready(box: DOMRect): boolean {
  const height = shownToThePx();
  const hiddenBy = clearOfTheBannerPx();
  return (
    box.height > height - hiddenBy && box.top >= hiddenBy && box.top <= (hiddenBy + height) / 2
  );
}

/**
 * Scrolls element into view no further than it must be, and clear of a banner (scrollClear).
 * Where focus was moved to it (isMovedTo), as by an arrow or given back to a dialog's opener (the
 * owner, 2026-11-18), and it was not already in view whole, its
 * focus ring is brought whole above the window's bottom edge too, or above a phone's bar of tabs
 * (D722 §1), which no control is left focused under: the ring is drawn outside the
 * element's box, which "nearest" alone brings only to the edge, so moving down the ring's bottom was
 * off the screen (the owner, Firefox and a Fire TV, 2026-11-17).
 */
function scrollNoFurtherThanItMust(element: HTMLElement, isMovedTo: boolean): void {
  const height = shownToThePx();
  const wasBelow = element.getBoundingClientRect().bottom > height;
  element.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (element.closest(`dialog[open], [${coversBottomAttribute}]`) !== null) {
    return;
  }
  const cover = document.querySelector(`[${coversTopAttribute}]`);
  if (cover?.contains(element) === true) {
    return;
  }
  const bottom = element.getBoundingClientRect().bottom;
  const shownTo = height - roomAroundFocusPx;
  // Under a bar of tabs "nearest" brings it only to the window's edge, the bar still over it.
  if (
    isMovedTo &&
    wasBelow &&
    bottom > shownTo &&
    bottom <= document.documentElement.clientHeight
  ) {
    window.scrollBy({ top: bottom - shownTo });
  }
  if (cover === null) {
    return;
  }
  const hiddenBy = clearOfTheBannerPx(cover);
  const top = element.getBoundingClientRect().top;
  if (top < hiddenBy) {
    window.scrollBy({ top: top - hiddenBy });
  }
}

/**
 * Whether element stands on what is fixed to the window (position: fixed, the navigation's rail)
 * with nothing between that scrolls: scrolling the page never moves it, so no scroll brings it clear
 * of anything. Its foot, You, under the line the bar of what plays draws across the window, scrolled
 * the posters up a step at every arrow to it (the owner, 2026-12-21). An open dialog's list, fixed
 * too, scrolls within itself, and is scrolled.
 */
function isFixedToTheWindow(element: HTMLElement): boolean {
  for (let at: HTMLElement | null = element; at !== null; at = at.parentElement) {
    const style = getComputedStyle(at);
    if (at.scrollHeight > at.clientHeight && /auto|scroll/u.test(style.overflowY)) {
      return false;
    }
    if (style.position === "fixed") {
      return true;
    }
  }
  return false;
}

/**
 * Scrolls the page to its top where element shows whole there too: a scroll up no further than
 * element needs left the page a little down, its heading under the banner, with nothing gained by
 * it (Home's first row, come back up to, the lead's Fire TV, 2026-12-13). A page not scrolled up
 * for element stays where it is: one come back to keeps its window (D637).
 */
function toThePagesTopWhereItShowsThere(element: HTMLElement): void {
  const shownTo = shownToThePx() - roomAroundFocusPx;
  if (element.getBoundingClientRect().bottom + window.scrollY <= shownTo) {
    window.scrollTo({ top: 0 });
  }
}
