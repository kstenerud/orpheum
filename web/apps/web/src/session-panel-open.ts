// SPDX-License-Identifier: MPL-2.0

import { useEffect, useSyncExternalStore } from "react";

import { routeHref } from "./router.ts";
import { useServices } from "./services.ts";
import { afterThenWhenIdle } from "./when-idle.ts";

/**
 * Whether the Watch Together session's panel is open over the page (D740 §1, its slice 7): the one
 * panel, the desktop's pop-up grown out of the bar's Session ▴ and the phone's sheet, which never
 * moves the page; an old address of the pages it replaces opens it too (old-address-leaving.ts). One
 * for the tab, kept apart from the bar that draws it (now-playing-bar.tsx), whose code loads later.
 */
let isOpen = false;
const listeners = new Set<() => void>();

function setOpen(isNowOpen: boolean): void {
  if (isNowOpen !== isOpen) {
    isOpen = isNowOpen;
    for (const listener of listeners) {
      listener();
    }
  }
}

/** Opens the session's panel, which shows while a session is on. */
export function openSessionPanel(): void {
  setOpen(true);
}

/** Closes the session's panel. */
export function closeSessionPanel(): void {
  setOpen(false);
}

/** Whether the session's panel is open now. */
export function isSessionPanelOpen(): boolean {
  return isOpen;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether the session's panel is open now, re-rendering as it opens or closes. */
export function useSessionPanelOpen(): boolean {
  return useSyncExternalStore(subscribe, isSessionPanelOpen, isSessionPanelOpen);
}

/**
 * Closes the session's panel as the page moves to another address, as by its own way back to the
 * film: the panel belongs to the page it opened over. A step of the history that leaves the address
 * as it was, as a dialog opened from it closing, leaves it open.
 */
export function useClosesThePanelAsThePageMoves(): void {
  const { navigation } = useServices();
  useEffect(() => {
    let shown = routeHref(navigation.route());
    return navigation.subscribe(() => {
      const now = routeHref(navigation.route());
      if (now !== shown) {
        shown = now;
        closeSessionPanel();
      }
    });
  }, [navigation]);
}

/** Closes the session's panel once no session is on (isOn false): left or ended. */
export function useClosesThePanelOnceNothingIsOn(isOn: boolean): void {
  useEffect(() => {
    if (!isOn) {
      closeSessionPanel();
    }
  }, [isOn]);
}

/**
 * How long the first page shows before the code of the dialogs that start a cast and Watch Together
 * is asked for, in ms: past its own first requests, which that code never delays, and well before a
 * person reaches for a start. A justified constant.
 */
const startDialogsAheadAfterMs = 1000;

/** How long the browser's idle is waited for once startDialogsAheadAfterMs has passed, at most, in ms. */
const startDialogsIdleWithinMs = 2000;

/**
 * Loads the code of the dialogs that start a cast and Watch Together with preloadStartDialogs
 * (start-dialog-code.tsx's) once the page using it has shown for startDialogsAheadAfterMs and the
 * browser is idle; a page left before then loads nothing.
 */
export function useLoadsStartDialogsAhead(preloadStartDialogs: () => Promise<void>): void {
  useEffect(
    () =>
      afterThenWhenIdle(startDialogsAheadAfterMs, startDialogsIdleWithinMs, () => {
        void preloadStartDialogs();
      }),
    [preloadStartDialogs],
  );
}
