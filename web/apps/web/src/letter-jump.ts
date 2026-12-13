// SPDX-License-Identifier: MPL-2.0

/**
 * The alphabet rail's platform part (alphabet-rail.tsx): standing the rail at a poster's letter, and
 * a jump to a letter showing its poster at the view's top, kept there while the list settles.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { focusAndShow } from "./focus-navigation.ts";
import { useLatest } from "./latest.ts";
import { placeOfLetter, type LetterJump, type StandRailAt } from "./rail-letters.ts";
import { standTabStopAt } from "./roving-tab-stop.ts";
import { clearOfTheBannerPx } from "./scroll-into-view.ts";
import type { Pages } from "./use-pages.ts";

/**
 * A list's alphabet rail, and how to stand it at a letter: its letter becomes the rail's Tab stop and
 * where an arrow entering the rail goes (standTabStopAt), unless focus is in the rail already. A
 * letter the rail does not show (its letters still loading) leaves it as it is.
 */
export function useRailStand(): {
  readonly railRef: RefObject<HTMLOListElement | null>;
  readonly standAt: StandRailAt;
} {
  const railRef = useRef<HTMLOListElement>(null);
  const standAt = useCallback((letter: string | undefined) => {
    const rail = railRef.current;
    const button = [...(rail?.querySelectorAll<HTMLElement>(".alphabet-rail__letter") ?? [])].find(
      (each) => each.textContent === letter,
    );
    if (rail !== null && button !== undefined) {
      standTabStopAt(rail, button);
    }
  }, []);
  return useMemo(() => ({ railRef, standAt }), [standAt]);
}

/**
 * Focuses a poster jumped to, its row scrolled to the view's top, clear of the banner, and kept there
 * while the list around it settles (keepAtTop); whether the page's end stopped it short, below the
 * top, as it does where too little of the list is drawn after the poster to scroll that far.
 */
export function showAtTop(poster: HTMLElement): boolean {
  // A test's DOM may have no scrolling at all.
  if (typeof poster.scrollIntoView === "function") {
    poster.scrollIntoView({ block: "start" });
  }
  // Focused as a key would, a remote's press being one; scrolled on, gently, clear of the banner.
  focusAndShow(poster, true);
  keepAtTop(poster);
  const isScrolledToTheEnd =
    window.scrollY >= document.documentElement.scrollHeight - window.innerHeight - 1;
  return isScrolledToTheEnd && poster.getBoundingClientRect().top > clearOfTheBannerPx() + 1;
}

/**
 * The poster a jump shows, by its place in the list's items, the last's for -1, and once shown, the
 * poster itself.
 */
interface JumpedTo {
  readonly place: number;
  readonly shown?: HTMLElement;
}

/**
 * What a person does to go on from a poster: a page scrolled by its layout alone (the browser
 * keeping what is on screen in place as the list grows) is none of these.
 */
const goingOnEvents = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/**
 * How long a poster jumped to is kept at the top while the list around it settles, in milliseconds:
 * the few frames its newly drawn cards take to be laid out at their own heights, with room for a
 * slow device's frames. A justified constant, a bound on a wait, not a measure of the list.
 */
const settlingMs = 1000;

/** Ends the keeping of the poster last jumped to at the top, if it is still kept. */
let stopKeeping: (() => void) | undefined;

/**
 * Keeps poster at the top, clear of the banner, while the list around it settles: its cards are laid
 * out only near the view (content-visibility), so those drawn by the jump take their own heights a
 * frame after it, and Firefox keeps some other card in place as they do, carrying the poster down
 * the page (the owner, Firefox, 2026-11-11: the ring started at the page's top and moved down onto
 * the poster). Each time the list changes size, before it is drawn, the poster goes back to the top;
 * it stops once the person goes on, focus leaves the poster, or the list has had time to settle.
 */
function keepAtTop(poster: HTMLElement): void {
  stopKeeping?.();
  const list = poster.closest("ul, ol");
  if (list === null || typeof ResizeObserver === "undefined") {
    return;
  }
  const resizes = new ResizeObserver(() => {
    if (document.activeElement !== poster) {
      stop();
      return;
    }
    const off = poster.getBoundingClientRect().top - clearOfTheBannerPx();
    if (Math.abs(off) > 1) {
      window.scrollBy({ top: off });
    }
  });
  const timer = window.setTimeout(stop, settlingMs);
  function stop(): void {
    resizes.disconnect();
    window.clearTimeout(timer);
    for (const event of goingOnEvents) {
      window.removeEventListener(event, stop, { capture: true });
    }
    stopKeeping = undefined;
  }
  for (const event of goingOnEvents) {
    window.addEventListener(event, stop, { capture: true, passive: true });
  }
  resizes.observe(list);
  stopKeeping = stop;
}

