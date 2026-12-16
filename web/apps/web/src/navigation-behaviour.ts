// SPDX-License-Identifier: MPL-2.0

/**
 * What the navigation's rail, tabs and panel do with the page (D722 §1): where focus goes, what a
 * press closes and how much room the rail has. navigation-rail.tsx, navigation-tabs.tsx and
 * navigation-panel.tsx draw; they call these.
 */

import { useEffect, useRef, useState, type RefObject } from "react";

import { isFocusTarget } from "./focus-engine.ts";
import {
  arrivalIn,
  focusAndShow,
  focusRegion,
  focusWithTheBrowsersRing,
  startIn,
} from "./focus-navigation.ts";
import { useCommands } from "./input-told.ts";
import { useLatest } from "./latest.ts";
import { favoritesRoom } from "./navigation-places.ts";

/** What a press in the panel chooses: a link or a button, each of which closes it. */
const choiceSelector = 'a, button, [role="button"]';

/** Puts focus on the control a ref holds, with the browser's ring, where there is one to focus. */
function focusRef(ref: RefObject<HTMLElement | null>): void {
  if (ref.current !== null) {
    focusWithTheBrowsersRing(ref.current, { preventScroll: true });
  }
}

/**
 * Closes the panel at a press on its backdrop and at a press on a link or a button in it: heard at the document, after what the press does, so a link's route is
 * followed first (popover-closing.ts's useChoiceCloses, for the same reason).
 */
export function usePressCloses(
  parts: {
    readonly panel: RefObject<HTMLElement | null>;
    readonly backdrop: RefObject<HTMLElement | null>;
  },
  close: () => void,
): void {
  const closeRef = useLatest(close);
  const { panel, backdrop } = parts;
  useEffect(() => {
    const pressed = (event: MouseEvent): void => {
      const { target } = event;
      if (!(target instanceof Element)) {
        return;
      }
      const isChoice =
        panel.current?.contains(target) === true && target.closest(choiceSelector) !== null;
      if (isChoice || target === backdrop.current) {
        closeRef.current();
      }
    };
    document.addEventListener("click", pressed);
    return () => {
      document.removeEventListener("click", pressed);
    };
  }, [panel, backdrop, closeRef]);
}

/**
 * Closes what is open over the content at a press on a link of a phone's bar of tabs (D722 §1): the
 * bar stays in reach beside the open drawer, and a tab pressed there goes to its place and closes
 * it. Heard at the document, after the link's route is followed (usePressCloses).
 */
export function useLinkPressCloses(bar: RefObject<HTMLElement | null>, close: () => void): void {
  const closeRef = useLatest(close);
  useEffect(() => {
    const pressed = (event: MouseEvent): void => {
      const { target } = event;
      if (
        target instanceof Element &&
        bar.current?.contains(target) === true &&
        target.closest("a") !== null
      ) {
        closeRef.current();
      }
    };
    document.addEventListener("click", pressed);
    return () => {
      document.removeEventListener("click", pressed);
    };
  }, [bar, closeRef]);
}

/**
 * Where focus goes as a panel closes back to the page it opened over, a television's and a rail's
 * alike: to what had it there, where that can still take it (which came from the page's top controls
 * goes back to them); else to the page's arrival, the topmost poster of Home and of a library (the
 * owner, 2026-12-16: "It should default to the topmost poster"); else to where the page's first
 * arrow would start, where that is on the page.
 */
export function focusThePage(nav: Element | null, cameFrom: Element | null): void {
  const isBack =
    cameFrom instanceof HTMLElement && nav?.contains(cameFrom) !== true && isFocusTarget(cameFrom);
  const region = focusRegion();
  const place = isBack
    ? cameFrom
    : (arrivalIn(region.querySelector("main") ?? region) ?? startIn(region));
  // Never to the navigation itself: a page that is still read has nothing to focus, and focus on a
  // television's rail opened the panel again, which stayed open as the page's own arrival took
  // focus (the owner, 2026-12-16: "somehow the rail stayed expanded"). The arrival is the page's.
  if (place !== undefined && nav?.contains(place) !== true) {
    focusAndShow(place, true);
  }
}

