// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef, useSyncExternalStore } from "react";

import type { CastFilm } from "./cast.ts";
import { routeHref } from "./router.ts";
import { useServices } from "./services.ts";
import { afterThenWhenIdle } from "./when-idle.ts";

/** A section of the session sheet: where the film plays, or who watches with this person. */
export type SessionSheetSection = "playingOn" | "watchingWith";

/** The session sheet as opened: at which section, and the film a cast started in it moves. */
export interface SessionSheetOpen {
  readonly section: SessionSheetSection;
  readonly film?: CastFilm | undefined;
  /**
   * The own session another device of the person's took over from this one, which the sheet opens
   * as its dialog, saying so with Take back (D872 §5), and the device's name where it was told it.
   */
  readonly takenOver?: { readonly sessionId: number; readonly deviceName?: string | undefined };
}

/**
 * Whether the session sheet is open over the page, and at which section (D752 §4): the one sheet,
 * opened by the bar's pill (now-playing-chips.tsx) at its top, which never moves the page;
 * an old address of the pages it replaces opens it at Watching with (old-address-leaving.ts). One
 * for the tab, kept apart from the bar whose place draws it (now-playing.tsx), so the bar's turn
 * from idle to playing keeps it open.
 */
let opened: SessionSheetOpen | undefined;
const listeners = new Set<() => void>();

function setOpened(now: SessionSheetOpen | undefined): void {
  if (now !== opened) {
    opened = now;
    for (const listener of listeners) {
      listener();
    }
  }
}

/** Opens the session sheet at section, a cast started there moving film where one is named. */
export function openSessionSheet(section: SessionSheetSection, film?: CastFilm): void {
  setOpened({ section, film });
}

/**
 * Opens, on the device whose own session another device of the person's took over, the dialog that
 * says so, with Take back (D872 §5).
 */
export function openTakenOver(sessionId: number, deviceName: string | undefined): void {
  setOpened({ section: "playingOn", takenOver: { sessionId, deviceName } });
}

/** Opens the session sheet at Watching with. */
export function openSessionPanel(): void {
  openSessionSheet("watchingWith");
}

/** Closes the session sheet. */
export function closeSessionPanel(): void {
  setOpened(undefined);
}

/** Whether the session sheet is open now. */
export function isSessionPanelOpen(): boolean {
  return opened !== undefined;
}

/** The session sheet as opened now; undefined where it is closed. */
export function openedNow(): SessionSheetOpen | undefined {
  return opened;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether the session sheet is open now, re-rendering as it opens or closes. */
export function useSessionPanelOpen(): boolean {
  return useSyncExternalStore(subscribe, isSessionPanelOpen, isSessionPanelOpen);
}

/** The session sheet as opened now, re-rendering as it opens, moves or closes. */
export function useSessionSheetOpen(): SessionSheetOpen | undefined {
  return useSyncExternalStore(subscribe, openedNow, openedNow);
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

/**
 * Closes the session's panel once the session on is no more (isOn turned false): left or ended. Not
 * as the bar is drawn with none on, as on a page coming from the Play page, which draws no bar: the
 * sheet opened there stays, as the dialog a take over opens on its way home (D872 §5).
 */
export function useClosesThePanelOnceNothingIsOn(isOn: boolean): void {
  const wasOnRef = useRef(isOn);
  useEffect(() => {
    if (wasOnRef.current && !isOn) {
      closeSessionPanel();
    }
    wasOnRef.current = isOn;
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
