// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import { whenIdle } from "./when-idle.ts";

// The code of later screens (later-screens.tsx) asked for ahead of their showing: once a page has
// shown a while and the browser is idle, or while a condition holds.

/** How long the browser's idle is waited for once a step's time has passed, at most, in ms. */
const loadAheadIdleWithinMs = 2000;

/** Code loaded ahead: its screens, and how long the page shows before they are asked for, in ms. */
export interface AheadStep {
  readonly screens: readonly { isLoaded(): boolean; preload(): Promise<unknown> }[];
  readonly afterMs: number;
}

/** Asks for a step's code not loaded yet once its time has passed and the browser is idle; returns the stop. */
export function loadsWhenIdle({ screens, afterMs }: AheadStep): () => void {
  const toLoad = screens.filter((screen) => !screen.isLoaded());
  if (toLoad.length === 0) {
    return () => undefined;
  }
  let stopIdle: (() => void) | undefined = undefined;
  const timer = setTimeout(() => {
    stopIdle = whenIdle(() => {
      for (const screen of toLoad) {
        void screen.preload();
      }
    }, loadAheadIdleWithinMs);
  }, afterMs);
  return () => {
    clearTimeout(timer);
    stopIdle?.();
  };
}

/**
 * Loads ahead, once each step's time has passed and the browser is idle (loadsWhenIdle), the steps
 * stepsOf gives for ahead, while the page shows; each new ahead starts them again, and a page left
 * stops them.
 */
export function useLoadsWhenIdle<T>(ahead: T, stepsOf: (ahead: T) => readonly AheadStep[]): void {
  useEffect(() => {
    const stops = stepsOf(ahead).map(loadsWhenIdle);
    return () => {
      for (const stop of stops) {
        stop();
      }
    };
  }, [ahead, stepsOf]);
}

/** Asks for a screen's code by preload as isWanted comes to hold, and as it is first drawn holding. */
export function usePreloadsWhile(isWanted: boolean, preload: () => void): void {
  useEffect(() => {
    if (isWanted) {
      preload();
    }
  }, [isWanted, preload]);
}
