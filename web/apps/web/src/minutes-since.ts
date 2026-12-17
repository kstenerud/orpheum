// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState } from "react";

/** How often a "made N min ago" is said again: well inside its minute. */
export const minutesSaidEveryMs = 15_000;

/**
 * The page's clock, in Unix ms, read again every minutesSaidEveryMs: in an effect, never as the page
 * draws, as a film's end is (ends-at.ts), so how long ago something was moves on while it shows.
 */
export function useNowMs(): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, minutesSaidEveryMs);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return nowMs;
}

/** Whole minutes from atMs to nowMs, never below none. */
export function minutesSince(atMs: number, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - atMs) / 60_000));
}
