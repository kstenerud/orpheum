// SPDX-License-Identifier: MPL-2.0

import { useEffect, type Dispatch, type RefObject, type SetStateAction } from "react";

import { useCommandAnswered } from "./input-told.ts";
import {
  useClosedAtRight,
  useLastFocusOnPage,
  usePanelFocus,
  useLinkPressCloses,
  usePressCloses,
  useBrowserBackAnswered,
  type NavigationPartOpen,
} from "./navigation-behaviour.ts";
import { routeHref, type Route } from "./router.ts";
import { useRoute } from "./services.ts";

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

/** The pages Back opens the panel from: Home, the Libraries page and a library's (D722 §11). */
function isTopLevel(route: Route): boolean {
  return route.screen === "home" || route.screen === "browse";
}

/**
 * Opens the panel as focus reaches the rail, whose items carry no names (D722 §11). Not at a
 * pointer's press on an item, which is a choice of it and opens nothing first.
 */
function useFocusOpensPanel(
  rail: RefObject<HTMLElement | null>,
  onPartOpenChange: TelevisionNavigationTold["onPartOpenChange"],
): void {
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
    const focused = (): void => {
      if (!isPressing) {
        onPartOpenChange((now) => now ?? "panel");
      }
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
  }, [rail, onPartOpenChange]);
}

/**
 * Closes the panel where focus is on the page under it, however it came there: a television's page
 * is not inert under the panel (app-shell.tsx), and with focus on it the remote moved among the
 * posters behind an open panel, the rail inert and out of an arrow's reach (the owner, 2026-12-16:
 * "the expanded rail got stuck"). Focus stays where it went, which is where the panel closes to
 * (useLastFocusOnPage).
 */
function useFocusOnPageCloses(
  nav: RefObject<HTMLElement | null>,
  told: Pick<TelevisionNavigationTold, "partOpen" | "onPartOpenChange">,
): void {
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
        onPartOpenChange((now) => (now === "panel" ? undefined : now));
      }
    };
    document.addEventListener("focusin", focused);
    return () => {
      document.removeEventListener("focusin", focused);
    };
  }, [nav, partOpen, onPartOpenChange]);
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
function useBack(parts: TelevisionNavigationParts, told: TelevisionNavigationTold): void {
  const route = useRoute();
  const does = backDoes(told, isTopLevel(route));
  const answer = (): void => {
    if (does === "closesList") {
      told.onPartOpenChange((now) => (now === "libraries" ? "panel" : now));
    } else if (does === "asksToLeave") {
      told.onLeaveAsk();
    } else if (does === "opensPanel") {
      told.onPartOpenChange("panel");
    }
  };
  useCommandAnswered(
    parts.open,
    (command, event) => command === "back" && does === "asksToLeave" && isOutsideADialog(event),
    answer,
  );
  useCommandAnswered("document", (command) => command === "back" && does === "opensPanel", answer);
  useBrowserBackAnswered(
    does === undefined ? undefined : answer,
    `${does ?? ""} ${routeHref(route)}`,
  );
}

/**
 * Whether a command heard over the open panel is the panel's to answer: not one pressed in a dialog
 * a sign at its head opened, which is the dialog's.
 */
function isOutsideADialog(event: Event): boolean {
  const { target } = event;
  return !(target instanceof Element && target.closest("dialog") !== null);
}

/**
 * Everything a television's navigation answers (D722 §11). Focus on the rail opens the panel; Right
 * closes it, focus then on the page's control level with the row it was pressed at (D775 §4), as does a press on a place in it or on the dimmed page; a link pressed anywhere in the
 * navigation closes what is open; Back is useBack's. The list of libraries closes back to the panel
 * it opened from, which is the caller's to tell it.
 */
export function useTelevisionNavigation(
  parts: TelevisionNavigationParts,
  told: TelevisionNavigationTold,
): void {
  const { partOpen, onPartOpenChange } = told;
  const lastOnPageRef = useLastFocusOnPage(parts.nav);
  const closePanel = (): void => {
    onPartOpenChange((now) => (now === "panel" ? undefined : now));
  };
  const atRight = useClosedAtRight();
  useFocusOpensPanel(parts.rail, onPartOpenChange);
  // A television's panel is the remote's: whatever closed it, focus is shown where it goes.
  usePanelFocus(
    parts.panel,
    { cameFrom: () => lastOnPageRef.current, isByKey: () => true, atRight: atRight.asked },
    partOpen,
  );
  useFocusOnPageCloses(parts.nav, told);
  useBack(parts, told);
  useCommandAnswered(
    parts.open,
    (command, event) => command === "right" && partOpen === "panel" && isOutsideADialog(event),
    () => {
      atRight.note(parts.open.current);
      closePanel();
    },
  );
  usePressCloses({ panel: parts.panel, backdrop: parts.backdrop }, closePanel);
  useLinkPressCloses(parts.nav, () => {
    onPartOpenChange(undefined);
  });
}
