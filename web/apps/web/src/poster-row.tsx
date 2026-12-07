// SPDX-License-Identifier: MPL-2.0

import "./poster-row.css";

import { useEffect, useRef, useState, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { arrivalMark } from "./focus-navigation.ts";
import { IconButton } from "./icon-button.tsx";
import { useIsMousePointer } from "./input-mode.ts";
import { RowArrowIcon } from "./icons.tsx";
import { useRovingTabStop } from "./roving-tab-stop.ts";

/** Which way an arrow scrolls a row: back to its start, or on to its end. */
type RowDirection = "back" | "on";

/** Whether a row has more out of view before what it shows, and after it. */
interface RowEnds {
  readonly hasMoreBack: boolean;
  readonly hasMoreOn: boolean;
}

/** A pixel's slack, for a scroll position a browser keeps as a fraction. */
const slackPixels = 1;

/**
 * A row of posters that scrolls sideways (Home's rows, a series' seasons), the one way to draw one:
 * the list a remote moves along by Left and Right (data-focus-container), scrolling it, and Tab
 * enters and leaves in one step (useRovingTabStop); and, for a mouse with no sideways wheel, an
 * arrow at each end where there is more that way (the owner, 2026-11-04). The arrows show only on a device whose pointer hovers and is fine, while the
 * pointer is over the row or focus is in it (poster-row.css); they are out of Tab's order and a
 * remote's (IconButton's isPointerOnly), so a phone and a television are as they were. On every
 * device, each end with more beyond it fades out, the focused poster always clear of the fade
 * (poster-row.css; D189). listRef, given, is the list's, for a row that scrolls itself to a poster (SeasonRow).
 * Only the cards near the row's window are laid out and painted (useFarCardsSkipped).
 */
export function PosterRow(props: {
  readonly className?: string | undefined;
  /** The list's name, where no heading names it. */
  readonly label?: string | undefined;
  readonly listRef?: RefObject<HTMLUListElement | null> | undefined;
  /** Whether its first poster is where focus goes as its page opens (focus-navigation.ts). */
  readonly isArrival?: boolean | undefined;
  /** The posters, each an `li`. */
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const ownRef = useRef<HTMLUListElement>(null);
  const listRef = props.listRef ?? ownRef;
  const ends = useRowEnds(listRef);
  useFarCardsSkipped(listRef);
  const arrows = useIsMousePointer() ? ends : noEnds;
  useRovingTabStop(listRef);
  const scroll = (direction: RowDirection): void => {
    const list = listRef.current;
    if (list !== null) {
      scrollRowAPage(list, direction);
    }
  };
  return (
    <div className="poster-row__frame">
      <ul
        ref={listRef}
        className={rowClassOf(ends, props.className)}
        aria-label={props.label}
        data-focus-container=""
        {...(props.isArrival === true ? arrivalMark : {})}
      >
        {props.children}
      </ul>
      {arrows.hasMoreBack ? (
        <span className="poster-row__arrow poster-row__arrow--back">
          <IconButton
            label={t("posterRow.scrollBack")}
            icon={<RowArrowIcon direction="back" />}
            isPointerOnly
            onClick={() => {
              scroll("back");
            }}
          />
        </span>
      ) : null}
      {arrows.hasMoreOn ? (
        <span className="poster-row__arrow poster-row__arrow--on">
          <IconButton
            label={t("posterRow.scrollOn")}
            icon={<RowArrowIcon direction="on" />}
            isPointerOnly
            onClick={() => {
              scroll("on");
            }}
          />
        </span>
      ) : null}
    </div>
  );
}

/**
 * The list's classes: an edge fade at each end it has more beyond (poster-row.css; the owner,
 * 2026-11-11: "Let's try it and see"), and the row's own.
 */
function rowClassOf(ends: RowEnds, own: string | undefined): string {
  return [
    "poster-row",
    ends.hasMoreBack ? "poster-row--more-back" : undefined,
    ends.hasMoreOn ? "poster-row--more-on" : undefined,
    own,
  ]
    .filter((name) => name !== undefined)
    .join(" ");
}

/**
 * No more either way: a row that fits, and the arrows on a device they show on none of, which is
 * any but a mouse's (input-mode.ts's useIsMousePointer, poster-row.css's own media query).
 */
const noEnds: RowEnds = { hasMoreBack: false, hasMoreOn: false };

/** How much of an end poster shows for the row to count it in view: all of it, but a pixel's rounding. */
const wholeShown = 0.98;

/**
 * Whether the list has more out of view either way: whether its first poster and its last are
 * wholly in view, watched by an IntersectionObserver, which says only when one comes into view or
 * leaves it, so a scroll on a television measures nothing frame by frame (web architecture audit,
 * 2026-11-10). The arrows (a mouse's) and the edge fades (every device's) both read it.
 */
function useRowEnds(listRef: RefObject<HTMLUListElement | null>): RowEnds {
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

/** Marks a card far from its row's window, which poster-row.css lets the browser skip. */
const farAttribute = "data-row-far";

/**
 * How far either side of the row's window a card counts as near, laid out and painted though out of
 * view: the row's own width, so a card an arrow, a press of the row's arrow or a swipe brings in is
 * drawn frames before it shows, and none shows blank.
 */
const nearMargin = "0px 100%";

/**
 * Lets the browser skip laying out and painting the cards far from the row's window (D637): a card
 * lying more than the row's width beyond either side of the window is marked far (poster-row.css: content-visibility:
 * auto), so a kept page shown again lays out only the cards near the screen in its near rows. Which
 * are far is watched by an IntersectionObserver on the row, which says only when one crosses the
 * margin, never frame by frame. A card is marked only once it has been laid out, so skipped it keeps
 * its own size (contain-intrinsic-size: auto) and the row its scroll width and its height; a card a
 * skipped row has never laid out is not marked, and is laid out once as the row nears the view. The
 * browser draws a far card itself as it comes on screen, is focused or is found.
 */
function useFarCardsSkipped(listRef: RefObject<HTMLUListElement | null>): void {
  useEffect(() => {
    const list = listRef.current;
    if (list === null || !canWatchCards()) {
      return undefined;
    }
    const laidOut = new WeakSet<Element>();
    const distance = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          const isFar = !record.isIntersecting && laidOut.has(record.target);
          record.target.toggleAttribute(farAttribute, isFar);
        }
      },
      { root: list, rootMargin: nearMargin },
    );
    // A card has been laid out once it has a size: one inside a skipped row has none. Where it was
    // before is asked afresh then, as what was said of it unlaid has no place in it to go by.
    const size = new ResizeObserver((records) => {
      for (const record of records) {
        if (record.contentRect.width > 0 && !laidOut.has(record.target)) {
          laidOut.add(record.target);
          distance.unobserve(record.target);
          distance.observe(record.target);
        }
      }
    });
    const watchCards = (): void => {
      for (const card of list.children) {
        distance.observe(card);
        size.observe(card);
      }
    };
    watchCards();
    const changes = new MutationObserver((records) => {
      for (const gone of records.flatMap((record) => [...record.removedNodes])) {
        if (gone instanceof Element) {
          distance.unobserve(gone);
          size.unobserve(gone);
        }
      }
      watchCards();
    });
    changes.observe(list, { childList: true });
    return () => {
      distance.disconnect();
      size.disconnect();
      changes.disconnect();
    };
  }, [listRef]);
}

/** Whether the browser has the observers useFarCardsSkipped watches the cards by; a test's DOM may not. */
function canWatchCards(): boolean {
  return (
    typeof IntersectionObserver !== "undefined" &&
    typeof ResizeObserver !== "undefined" &&
    typeof MutationObserver !== "undefined"
  );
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
function scrollRowAPage(list: HTMLElement, direction: RowDirection): void {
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
