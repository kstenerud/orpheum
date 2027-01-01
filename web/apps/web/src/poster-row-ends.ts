// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState, type RefObject } from "react";

// A row of posters' ends (poster-row.tsx): whether it has more out of view either way, and its
// scroll a page on or back.

/** Which way an arrow scrolls a row: back to its start, or on to its end. */
export type RowDirection = "back" | "on";

/** Whether a row has more out of view before what it shows, and after it. */
export interface RowEnds {
  readonly hasMoreBack: boolean;
  readonly hasMoreOn: boolean;
}

/** A pixel's slack, for a scroll position a browser keeps as a fraction. */
const slackPixels = 1;

/**
 * No more either way: a row that fits, and the arrows on a device they show on none of, which is
 * any but a mouse's (layout-decision.ts's useLayout, and the root's data-input in poster-row.css).
 */
export const noEnds: RowEnds = { hasMoreBack: false, hasMoreOn: false };

/** How much of an end poster shows for the row to count it in view: all of it, but a pixel's rounding. */
const wholeShown = 0.98;

/**
 * Whether the list has more out of view either way: whether its first poster and its last are
 * wholly in view, watched by an IntersectionObserver, which says only when one comes into view or
 * leaves it, so a scroll on a television measures nothing frame by frame (web architecture audit,
 * 2026-11-10). The arrows (a mouse's) and the edge fades (every device's) both read it.
 */
export function useRowEnds(listRef: RefObject<HTMLUListElement | null>): RowEnds {
  const [ends, setEnds] = useState<RowEnds>(noEnds);
  useEffect(() => {
    const list = listRef.current;
    if (list === null || typeof IntersectionObserver === "undefined") {
      return undefined;
    }
    const whole = new Map<Element, boolean>();
    const watched: { first: Element | null; last: Element | null } = { first: null, last: null };
    const show = (): void => {
      const next = {
        hasMoreBack: watched.first !== null && whole.get(watched.first) === false,
        hasMoreOn: watched.last !== null && whole.get(watched.last) === false,
      };
      setEnds((shown) =>
        shown.hasMoreBack === next.hasMoreBack && shown.hasMoreOn === next.hasMoreOn ? shown : next,
      );
    };
    const sight = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          whole.set(record.target, record.intersectionRatio >= wholeShown);
        }
        show();
      },
      { root: list, threshold: [wholeShown] },
    );
    // The posters at the ends, watched afresh as posters come and go.
    const watchEnds = (): void => {
      const [first, last] = [list.firstElementChild, list.lastElementChild];
      for (const was of [watched.first, watched.last]) {
        if (was !== null && was !== first && was !== last) {
          sight.unobserve(was);
          whole.delete(was);
        }
      }
      for (const end of [first, last]) {
        if (end !== null && !whole.has(end)) {
          sight.observe(end);
        }
      }
      watched.first = first;
      watched.last = last;
      show();
    };
    watchEnds();
    const changes =
      typeof MutationObserver === "undefined" ? undefined : new MutationObserver(watchEnds);
    changes?.observe(list, { childList: true });
    return () => {
      sight.disconnect();
      changes?.disconnect();
    };
  }, [listRef]);
  return ends;
}

/** A computed length in pixels; none, as for "auto", is 0. */
function pixelsOf(length: string): number {
  const pixels = parseFloat(length);
  return Number.isNaN(pixels) ? 0 : pixels;
}

/**
 * Scrolls a row by about its width less one poster, which stays in view at the other end for where
 * the row was: on, the last poster wholly in view comes to the start; back, the row moves so the
 * first wholly in view ends at the end. Each lands with a poster at the start, where the row's
 * scroll-snap would put one, clear of the edge fade (its scroll-padding); at once for a person who
 * asked for less motion. What is in view counts the posters under the fades: the row's box less its
 * padding, the focus ring's room.
 */
export function scrollRowAPage(
  listRef: RefObject<HTMLElement | null>,
  direction: RowDirection,
): void {
  const list = listRef.current;
  if (list === null) {
    return;
  }
  const style = getComputedStyle(list);
  const box = list.getBoundingClientRect();
  const boxStart = box.left + list.clientLeft;
  const viewStart = boxStart + pixelsOf(style.paddingLeft);
  const viewEnd = boxStart + list.clientWidth - pixelsOf(style.paddingRight);
  const posters = [...list.children].map((poster) => poster.getBoundingClientRect());
  const target =
    direction === "on"
      ? posterBroughtOn(posters, viewStart, viewEnd)
      : posterBroughtBack(posters, viewStart, viewEnd);
  if (target === undefined) {
    return;
  }
  const isReduced =
    typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  list.scrollTo({
    left: list.scrollLeft + target.left - (boxStart + pixelsOf(style.scrollPaddingLeft)),
    behavior: isReduced ? "instant" : "smooth",
  });
}

/**
 * Scrolls a row sideways, and nothing else, as far as brings one of its posters wholly into view and
 * clear of the edge fade (the row's scroll-padding), where a focused poster stands: no further than
 * it must, and not at all where the poster stands clear already. The row alone scrolls, as
 * scrollIntoView would scroll the page down to the row too, past what is above it on a short screen
 * (the Fire TV, 2026-11-02).
 */
export function showPosterInRow(list: HTMLElement, poster: HTMLElement): void {
  const style = getComputedStyle(list);
  const boxStart = list.getBoundingClientRect().left + list.clientLeft;
  const clearStart = boxStart + pixelsOf(style.scrollPaddingLeft);
  const clearEnd = boxStart + list.clientWidth - pixelsOf(style.scrollPaddingRight);
  const box = poster.getBoundingClientRect();
  if (box.left < clearStart) {
    list.scrollBy({ left: box.left - clearStart, behavior: "instant" });
  } else if (box.right > clearEnd) {
    list.scrollBy({ left: box.right - clearEnd, behavior: "instant" });
  }
}

/** Scrolling on: the last poster wholly in view, else the one after the first in view. */
function posterBroughtOn(
  posters: readonly DOMRect[],
  viewStart: number,
  viewEnd: number,
): DOMRect | undefined {
  const firstShown = posters.findIndex((poster) => poster.right > viewStart + slackPixels);
  const lastWhole = posters.findLastIndex((poster) => poster.right <= viewEnd + slackPixels);
  const index = lastWhole > firstShown ? lastWhole : firstShown + 1;
  return posters[index];
}

/**
 * Scrolling back: the first poster that, at the start, keeps the first wholly in view now in view
 * at the end; the one before that, where only it fits.
 */
function posterBroughtBack(
  posters: readonly DOMRect[],
  viewStart: number,
  viewEnd: number,
): DOMRect | undefined {
  const firstWhole = posters.findIndex((poster) => poster.left >= viewStart - slackPixels);
  const kept = posters[firstWhole];
  if (kept === undefined) {
    return undefined;
  }
  const width = viewEnd - viewStart;
  const index = posters.findIndex((poster) => poster.left >= kept.right - width - slackPixels);
  return posters[index < firstWhole ? index : Math.max(0, firstWhole - 1)];
}