/**
 * What on the page last had focus, outside the navigation around inside: where a panel that closes
 * back to the page returns it (focusThePage).
 */
function useLastFocusOnPage(inside: RefObject<HTMLElement | null>): RefObject<Element | null> {
  const lastRef = useRef<Element | null>(null);
  useEffect(() => {
    const focused = (event: FocusEvent): void => {
      const { target } = event;
      const nav = inside.current?.closest("nav");
      if (target instanceof Element && nav?.contains(target) !== true) {
        lastRef.current = target;
      }
    };
    document.addEventListener("focusin", focused);
    return () => {
      document.removeEventListener("focusin", focused);
    };
  }, [inside]);
  return lastRef;
}

/**
 * Focus goes into the panel as it opens and back to its opener as it closes (the handoff's rail),
 * and nowhere at the first draw, where it is closed and nothing was opened. Where elsewhere is
 * given it is asked as the panel closes, the page no longer inert, and where it answers that it has
 * put focus itself the opener is left.
 */
function useFocusFollowsOpening(
  isOpen: boolean,
  places: {
    readonly inside: RefObject<HTMLElement | null>;
    readonly opener: RefObject<HTMLElement | null>;
    readonly elsewhere?: () => boolean;
  },
): void {
  const wasOpenRef = useRef(false);
  const { inside, opener } = places;
  const elsewhereRef = useLatest(places.elsewhere);
  useEffect(() => {
    if (isOpen === wasOpenRef.current) {
      return;
    }
    wasOpenRef.current = isOpen;
    if (isOpen) {
      focusRef(inside);
    } else if (elsewhereRef.current?.() !== true) {
      focusRef(opener);
    }
  }, [isOpen, inside, opener, elsewhereRef]);
}

/**
 * How many favorites the rail has room for (favoritesRoom): the height of the area its libraries
 * stand in, less Home's item and Libraries' own, which are always there, in items and the gaps
 * between them, measured again whenever the area's height changes. Where the area cannot be measured, the most a rail shows.
 */
