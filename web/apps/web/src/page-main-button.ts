// SPDX-License-Identifier: MPL-2.0

import { useEffect, useSyncExternalStore } from "react";

/**
 * How many filled main buttons the page shows now (the Play button, play-button.tsx): while it shows
 * one, the bar of what plays draws none of its own, so a page never has two (D740 §1, its slice 7;
 * the board of a title's page). One count for the tab, each main button adding itself while drawn.
 */
let count = 0;
const listeners = new Set<() => void>();

function changeBy(step: number): void {
  count += step;
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function hasOne(): boolean {
  return count > 0;
}

/** Marks the page as showing a filled main button for as long as the calling component is drawn. */
export function useIsThePagesMainButton(): void {
  useEffect(() => {
    changeBy(1);
    return () => {
      changeBy(-1);
    };
  }, []);
}

/** Whether the page shows a filled main button of its own now, re-rendering as one comes or goes. */
export function usePageHasAMainButton(): boolean {
  return useSyncExternalStore(subscribe, hasOne, hasOne);
}
