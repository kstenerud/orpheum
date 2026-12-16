// SPDX-License-Identifier: MPL-2.0

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { firstFocusTargetIn } from "./focus-engine.ts";
import { focusAndShow } from "./focus-navigation.ts";
import { useCommands } from "./input-told.ts";
import { useLatest } from "./latest.ts";
import {
  focusThePage,
  useLinkPressCloses,
  usePressCloses,
  type NavigationPartOpen,
} from "./navigation-behaviour.ts";
import { routeHref, type Route } from "./router.ts";
import { useRoute, useServices } from "./services.ts";

/*
 * How a television's navigation (navigation-television.tsx, D722 §11) answers the remote: its panel
 * opens as focus reaches the rail and at Back in a top-level page, closes at Right and at a choice,
 * and Back with it open asks whether to leave. Every key is a command heard where it is offered
 * (input-told.ts), and every focus goes through focus-navigation.ts: no key handler of its own.
 */

/** The parts of a television's navigation the remote is answered in. */
export interface TelevisionNavigationParts {
  /** The whole navigation: a link pressed anywhere in it closes what is open. */
  readonly nav: RefObject<HTMLElement | null>;
  /** The rail, which opens the panel as focus reaches it. */
  readonly rail: RefObject<HTMLElement | null>;
  /** What is open over the content, the panel and the signs at its head: where its keys are heard. */
  readonly open: RefObject<HTMLElement | null>;
  readonly panel: RefObject<HTMLElement | null>;
  readonly backdrop: RefObject<HTMLElement | null>;
}

/** What a television's navigation is told of what is open, and tells. */
export interface TelevisionNavigationTold {
  readonly partOpen: NavigationPartOpen;
  readonly onPartOpenChange: Dispatch<SetStateAction<NavigationPartOpen>>;
  /** Whether "Leave Orpheum?" is asked now, when Back is the question's own. */
  readonly isLeaveAsked: boolean;
  readonly onLeaveAsk: () => void;
}

/** What had focus before the panel opened, noted as it opens and read as it closes. */
interface CameFrom {
  readonly note: (element: Element | null) => void;
  readonly noted: () => Element | null;
}

/** The pages Back opens the panel from: Home, the Libraries page and a library's (D722 §11). */
function isTopLevel(route: Route): boolean {
  return route.screen === "home" || route.screen === "browse";
}

/** The panel's row for the place the person is at, else its first. */
function panelArrivalIn(panel: HTMLElement): HTMLElement | undefined {
  return panel.querySelector<HTMLElement>(".navigation__row--current") ?? firstFocusTargetIn(panel);
}

/**
 * Opens the panel as focus reaches the rail, whose items carry no names (D722 §11), and notes what
 * had focus before, for when the panel closes. Not at a pointer's press on an item, which is a
 * choice of it and opens nothing first.
 */
function useFocusOpensPanel(
  rail: RefObject<HTMLElement | null>,
  cameFrom: CameFrom,
  onPartOpenChange: TelevisionNavigationTold["onPartOpenChange"],
): void {
  const cameFromRef = useLatest(cameFrom);
  useEffect(() => {
    const element = rail.current;
    if (element === null) {
      return undefined;
    }
    let isPressing = false;
    const pressed = (): void => {
      isPressing = true;
    };
    const released = (): void => {
      isPressing = false;
    };
    const focused = (event: FocusEvent): void => {
      if (isPressing) {
        return;
      }
      cameFromRef.current.note(event.relatedTarget instanceof Element ? event.relatedTarget : null);
      onPartOpenChange((now) => now ?? "panel");
    };
    element.addEventListener("pointerdown", pressed);
    element.addEventListener("focusin", focused);
    document.addEventListener("pointerup", released);
    document.addEventListener("pointercancel", released);
    return () => {
      element.removeEventListener("pointerdown", pressed);
      element.removeEventListener("focusin", focused);
      document.removeEventListener("pointerup", released);
      document.removeEventListener("pointercancel", released);
    };
  }, [rail, cameFromRef, onPartOpenChange]);
}

/**
 * Focus follows what is open: into the panel as it opens over the page, on the row for the place
 * the person is at; back to the page as everything closes on the page it opened over. Closed at a
 * choice that went elsewhere, focus is the new page's own arrival's; and the list of libraries takes
 * and returns its own (libraries-list-input.ts), to the panel's Libraries row.
 */
function useFocusFollowsParts(
  parts: TelevisionNavigationParts,
  cameFrom: CameFrom,
  partOpen: NavigationPartOpen,
): void {
  const cameFromRef = useLatest(cameFrom);
  const href = routeHref(useRoute());
  const wasOpenRef = useRef<NavigationPartOpen>(undefined);
  const openedAtRef = useRef("");
  const { nav, panel } = parts;
  useEffect(() => {
    const was = wasOpenRef.current;
    wasOpenRef.current = partOpen;
    if (was === partOpen) {
      return;
    }
    if (was === undefined) {
      openedAtRef.current = href;
    }
    if (partOpen === undefined) {
      if (href === openedAtRef.current) {
        focusThePage(nav.current, cameFromRef.current.noted());
      }
      return;
    }
    const arrival =
      was === undefined && partOpen === "panel" && panel.current !== null
        ? panelArrivalIn(panel.current)
        : undefined;
    if (arrival !== undefined) {
      focusAndShow(arrival, true);
    }
  }, [partOpen, href, nav, panel, cameFromRef]);
}

