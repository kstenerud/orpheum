// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

// The discovery gate's tries again by itself (discovery-gate-message.tsx): a server its discovery
// cannot reach, and a lost path, on a bounded backoff and as the page comes back.

/**
 * How long the page waits before it tries a server its discovery cannot reach again, by itself: a
 * restart takes some ten seconds. A justified constant.
 */
export const offlineRetryAfterMs = 5000;

/**
 * The wait before the page tries again by itself once its path was lost, after the first lost try,
 * as Offline's (offlineRetryAfterMs); twice as long after each lost try in a row, up to
 * pathLostRetryMostMs. Justified constants: a person watching the page sees it try within seconds,
 * and a page left open on a network that carries nothing tries once a minute.
 *
 * @alias offlineRetryAfterMs, the same wait by design: a second name, not a second value.
 */
export const pathLostRetryFirstMs: 5000 = offlineRetryAfterMs;
export const pathLostRetryMostMs = 60_000;

/** The wait before the next try once tries reaches in a row lost the path (at least one). */
export function pathLostRetryAfterMs(tries: number): number {
  return Math.min(pathLostRetryFirstMs * 2 ** Math.max(tries - 1, 0), pathLostRetryMostMs);
}

/** How the page waits out its lost path: the lost tries in a row, and what tries again at once. */
export interface Waiting {
  readonly tries: number;
  readonly retry: () => void;
}

/** Tries a server its discovery cannot reach again by itself, offlineRetryAfterMs on (Offline). */
export function useOfflineRetried(onRetry: () => void): void {
  useEffect(() => {
    const timer = setTimeout(onRetry, offlineRetryAfterMs);
    return () => {
      clearTimeout(timer);
    };
  }, [onRetry]);
}

/**
 * Tries a lost path again by itself (PathLost): after pathLostRetryAfterMs of its lost tries, and at
 * once when the browser is back online or the page is shown again.
 */
export function usePathLostRetried(waiting: Waiting): void {
  const { tries, retry } = waiting;
  useEffect(() => {
    const timer = setTimeout(retry, pathLostRetryAfterMs(tries));
    const onShown = (): void => {
      if (document.visibilityState === "visible") {
        retry();
      }
    };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", onShown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", onShown);
    };
  }, [tries, retry]);
}