/**
 * Shows the poster jumpedTo names in list at the top, if it is drawn; what is left to do: jumpedTo
 * itself while it is not drawn yet, the poster shown while the page's end stopped it short and the
 * list has more to draw (which the caller draws), undefined once done or once focus went on from it.
 */
function showJumpedTo(
  jumpedTo: JumpedTo,
  list: HTMLElement | null,
  hasMore: boolean,
): JumpedTo | undefined {
  const { place, shown } = jumpedTo;
  if (shown !== undefined && document.activeElement !== shown) {
    // Focus went on from the poster before the page after it came.
    return undefined;
  }
  const poster = list?.querySelectorAll<HTMLElement>(".poster-grid > li > a")[place];
  if (poster === undefined) {
    return jumpedTo;
  }
  return showAtTop(poster) && hasMore ? { place, shown: poster } : undefined;
}

/**
 * How many entries a jump draws past the one it found, at once: rows enough below it to scroll it to
 * the view's top.
 */
const drawnPastAJump = 60;

/**
 * Shows the poster a jump found once it is drawn, at each drawing of the list, drawing the rows
 * after it while the page's end stops it short of the top and the person has not gone on from it;
 * a way to say which poster, by its place in the list's items.
 */
function useJumpedToShown<T>(
  pages: Pages<T>,
  listRef: RefObject<HTMLElement | null>,
): (place: number) => void {
  const { drawThrough, loadedSoFar, held } = pages;
  // The poster to focus once it is drawn, undefined for none.
  const toFocusRef = useRef<JumpedTo | undefined>(undefined);
  const [found, setFound] = useState(0);
  useEffect(() => {
    const goOn = (): void => {
      if (toFocusRef.current?.shown !== undefined) {
        toFocusRef.current = undefined;
      }
    };
    for (const event of goingOnEvents) {
      window.addEventListener(event, goOn, { capture: true, passive: true });
    }
    return () => {
      for (const event of goingOnEvents) {
        window.removeEventListener(event, goOn, { capture: true });
      }
    };
  }, []);
  useEffect(() => {
    const jumpedTo = toFocusRef.current;
    if (jumpedTo === undefined) {
      return;
    }
    const drawn = loadedSoFar.state === "loaded" ? loadedSoFar.value.items.length : 0;
    const left = showJumpedTo(jumpedTo, listRef.current, drawn < (held?.length ?? 0));
    toFocusRef.current = left;
    if (left?.shown !== undefined) {
      drawThrough(drawn + drawnPastAJump);
    }
  }, [found, loadedSoFar, held, listRef, drawThrough]);
  return useCallback((place: number) => {
    toFocusRef.current = { place };
    setFound((count) => count + 1);
  }, []);
}

/**
 * Moves a list by name or file name to the first title under the letter jump names or one after it,
 * # to the first of all; Z to A, to the first under it or one before it (placeOfLetter): it finds
 * the place among the entries the list holds, whole (D475), with no request, draws the list through
 * it at once, and focuses its poster at the top of the view, so a remote goes on from there; where
 * no title is under the letter or one after it, the last. Where the list's drawn end is too soon
 * below the poster to scroll it to the top, it draws more and shows it there again, until it is at
 * the top or the list ends (the owner, 2026-11-02), unless the person went on from it in between. A
 * jump pressed before the list is read lands once it is.
 */
export function useLetterJump<T extends { readonly letter?: string | undefined }>(props: {
  readonly isZToA?: boolean | undefined;
  readonly jump: LetterJump | undefined;
  readonly pages: Pages<T>;
  readonly listRef: RefObject<HTMLElement | null>;
}): void {
  const { jump, listRef, pages } = props;
  const isZToA = props.isZToA === true;
  const showWhenDrawn = useJumpedToShown(pages, listRef);
  // Read through a ref, so the list read again does not jump again: only a letter, or the list's
  // first read, does.
  const heldRef = useLatest(pages.held);
  const isHeld = pages.held !== undefined;
  const { drawThrough } = pages;
  useEffect(() => {
    const held = heldRef.current;
    if (jump === undefined || held === undefined || held.length === 0) {
      return;
    }
    const found = placeOfLetter(held, jump.letter, isZToA);
    const place = found < 0 ? held.length - 1 : found;
    drawThrough(place + 1 + drawnPastAJump);
    showWhenDrawn(place);
  }, [jump, isHeld, isZToA, drawThrough, showWhenDrawn, heldRef]);
}