export function useFavoritesRoom(areaRef: RefObject<HTMLElement | null>): number {
  const [room, setRoom] = useState(Number.POSITIVE_INFINITY);
  useEffect(() => {
    const area = areaRef.current;
    if (area === null || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const measure = (): void => {
      const item = area.querySelector<HTMLElement>(".navigation__item");
      const itemHeight = item?.offsetHeight ?? 0;
      if (itemHeight === 0 || area.clientHeight === 0) {
        return;
      }
      const gap = Number.parseFloat(getComputedStyle(area).rowGap);
      const between = Number.isNaN(gap) ? 0 : gap;
      const fixed = 2 * itemHeight + between;
      setRoom(favoritesRoom(area.clientHeight - fixed, itemHeight + between));
    };
    // The observer measures once as it starts to watch, and again at each change of height.
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => {
      observer.disconnect();
    };
  }, [areaRef]);
  return room;
}

/**
 * How many favorites a phone's panel has room for, by the rail's rule (favoritesRoom), a phone having
 * no rail to measure: the panel's height less all that is not its places' area, and less Home's row
 * and Libraries' own, in rows and the gaps between them, measured as the panel opens and whenever
 * its height changes. So the panel lists what a rail of its height would, not the tabs' two (the
 * owner, 2026-12-16).
 */
export function usePanelFavoritesRoom(panelRef: RefObject<HTMLElement | null>): number {
  const [room, setRoom] = useState(Number.POSITIVE_INFINITY);
  useEffect(() => {
    const panel = panelRef.current;
    if (panel === null || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const measure = (): void => {
      const area = panel.querySelector<HTMLElement>(".navigation__panel-area");
      const rowHeight = area?.querySelector<HTMLElement>(".navigation__row")?.offsetHeight ?? 0;
      if (area === null || rowHeight === 0 || panel.clientHeight === 0) {
        return;
      }
      const gap = Number.parseFloat(getComputedStyle(area).rowGap);
      const between = Number.isNaN(gap) ? 0 : gap;
      const besideArea = panel.scrollHeight - area.offsetHeight;
      const fixed = 2 * rowHeight + between;
      setRoom(favoritesRoom(panel.clientHeight - besideArea - fixed, rowHeight + between));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    return () => {
      observer.disconnect();
    };
  }, [panelRef]);
  return room;
}

/**
 * Scrolls the panel's row for the place the person is at into view as the panel opens, no further
 * than it must: in a short window (a phone on its side) the panel scrolls under its head, and that
 * row may stand below what shows (D722 §1).
 */
function useCurrentRowShown(panel: RefObject<HTMLElement | null>, isOpen: boolean): void {
  useEffect(() => {
    if (isOpen) {
      const current = panel.current?.querySelector(".navigation__row--current");
      current?.scrollIntoView({ block: "nearest" });
    }
  }, [panel, isOpen]);
}

/**
 * Which of the navigation's parts is open over the content: the panel, a phone's drawer, or the
 * list of the person's libraries, beside the rail or a sheet over a phone's tabs (D722 §1, §5). One
 * at a time, and the content is inert under either.
 */
export type NavigationPartOpen = "panel" | "libraries" | undefined;

/**
 * A ref for the closed rail: brings the item that took focus whole into view, no further than it
 * must. Firefox leaves a focused item that shows in part where it is, so a short window's last item
 * kept its foot under the window's edge (idiosyncrasies.md, "Firefox leaves a focused element that
 * shows in part unscrolled"). Returns the ref's undoing.
 */
export function keepingFocusedItemWhole(rail: HTMLElement | null): (() => void) | undefined {
  if (rail === null) {
    return undefined;
  }
  const show = (event: FocusEvent): void => {
    if (event.target instanceof Element) {
      event.target.scrollIntoView({ block: "nearest" });
    }
  };
  rail.addEventListener("focusin", show);
  return () => {
    rail.removeEventListener("focusin", show);
  };
}

/** The parts of the rail's open panel its behaviour reads. */
interface RailPanelParts {
  readonly panel: RefObject<HTMLElement | null>;
  /** Its first control, where focus goes as it opens. */
  readonly first: RefObject<HTMLElement | null>;
  readonly backdrop: RefObject<HTMLElement | null>;
  /** The rail's Menu button, where focus returns as it closes. */
  readonly opener: RefObject<HTMLElement | null>;
}

/**
 * Everything the rail's open panel answers (navigation-panel.tsx): focus goes into it as it opens;
 * it closes at Back, focus then on what opened it, and at Right, focus then on the page
 * (focusThePage); at a press on its backdrop or on a place in it; and the row of the place the
 * person is at is shown as it opens.
 */
export function useRailPanel(
  parts: RailPanelParts,
  told: { readonly isOpen: boolean; readonly onClose: () => void },
): void {
  const { panel } = parts;
  const lastOnPageRef = useLastFocusOnPage(panel);
  const isLeftForPageRef = useRef(false);
  useFocusFollowsOpening(told.isOpen, {
    inside: parts.first,
    opener: parts.opener,
    elsewhere: () => {
      const isLeftForPage = isLeftForPageRef.current;
      isLeftForPageRef.current = false;
      if (isLeftForPage) {
        focusThePage(panel.current?.closest("nav") ?? null, lastOnPageRef.current);
      }
      return isLeftForPage;
    },
  });
  useCurrentRowShown(panel, told.isOpen);
  useCommands(panel, (detail, event) => {
    if (!told.isOpen || event.defaultPrevented) {
      return;
    }
    if (detail.command === "back" || detail.command === "right") {
      event.preventDefault();
      isLeftForPageRef.current = detail.command === "right";
      told.onClose();
    }
  });
  usePressCloses({ panel, backdrop: parts.backdrop }, told.onClose);
}
