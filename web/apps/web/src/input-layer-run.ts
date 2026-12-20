// SPDX-License-Identifier: MPL-2.0

/**
 * The input layer's run (input-layer.tsx, input-commands.ts): keys and controllers started once, with
 * Back going back in the app's history as the page's own Back does; focus noted on each history entry
 * and found again on a page Back returns to, or put on a new page's arrival; and each page's heading
 * announced as it opens.
 */

import { useEffect, useMemo, useRef } from "react";

import {
  asFocusNote,
  elementOfNote,
  noteOf,
  restoreOrElseWhenDrawn,
  restoreWaitsMs,
} from "./focus-memory.ts";
import {
  arrivalIn,
  arrivalOnceDrawn,
  arriveWhenDrawn,
  pageArrivalIn,
  pageOwnArrivalIn,
  focusAfterNoPress,
  focusAndShow,
  openingArrivalIn,
} from "./focus-navigation.ts";
import { startInput, type Input } from "./input-commands.ts";
import type { InputTold } from "./input-told.ts";
import {
  isRowOfPageShown,
  menuRowIn,
  menuRowOf,
  pageBesideMenuAround,
  pageBesideMenuIn,
} from "./listed-pages-focus.ts";
import type { Navigation } from "./navigation.ts";
import { routeHref, type Route } from "./router.ts";
import { scrollIntoViewGently } from "./scroll-into-view.ts";

/**
 * How many frames a focus found again is kept in view while the rows around it settle: a few
 * scrolls' worth of rows taking their own height, at most half a second. A justified constant.
 */
const settlingFrames = 30;

/**
 * Scrolls element into view again at each frame it has moved since the last, while it keeps focus,
 * for settlingFrames frames: a list's rows off the screen are laid out at an estimate
 * until they near it (`content-visibility: auto`, browse.css), so a far tile scrolled to on a list Back
 * returned to moved as the rows around it took their own height, and again after each scroll, in
 * Firefox some 90 pixels below the screen's edge (the browser test, 2026-10-29); Chromium's scroll
 * anchoring hides most of it.
 */
