// SPDX-License-Identifier: MPL-2.0

import { useEffect, useSyncExternalStore } from "react";

import { routeHref } from "./router.ts";
import { useServices } from "./services.tsx";
import { whenIdle } from "./when-idle.ts";

/**
 * Which of the status tray's dialogs is open over the page, if any (D384 §2): Cast's, to choose a
 * device or stop, or Watch Together's, to run the session. Each opens from its sign and never moves
 * the page; an old address of the pages they replace may open one too. One at a time, in this tab.
 */
export type TrayDialog = "cast" | "together";

let open: TrayDialog | undefined;
const listeners = new Set<() => void>();

function tellChanged(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Opens dialog, in place of any other open. */
export function openTrayDialog(dialog: TrayDialog): void {
  open = dialog;
  tellChanged();
}

/** Closes whichever tray dialog is open. */
export function closeTrayDialog(): void {
  if (open !== undefined) {
    open = undefined;
    tellChanged();
  }
}

/** The tray dialog open now, if any. */
export function currentTrayDialog(): TrayDialog | undefined {
  return open;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The tray dialog open now, re-rendering as one opens or closes. */
export function useTrayDialog(): TrayDialog | undefined {
  return useSyncExternalStore(subscribe, currentTrayDialog, currentTrayDialog);
}

/**
 * Closes the tray's dialog as the page moves to another address, as by its own way back to a film:
 * the dialog belongs to the page it opened over. A step of the history that leaves the address as it
 * was, as a dialog opened from it closing, leaves it open.
 */
export function useClosesTheDialogAsThePageMoves(): void {
  const { navigation } = useServices();
  useEffect(() => {
    let shown = routeHref(navigation.route());
    return navigation.subscribe(() => {
      const now = routeHref(navigation.route());
      if (now !== shown) {
        shown = now;
        closeTrayDialog();
      }
    });
  }, [navigation]);
}

/**
 * How long the first page shows before the tray's dialogs' code is asked for, in ms: past its own
 * first requests, which the dialogs' code never delays, and well before a person reaches for a sign.
 * A justified constant.
 */
const trayDialogsAheadAfterMs = 1000;

/** How long the browser's idle is waited for once trayDialogsAheadAfterMs has passed, at most, in ms. */
const trayDialogsIdleWithinMs = 2000;

/**
 * Loads the tray's dialogs' code with preloadTrayDialogs (tray-dialog-code.tsx's) once the page using it has shown for
 * trayDialogsAheadAfterMs and the browser is idle; a page left before then loads nothing.
 */
export function useLoadsTrayDialogsAhead(preloadTrayDialogs: () => Promise<void>): void {
  useEffect(() => {
    let stopIdle: (() => void) | undefined = undefined;
    const timer = setTimeout(() => {
      stopIdle = whenIdle(() => {
        void preloadTrayDialogs();
      }, trayDialogsIdleWithinMs);
    }, trayDialogsAheadAfterMs);
    return () => {
      clearTimeout(timer);
      stopIdle?.();
    };
  }, [preloadTrayDialogs]);
}