/**
 * Closes the panel where focus is on the page under it, however it came there: a television's page
 * is not inert under the panel (app-shell.tsx), and with focus on it the remote moved among the
 * posters behind an open panel, the rail inert and out of an arrow's reach (the owner, 2026-12-16:
 * "the expanded rail got stuck"). Focus stays where it went, noted as where the panel closes to.
 */
function useFocusOnPageCloses(
  nav: RefObject<HTMLElement | null>,
  cameFrom: CameFrom,
  told: Pick<TelevisionNavigationTold, "partOpen" | "onPartOpenChange">,
): void {
  const cameFromRef = useLatest(cameFrom);
  const { partOpen, onPartOpenChange } = told;
  useEffect(() => {
    if (partOpen !== "panel") {
      return undefined;
    }
    const focused = (event: FocusEvent): void => {
      const { target } = event;
      const region = nav.current?.parentElement;
      const isOnPage =
        target instanceof Element &&
        nav.current?.contains(target) === false &&
        region?.contains(target) === true;
      if (isOnPage) {
        cameFromRef.current.note(target);
        onPartOpenChange((now) => (now === "panel" ? undefined : now));
      }
    };
    document.addEventListener("focusin", focused);
    return () => {
      document.removeEventListener("focusin", focused);
    };
  }, [nav, cameFromRef, partOpen, onPartOpenChange]);
}

/** What Back does now, by what is open and where the person is; nothing on any other page. */
type BackDoes = "closesList" | "asksToLeave" | "opensPanel" | undefined;

/** What Back does for told on a page, top-level or not. */
function backDoes(told: TelevisionNavigationTold, isAtTopLevel: boolean): BackDoes {
  if (told.partOpen === "libraries") {
    return "closesList";
  }
  if (told.partOpen === "panel") {
    return told.isLeaveAsked ? undefined : "asksToLeave";
  }
  return isAtTopLevel ? "opensPanel" : undefined;
}

/**
 * Back on a television (D722 §11): in a top-level page with nothing open it opens the panel on the
 * place the person is at; with the panel open it asks "Leave Orpheum?"; with the list of libraries
 * open it goes back to the panel. A key's Back is heard as a command: the panel's own where it is
 * open, and the document's on a page, after anything open in the page has answered it. Silk's Back
 * is a step of the history and no key (idiosyncrasies.md), so an entry is held for it wherever Back
 * does one of these (navigation.ts's holdBack), laid again after each Back it took.
 */
function useBack(
  parts: TelevisionNavigationParts,
  cameFrom: CameFrom,
  told: TelevisionNavigationTold,
): void {
  const { navigation } = useServices();
  const route = useRoute();
  const href = routeHref(route);
  const does = backDoes(told, isTopLevel(route));
  const [holds, setHolds] = useState(0);
  const answer = (): void => {
    if (does === "closesList") {
      told.onPartOpenChange((now) => (now === "libraries" ? "panel" : now));
    } else if (does === "asksToLeave") {
      told.onLeaveAsk();
    } else if (does === "opensPanel") {
      cameFrom.note(document.activeElement);
      told.onPartOpenChange("panel");
    }
  };
  const answerRef = useLatest(answer);
  useCommands(parts.open, (detail, event) => {
    if (detail.command === "back" && does === "asksToLeave" && isOffered(event)) {
      event.preventDefault();
      answer();
    }
  });
  useCommands("document", (detail, event) => {
    if (detail.command === "back" && does === "opensPanel" && !event.defaultPrevented) {
      event.preventDefault();
      answer();
    }
  });
  useEffect(() => {
    if (does === undefined) {
      return undefined;
    }
    return navigation.holdBack(() => {
      answerRef.current();
      setHolds((count) => count + 1);
    });
  }, [navigation, does, href, holds, answerRef]);
}

/**
 * Whether a command heard over the open panel is the panel's to answer: not one something in it
 * answered already, nor one pressed in a dialog a sign at its head opened, which is the dialog's.
 */
function isOffered(event: Event): boolean {
  const { target } = event;
  return (
    !event.defaultPrevented && !(target instanceof Element && target.closest("dialog") !== null)
  );
}

/**
 * Everything a television's navigation answers (D722 §11). Focus on the rail opens the panel; Right
 * closes it, as does a press on a place in it or on the dimmed page; a link pressed anywhere in the
 * navigation closes what is open; Back is useBack's. The list of libraries closes back to the panel
 * it opened from, which is the caller's to tell it.
 */
export function useTelevisionNavigation(
  parts: TelevisionNavigationParts,
  told: TelevisionNavigationTold,
): void {
  const { partOpen, onPartOpenChange } = told;
  const cameFromRef = useRef<Element | null>(null);
  const cameFrom: CameFrom = {
    note: (element) => {
      cameFromRef.current = element;
    },
    noted: () => cameFromRef.current,
  };
  const closePanel = (): void => {
    onPartOpenChange((now) => (now === "panel" ? undefined : now));
  };
  useFocusOpensPanel(parts.rail, cameFrom, onPartOpenChange);
  useFocusFollowsParts(parts, cameFrom, partOpen);
  useFocusOnPageCloses(parts.nav, cameFrom, told);
  useBack(parts, cameFrom, told);
  useCommands(parts.open, (detail, event) => {
    if (detail.command === "right" && partOpen === "panel" && isOffered(event)) {
      event.preventDefault();
      closePanel();
    }
  });
  usePressCloses({ panel: parts.panel, backdrop: parts.backdrop }, closePanel);
  useLinkPressCloses(parts.nav, () => {
    onPartOpenChange(undefined);
  });
}