function showAgainOnceLaidOut(element: HTMLElement): void {
  let last = element.getBoundingClientRect().top;
  let frames = 0;
  const check = (): void => {
    frames += 1;
    if (document.activeElement !== element || frames > settlingFrames) {
      return;
    }
    const top = element.getBoundingClientRect().top;
    if (top !== last) {
      scrollIntoViewGently(element);
      last = element.getBoundingClientRect().top;
    }
    requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}

/**
 * Focuses a page's arrival: shown as a key's focus is where a controller last pressed, and scrolled
 * gently into view where any key or controller did; where neither has, it does not move and shows
 * no ring but on a television (focusAfterNoPress), the first key moving on from it with the ring.
 */
function focusArrival(element: HTMLElement, input: Input): void {
  const source = input.lastSource();
  if (source === undefined) {
    focusAfterNoPress(element, { preventScroll: true });
  } else {
    focusAndShow(element, source === "pad");
  }
}

/** The page's heading, where it has one. */
function headingNow(): HTMLElement | null {
  return document.querySelector<HTMLElement>("main h1");
}

/**
 * Tells announce the heading of the page now opening once it is drawn: a heading other than the one
 * the page left had, or the same element named anew, as the page reads its answers; until
 * restoreWaitsMs pass. Returns the stopping. Focus is left on the page's arrival, not moved to the
 * heading (ui-audit-2026-11-04.md R4).
 */
function announceWhenDrawn(announce: (heading: string) => void): () => void {
  const left = headingNow();
  const leftName = left?.textContent ?? "";
  const look = (): boolean => {
    const heading = headingNow();
    const name = heading?.textContent.trim() ?? "";
    if (heading === null || name === "" || (heading === left && name === leftName)) {
      return false;
    }
    announce(name);
    return true;
  };
  const observer = new MutationObserver(() => {
    if (look()) {
      stop();
    }
  });
  const timer = setTimeout(() => {
    stop();
  }, restoreWaitsMs);
  function stop(): void {
    observer.disconnect();
    clearTimeout(timer);
  }
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  return stop;
}

/**
 * Starts focus on a page shown by anything but a link opening it new; returns the stopping. A page
 * Back returned to gets what had focus as it was left, once drawn; where the page, having drawn what
 * it will, no longer draws it and focus is on nothing, the page's own arrival, as a fresh visit has
 * it (arrivalOnceDrawn; the owner, 2026-11-30: Needs attention's line of files that failed is gone
 * once the list it leads to is looked at). A page Up opened in the place of
 * the one left (no page up was behind to go back to) is new to the person: it opens at its top with
 * focus on what they left where the page lists it, a list's tile of the film just shown, else on the
 * page's own arrival (the owner, 2026-11-28; before, on nothing).
 */
function startOnEntry(
  navigation: Navigation,
  input: Input,
  arrive: (arrivalOf: (root: ParentNode) => HTMLElement | undefined) => () => void,
): () => void {
  const note = asFocusNote(navigation.entryNote());
  if (note !== undefined) {
    return restoreOrElseWhenDrawn(note, document.body, {
      focus: (element) => {
        focusAndShow(element, input.lastSource() === "pad");
        showAgainOnceLaidOut(element);
      },
      instead: arrivalOnceDrawn,
    });
  }
  const left = navigation.leftGoingUp();
  if (left === undefined) {
    return () => undefined;
  }
  window.scrollTo({ top: 0, left: 0 });
  return arrive((root) => elementOfNote({ href: left, ordinal: 0 }, root) ?? arrivalIn(root));
}

/**
 * The arrival of a page put in the place of the one left (Navigation's replace), only while focus
 * is on nothing: the control pressed went with the page left, an episode's Next (the owner's
 * television, 2026-12-02: the next episode's Play was not shown focused until an arrow was
 * pressed). A control that stays, a list's filter whose choice replaces the address, keeps focus.
 */
function arrivalFromNothing(root: ParentNode): HTMLElement | undefined {
  const focused = document.activeElement;
  return focused === null || focused === document.body ? arrivalIn(root) : undefined;
}

/**
 * Whether the page in root, opened from outside it by a place of the navigation, is still owed
 * focus: focus is on that place yet, or on nothing, the panel that held the place having closed.
 * The page takes it on its arrival or, marking none, on its first control (pageArrivalIn): a
 * desktop's rail kept focus on the place chosen, with no arrow leading off it to a page that marks
 * no arrival (the owner, 2026-12-16). What opened a page from within the page left went with that
 * page, and focus then takes a marked arrival alone.
 */
function isOwedFromOutside(openedFrom: Element | null, root: ParentNode): boolean {
  const focused = document.activeElement;
  return (
    openedFrom !== null &&
    openedFrom.isConnected &&
    !root.contains(openedFrom) &&
    (focused === openedFrom || focused === null || focused === document.body)
  );
}

/**
 * The arrival of a page opened new with focus on openedFrom, and of one put in its place
 * (isReplacing: the rail's Server, whose address is replaced by its first page's,
 * listed-pages-start.ts, takes the arrival its address never gave; else arrivalFromNothing's).
 *
 * A frame's page owed focus answers by what opened it. A place of the navigation enters the frame,
 * and focus goes to its menu's row (pageArrivalIn, D732 §1) and stays there whatever the page
 * draws after: this is asked again at each thing drawn, focus then on the row and the page owed
 * nothing, and it answered the page's marked arrival, so a line Needs attention drew after its menu
 * took focus from the row (found 2026-12-16). Nothing having focus, the page opened by its address,
 * focus goes to the page's marked arrival (D732 §4), and to the row only until that is drawn:
 * which of the two it ended on had depended on whether both were drawn at once.
 */
export function arrivalOpenedFrom(
  openedFrom: Element | null,
  isReplacing: boolean,
): (root: ParentNode) => HTMLElement | undefined {
  const isEntered = openedFrom !== null && openedFrom !== document.body;
  return (root) => {
    const row = menuRowIn(root);
    if (isOwedFromOutside(openedFrom, root)) {
      const marked = isEntered || row === undefined ? undefined : arrivalIn(root);
      return marked ?? pageArrivalIn(root);
    }
    if (isEntered && row !== undefined && document.activeElement === row) {
      return row;
    }
    return isReplacing ? arrivalFromNothing(root) : arrivalIn(root);
  };
}

/**
 * The arrival of the page a row of a frame's menu opens (listed-pages-focus.ts): the page's own,
 * marked or its first control, so choosing a row always moves focus to its page (the owner,
 * 2026-12-16), whether it stands beside the menu or in its place: a phone's whole page opened from
 * its list, or Switch user or sign out, a row of You's list that no frame draws (D755 §1, D725 §2),
 * which marks no arrival and had left focus on nothing.
 */
function arrivalBesideTheMenu(root: ParentNode): HTMLElement | undefined {
  return pageOwnArrivalIn(pageBesideMenuIn(root) ?? root);
}

/**
 * Watches for a row of a frame's menu being chosen, by a press, a key or a controller, each a
 * click: tells onShownChosen where the row is of the page already shown, which opens nothing ("even
 * if already selected", the owner, 2026-12-16), and answers the arrival of a page opened new with
 * focus on openedFrom: the page's beside the menu where the last thing chosen was a row of one, or
 * where openedFrom stood in the page beside a menu, a link of This device's opening Sound timing
 * (D732 §2: it had taken a marked arrival alone, and Sound timing marks none); else
 * arrivalOpenedFrom's. Returns that answer and the stopping.
 */
function watchMenuChoices(onShownChosen: () => void): {
  readonly arrivalOpenedFrom: (
    openedFrom: Element | null,
  ) => (root: ParentNode) => HTMLElement | undefined;
  readonly stop: () => void;
} {
  let wasRow = false;
  const chose = (press: MouseEvent): void => {
    const row = press.target instanceof Element ? menuRowOf(press.target) : undefined;
    wasRow = row !== undefined;
    if (row !== undefined && isRowOfPageShown(row)) {
      onShownChosen();
    }
  };
  document.addEventListener("click", chose, true);
  return {
    arrivalOpenedFrom: (openedFrom) =>
      wasRow || (openedFrom !== null && pageBesideMenuAround(openedFrom) !== undefined)
        ? arrivalBesideTheMenu
        : arrivalOpenedFrom(openedFrom, false),
    stop: () => {
      document.removeEventListener("click", chose, true);
    },
  };
}

/** Notes on the history entry being left what has focus, for Back to return it. */
function noteFocusOnEntry(navigation: Navigation): void {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused !== document.body) {
    navigation.noteOnEntry(noteOf(focused, document.body));
  }
}

