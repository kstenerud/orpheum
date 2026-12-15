// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState, useSyncExternalStore } from "react";

import type { CastFilm } from "./cast.ts";
import { routeHref } from "./router.ts";
import { useServices } from "./services.ts";
import { afterThenWhenIdle } from "./when-idle.ts";

/** What of the session card is shown: the card itself, or the devices its Change device offers. */
export type SessionCardShown =
  | { readonly part: "card" }
  /** The devices to move the cast to, and the film it plays as Change device was pressed. */
  | { readonly part: "devices"; readonly film: CastFilm | undefined };

/**
 * What of the session card is shown over the page (D722 §7): the one card of what plays elsewhere,
 * the cast's part and the Watch Together session's part, which the bar's signs open and which never
 * moves the page; an old address of the pages it replaces opens it too (old-address-leaving.ts). One
 * for the tab, kept apart from the bar that draws it (now-playing-bar.tsx), whose code loads later,
 * and held here, not in the bar, so the devices stay shown through the end of the cast they replace.
 */
let shown: SessionCardShown | undefined = undefined;
const listeners = new Set<() => void>();

function show(next: SessionCardShown | undefined): void {
  if (next !== shown) {
    shown = next;
    for (const listener of listeners) {
      listener();
    }
  }
}

const theCard: SessionCardShown = { part: "card" };

/** Opens the session card, which shows while a cast or a session is on. */
export function openSessionCard(): void {
  show(theCard);
}

/** Shows, in the card's place, the devices to move the cast to, playing film from where it stood. */
export function openDeviceChange(film: CastFilm | undefined): void {
  show({ part: "devices", film });
}

/** Closes the session card, or the devices shown in its place. */
export function closeSessionCard(): void {
  show(undefined);
}

/** What of the session card is shown now; undefined while closed. */
export function sessionCardShown(): SessionCardShown | undefined {
  return shown;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What of the session card is shown now, re-rendering as it opens or closes. */
export function useSessionCardShown(): SessionCardShown | undefined {
  return useSyncExternalStore(subscribe, sessionCardShown, sessionCardShown);
}

/**
 * Closes the session card as the page moves to another address, as by its own way back to the
 * player: the card belongs to the page it opened over. A step of the history that leaves the address
 * as it was, as a dialog opened from it closing, leaves it open.
 */
export function useClosesTheCardAsThePageMoves(): void {
  const { navigation } = useServices();
  useEffect(() => {
    let shown = routeHref(navigation.route());
    return navigation.subscribe(() => {
      const now = routeHref(navigation.route());
      if (now !== shown) {
        shown = now;
        closeSessionCard();
      }
    });
  }, [navigation]);
}

/**
 * Closes the session card once nothing it shows is on (isOn false): its cast stopped and its session
 * left or ended. The devices its Change device offers stay: the cast they replace ends as the new
 * one is asked (D520 §1), and they say the asking until it is taken.
 */
export function useClosesTheCardOnceNothingIsOn(isOn: boolean): void {
  useEffect(() => {
    if (!isOn && sessionCardShown()?.part === "card") {
      closeSessionCard();
    }
  }, [isOn]);
}

/** Closes the devices of Change device once the cast started from them is taken, castId then known. */
export function useClosesTheDevicesOnceTaken(castId: number | undefined): void {
  const [castIdAtOpen] = useState(castId);
  useEffect(() => {
    if (castId !== undefined && castId !== castIdAtOpen) {
      closeSessionCard();
    }
  }, [castId, castIdAtOpen]);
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
