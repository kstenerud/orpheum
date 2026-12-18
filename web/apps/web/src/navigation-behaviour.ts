// SPDX-License-Identifier: MPL-2.0

/**
 * What the navigation's rail, tabs and panel do with the page (D722 §1): where focus goes, what a
 * press closes and how much room the rail has. navigation-rail.tsx, navigation-tabs.tsx and
 * navigation-panel.tsx draw; they call these.
 */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { firstFocusTargetIn, isFocusTarget } from "./focus-engine.ts";
import {
  arrivalIn,
  focusAndShow,
  focusRegion,
  focusWithNoRing,
  startIn,
} from "./focus-navigation.ts";
import { useCommandAnswered } from "./input-told.ts";
import { useLatest } from "./latest.ts";
import { favoritesRoom } from "./navigation-places.ts";
import { usePressHeard } from "./press-heard.ts";
import { routeHref } from "./router.ts";
import { useRoute, useServices } from "./services.ts";

/** What a press in the panel chooses: a link or a button, each of which closes it. */
const choiceSelector = 'a, button, [role="button"]';

/**
 * Closes the panel at a press on its backdrop and at a press on a link or a button in it: heard at the document, after what the press does, so a link's route is
 * followed first (popover-closing.ts's useChoiceCloses, for the same reason).
 */
export function usePressCloses(
  parts: {
    readonly panel: RefObject<HTMLElement | null>;
    readonly backdrop: RefObject<HTMLElement | null>;
  },
  close: (press: MouseEvent) => void,
): void {
  const { panel, backdrop } = parts;
  usePressHeard((target, press) => {
    const isChoice =
      panel.current?.contains(target) === true && target.closest(choiceSelector) !== null;
    if (isChoice || target === backdrop.current) {
      close(press);
    }
  });
}

/**
 * Closes what is open over the content at a press on a link of a phone's bar of tabs (D722 §1): the
 * bar stays in reach beside the open drawer, and a tab pressed there goes to its place and closes
 * it. Heard at the document, after the link's route is followed (usePressCloses).
 */
export function useLinkPressCloses(bar: RefObject<HTMLElement | null>, close: () => void): void {
  usePressHeard((target) => {
    if (bar.current?.contains(target) === true && target.closest("a") !== null) {
      close();
    }
  });
}

/**
 * Where focus goes as a panel closes back to the page it opened over, a television's and a rail's
 * alike: to what had it there, where that can still take it (which came from the page's top controls
 * goes back to them); else to the page's arrival, the topmost poster of Home and of a library (the
 * owner, 2026-12-16: "It should default to the topmost poster"); else to where the page's first
 * arrow would start, where that is on the page.
 */