/**
 * Notes on the history entry what has focus as go leaves it, and gives focus back to the element so
 * noted when Back returns to the entry, once its page draws it (focus-memory.ts), shown as a key's
 * is where a controller pressed Back. A page go opens starts at its top: the window kept the scroll
 * of the page left, so a series chosen far down the Series list opened at its last episodes, past
 * what had focus (the owner's Fire TV, 2026-10-29); and focus is put on its arrival as it is drawn
 * (focus-navigation.ts arriveWhenDrawn), as on the page the app opens on, where nothing has pressed
 * yet, on the top bar's Home mark in its place (openingArrivalIn). Either way the new page's
 * heading is told to announce, for a screen reader to say where it now is (R4).
 */
function keepFocusOnEntries(
  navigation: Navigation,
  input: Input,
  announce: (heading: string) => void,
): () => void {
  let isOpeningNew = false;
  const stopNoting = navigation.beforeLeaving(() => {
    isOpeningNew = true;
    noteFocusOnEntry(navigation);
  });
  let shown = routeHref(navigation.route());
  // What had focus as the newest page opened (arrivalOpenedFrom).
  let openedFrom: Element | null = null;
  const arrive = (arrivalOf = arrivalIn): (() => void) =>
    arriveWhenDrawn(
      () => document.querySelector("main"),
      (element) => {
        focusArrival(element, input);
      },
      arrivalOf,
    );
  // The app's opening: the top bar's Home mark while nothing has pressed (openingArrivalIn), the
  // page's own arrival once a key or controller has, as on every page opened after.
  let stopRestoring = arrive((root) =>
    input.lastSource() === undefined ? openingArrivalIn(root) : arrivalIn(root),
  );
  let stopAnnouncing = (): void => undefined;
  const menuChoices = watchMenuChoices(() => {
    stopRestoring();
    stopRestoring = arrive(arrivalBesideTheMenu);
  });
  const stopListening = navigation.subscribe(() => {
    const now = routeHref(navigation.route());
    const isNew = isOpeningNew;
    isOpeningNew = false;
    if (now === shown) {
      return;
    }
    shown = now;
    stopRestoring();
    stopAnnouncing();
    stopAnnouncing = announceWhenDrawn(announce);
    if (isNew) {
      window.scrollTo({ top: 0, left: 0 });
      openedFrom = document.activeElement;
      stopRestoring = arrive(menuChoices.arrivalOpenedFrom(openedFrom));
      return;
    }
    if (navigation.isReplacing()) {
      stopRestoring = arrive(arrivalOpenedFrom(openedFrom, true));
      return;
    }
    openedFrom = null;
    stopRestoring = startOnEntry(navigation, input, arrive);
  });
  return () => {
    stopNoting();
    stopListening();
    menuChoices.stop();
    stopRestoring();
    stopAnnouncing();
  };
}

