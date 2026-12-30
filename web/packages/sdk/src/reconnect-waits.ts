// SPDX-License-Identifier: MPL-2.0

import { unreachedRetryMs } from "./rtc-reopen.ts";

// How long a dropped socket, the live connection's or a session's, waits before it connects again.

/** The first wait before connecting again after a drop, doubled on each failure up to the last. */
export const firstReconnectWaitMs = 500;

/** The longest wait between attempts to connect again: a drop is a state, not an ending. */
export const longestReconnectWaitMs = 30_000;

/**
 * The longest wait before the attempt'th try to connect again (0 is the first); nextReconnect waits
 * up to reconnectJitter of it less.
 */
export function reconnectWaitMs(attempt: number): number {
  return Math.min(firstReconnectWaitMs * 2 ** attempt, longestReconnectWaitMs);
}

/**
 * The share of a reconnect's wait taken off it at random (D891 §3): each wait is between half its
 * length and the whole of it, so the devices of a core that restarts, dropped together, do not all
 * connect again in the same instant, nor again on each doubling after (the API audit of 2026-12-30,
 * §5). Only ever shorter: reconnectWaitMs and unreachedRetryMs stay the longest a device waits.
 */
export const reconnectJitter = 0.5;

/** wait less a share of it, up to reconnectJitter, by random, a number in [0, 1). */
function jittered(waitMs: number, random: () => number): number {
  return Math.round(waitMs * (1 - reconnectJitter * random()));
}

/**
 * The wait before the next try to connect after one failed, and the attempt count the wait after
 * that grows from. A try whose socket never opened reached no server: the network is away, and the
 * next try, after unreachedRetryMs, is how the page hears it back where the browser says nothing
 * (Firefox on the desktop fires no `online` event), the growing wait starting over. Any other failure
 * grows the wait. Either wait is shortened at random by up to reconnectJitter of it, by random.
 */
export function nextReconnect(
  attempt: number,
  wasUnreached: boolean,
  random: () => number = Math.random,
): { readonly waitMs: number; readonly attempt: number } {
  return wasUnreached
    ? { waitMs: jittered(unreachedRetryMs, random), attempt: 0 }
    : { waitMs: jittered(reconnectWaitMs(attempt), random), attempt: attempt + 1 };
}