function focusThePage(nav: Element | null, cameFrom: Element | null): void {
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
 * back to the page returns it (focusThePage). The one memory of it, every form's
 * (navigation-duplications.test.ts).
 */
export function useLastFocusOnPage(
  inside: RefObject<HTMLElement | null>,
): RefObject<Element | null> {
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
 * Puts focus back on what had it on the page, where that can still take it, with no ring and the
 * page not scrolled: where a panel closes at a pointer's press, which moves nothing on the page (a
 * mouse's or a finger's close onto a page scrolled down would else jump it to its topmost poster).
 */
function focusBackUnshown(nav: Element | null, cameFrom: Element | null): void {
  if (
    cameFrom instanceof HTMLElement &&
    nav?.contains(cameFrom) !== true &&
    isFocusTarget(cameFrom)
  ) {
    focusWithNoRing(cameFrom, { preventScroll: true });
  }
}

/** How a panel's focus is returned as it closes on the page it opened over. */
export interface PanelClosing {
  /** What had focus on the page before the panel took it. */
  readonly cameFrom: () => Element | null;
  /** Whether a key closed it, not a pointer's press: asked once, as it closes. */
  readonly isByKey: () => boolean;
}

/** The panel's row for the place the person is at, where it has one (navigation-place-items.tsx). */
function currentRowIn(panel: HTMLElement): HTMLElement | undefined {
  return panel.querySelector<HTMLElement>(".navigation__row--current") ?? undefined;
}

/** The panel's row for the place the person is at, else its first control. */
function panelArrivalIn(panel: HTMLElement): HTMLElement | undefined {
  return currentRowIn(panel) ?? firstFocusTargetIn(panel);
}

/**
 * Focus follows what is open, on every form alike (the owner, 2026-12-16: the panel behaves as a
 * television's does everywhere): into the panel as it opens over the page, on the row for the place
 * the person is at; back to the page as everything closes on the page it opened over, to what
 * had focus there, shown as a key's where a key closed it (focusThePage) and left unshown and
 * unscrolled where a press did (focusBackUnshown). Closed at a choice that went elsewhere, focus is
 * the new page's own arrival's; and the list of libraries takes and returns its own
 * (libraries-list-input.ts).
 */
export function usePanelFocus(
  panel: RefObject<HTMLElement | null>,
  closing: PanelClosing,
  partOpen: NavigationPartOpen,
): void {
  const closingRef = useLatest(closing);
  const href = routeHref(useRoute());
  const wasOpenRef = useRef<NavigationPartOpen>(undefined);
  const openedAtRef = useRef("");
  // In the commit that shows or hides the panel, not an effect a task later: between the two the
  // hidden panel's row kept focus, and a key then reached it, not the page (a held arrow's repeat on
  // a slow set; a test reading focus as the panel hid, 2026-12-18).
  useLayoutEffect(() => {
    const was = wasOpenRef.current;
    wasOpenRef.current = partOpen;
    if (was === undefined) {
      openedAtRef.current = href;
    }
    if (was === "panel" && partOpen === undefined) {
      focusBackFrom(panel.current, closingRef.current, href === openedAtRef.current);
    } else if (was === undefined && partOpen === "panel") {
      const arrival = panel.current === null ? undefined : panelArrivalIn(panel.current);
      if (arrival !== undefined) {
        focusAndShow(arrival, true);
      }
    }
  }, [partOpen, href, panel, closingRef]);
}

/**
 * Returns focus as panel closes with nothing left open: to the page where it is the page the panel
 * opened over (isSamePage), shown as a key's where a key closed it and unshown where a press did.
 */
function focusBackFrom(
  panel: HTMLElement | null,
  closing: PanelClosing,
  isSamePage: boolean,
): void {
  // Asked whatever the page: the asking is what forgets the key for the next close.
  const isByKey = closing.isByKey();
  if (!isSamePage) {
    return;
  }
  const nav = panel?.closest("nav") ?? null;
  if (isByKey) {
    focusThePage(nav, closing.cameFrom());
  } else {
    focusBackUnshown(nav, closing.cameFrom());
  }
}

/** The area the libraries' places stand in, measured for how many favorites fit. */
interface PlacesMeasured {
  readonly area: HTMLElement;
  /** One place of the area, each as tall as the others. */
  readonly place: HTMLElement | null;
  /** The height the area has for its places. */
  readonly height: number;
}

/**
 * How many favorites fit (favoritesRoom) in what placesIn finds of the element watched: the height
 * its area has, less Home's place and Libraries' own, which are always there, in places and the gaps
 * between them, measured as it is first watched and again whenever its height changes. Where it
 * cannot be measured, the most a rail shows. The one measuring: a rail and a phone's panel each say
 * only where their places stand (navigation-duplications.test.ts).
 */
function useRoomFor(
  watchedRef: RefObject<HTMLElement | null>,
  placesIn: (watched: HTMLElement) => PlacesMeasured | undefined,
): number {
  const [room, setRoom] = useState(Number.POSITIVE_INFINITY);
  useEffect(() => {
    const watched = watchedRef.current;
    if (watched === null || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const measure = (): void => {
      const places = placesIn(watched);
      const placeHeight = places?.place?.offsetHeight ?? 0;
      if (places === undefined || placeHeight === 0 || watched.clientHeight === 0) {
        return;
      }
      const gap = Number.parseFloat(getComputedStyle(places.area).rowGap);
      const between = Number.isNaN(gap) ? 0 : gap;
      const fixed = 2 * placeHeight + between;
      setRoom(favoritesRoom(places.height - fixed, placeHeight + between));
    };
    // The observer measures once as it starts to watch, and again at each change of height.
    const observer = new ResizeObserver(measure);
    observer.observe(watched);
    return () => {
      observer.disconnect();
    };
  }, [watchedRef, placesIn]);
  return room;
}

/** A rail's places: the area is what is watched, all its height the places'. */
function railPlacesIn(area: HTMLElement): PlacesMeasured {
  return {
    area,
    place: area.querySelector<HTMLElement>(".navigation__item"),
    height: area.clientHeight,
  };
}

/** A phone's panel's places: the panel's height less all that is not its places' area. */
function panelPlacesIn(panel: HTMLElement): PlacesMeasured | undefined {
  const area = panel.querySelector<HTMLElement>(".navigation__panel-area");
  return area === null
    ? undefined
    : {
        area,
        place: area.querySelector<HTMLElement>(".navigation__row"),
        height: panel.clientHeight - (panel.scrollHeight - area.offsetHeight),
      };
}

/** How many favorites the rail has room for, by the height of the area its libraries stand in. */
export function useFavoritesRoom(areaRef: RefObject<HTMLElement | null>): number {
  return useRoomFor(areaRef, railPlacesIn);
}

/**
 * How many favorites a phone's panel has room for, by the rail's rule, a phone having no rail to
 * measure: so the panel lists what a rail of its height would, not the tabs' two (the owner,
 * 2026-12-16).
 */
export function usePanelFavoritesRoom(panelRef: RefObject<HTMLElement | null>): number {
  return useRoomFor(panelRef, panelPlacesIn);
}

/**
 * Scrolls the panel's row for the place the person is at into view as the panel opens, no further
 * than it must: in a short window (a phone on its side) the panel scrolls under its head, and that
 * row may stand below what shows (D722 §1).
 */
function useCurrentRowShown(panel: RefObject<HTMLElement | null>, isOpen: boolean): void {
  useEffect(() => {
    if (isOpen) {
      const current = panel.current === null ? undefined : currentRowIn(panel.current);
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
  readonly backdrop: RefObject<HTMLElement | null>;
}

/**
 * Everything the rail's open panel answers, a phone's too (navigation-panel.tsx): focus goes into it
 * as it opens, on the row of the place the person is at, which is shown; it closes at Back and at
 * Right, at a press on its backdrop or on a place in it, focus then on the page, on what last had
 * it there (usePanelFocus).
 */
export function useRailPanel(
  parts: RailPanelParts,
  told: { readonly partOpen: NavigationPartOpen; readonly onClose: () => void },
): void {
  const { panel } = parts;
  const isOpen = told.partOpen === "panel";
  const lastOnPageRef = useLastFocusOnPage(panel);
  // A press closes it unless a key is known to have: the tab that opened it and the browser's own
  // Back close it too, and neither is a key on the page.
  const isClosedByKeyRef = useRef(false);
  useEffect(() => {
    // A key's press of its Libraries row closed it for the list, not onto the page: forgotten here.
    if (isOpen) {
      isClosedByKeyRef.current = false;
    }
  }, [isOpen]);
  usePanelFocus(
    panel,
    {
      cameFrom: () => lastOnPageRef.current,
      isByKey: () => {
        const isByKey = isClosedByKeyRef.current;
        isClosedByKeyRef.current = false;
        return isByKey;
      },
    },
    told.partOpen,
  );
  useCurrentRowShown(panel, isOpen);
  useCommandAnswered(
    panel,
    (command) => isOpen && (command === "back" || command === "right"),
    () => {
      isClosedByKeyRef.current = true;
      told.onClose();
    },
  );
  usePressCloses({ panel, backdrop: parts.backdrop }, (press) => {
    // A key's press of a row is a click that no pointer made, which says so by its count of none;
    // the backdrop takes no focus, so no key presses it.
    isClosedByKeyRef.current = press.detail === 0 && press.target !== parts.backdrop.current;
    told.onClose();
  });
}

/**
 * Answers the browser's own Back, a phone's and Silk's among them, which is a step of the history
 * and no key (idiosyncrasies.md): while answer is given an entry is held for it (navigation.ts's
 * holdBack), laid again after each Back it took, and again where the answer changes (at). The one
 * holding of the navigation's, every form's (navigation-duplications.test.ts).
 */
export function useBrowserBackAnswered(answer: (() => void) | undefined, at = ""): void {
  const { navigation } = useServices();
  const answerRef = useLatest(answer);
  const [holds, setHolds] = useState(0);
  const isAnswered = answer !== undefined;
  useEffect(() => {
    if (!isAnswered) {
      return undefined;
    }
    return navigation.holdBack(() => {
      answerRef.current?.();
      setHolds((count) => count + 1);
    });
  }, [navigation, isAnswered, at, holds, answerRef]);
}

/** What a rail's and a phone's navigation does with what is open over the content. */
export interface OpenParts {
  /** Whether the list of libraries was opened at the panel's Libraries row, and returns to it. */
  readonly isListFromPanel: boolean;
  /** Opens the list of libraries from the panel's Libraries row. */
  readonly openListFromPanel: () => void;
  readonly closePanel: () => void;
  /** Closes the list of libraries: back to the panel it was opened from, else to the page. */
  readonly closeList: () => void;
}

/**
 * What is open over the content of a rail's and a phone's navigation, closed as a television's is
 * (the owner, 2026-12-16; navigation-television-input.ts): the list of libraries opened from the
 * panel closes back to the panel; a link pressed anywhere in the navigation closes everything; and
 * the browser's own Back, a phone's among them, closes what is open before it leaves the page, an
 * entry held for it (navigation.ts's holdBack) and laid again after each Back it took.
 */
export function useOpenParts(
  nav: RefObject<HTMLElement | null>,
  told: {
    readonly partOpen: NavigationPartOpen;
    readonly onPartOpenChange: Dispatch<SetStateAction<NavigationPartOpen>>;
  },
): OpenParts {
  const { partOpen, onPartOpenChange } = told;
  const [isListFromPanel, setIsListFromPanel] = useState(false);
  // With everything closed the list was opened from nowhere: the next from the rail returns there.
  if (partOpen === undefined && isListFromPanel) {
    setIsListFromPanel(false);
  }
  const closePanel = (): void => {
    onPartOpenChange((now) => (now === "panel" ? undefined : now));
  };
  const closeList = (): void => {
    onPartOpenChange((now) => {
      if (now !== "libraries") {
        return now;
      }
      return isListFromPanel ? "panel" : undefined;
    });
  };
  useLinkPressCloses(nav, () => {
    onPartOpenChange(undefined);
  });
  const closeOpen = partOpen === "libraries" ? closeList : closePanel;
  useBrowserBackAnswered(partOpen === undefined ? undefined : closeOpen);
  return {
    isListFromPanel,
    openListFromPanel: () => {
      setIsListFromPanel(true);
      onPartOpenChange("libraries");
    },
    closePanel,
    closeList,
  };
}