/**
 * A status said politely after what the reader is saying: the page's name as each opens (R4). The
 * document's, not a page's: it sits in the body, outside what any page draws, from the layer's
 * start, since a region added with its words already in it is not reliably read.
 */
function startAnnouncer(): { readonly say: (text: string) => void; readonly stop: () => void } {
  const region = document.createElement("output");
  region.className = "input-layer__announced";
  region.setAttribute("aria-live", "polite");
  document.body.append(region);
  return {
    say: (text) => {
      region.textContent = text;
    },
    stop: () => {
      region.remove();
    },
  };
}

/**
 * Starts the input layer's one run with navigation, stopped as it goes: keys and controllers, the
 * announcer, focus kept with each history entry, and the browser's Back at the base; and what screens
 * tell it and ask of it (InputTold).
 */
export function useRunsInput(navigation: Navigation): InputTold {
  const backUpRef = useRef<Route | undefined>(undefined);
  const inputRef = useRef<Input | undefined>(undefined);
  useEffect(() => {
    const started = startInput({ goBack: () => navigation.back(backUpRef.current) });
    const announcer = startAnnouncer();
    const stopKeeping = keepFocusOnEntries(navigation, started, announcer.say);
    // The browser's own Back at the base laid under a page opened directly goes where its Back does.
    const stopBase = navigation.onBase(() => {
      navigation.replace(backUpRef.current ?? { screen: "home" });
    });
    inputRef.current = started;
    return () => {
      inputRef.current = undefined;
      stopBase();
      stopKeeping();
      announcer.stop();
      started.stop();
    };
  }, [navigation]);
  const told = useMemo<InputTold>(
    () => ({
      backUpRef,
      dispatch: (command, source, hold) =>
        inputRef.current?.dispatch(command, source, hold) ?? false,
      lastSource: () => inputRef.current?.lastSource(),
    }),
    [],
  );
  return told;
}
