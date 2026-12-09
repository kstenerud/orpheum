// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState } from "react";

import { timeText } from "./date-time-text.ts";

/** How often a film standing still has its end's time said again: the clock moves under it. */
export const endsAtSaidEveryMs = 15_000;

/**
 * When the film ends if it plays on from now, as the viewer's clock says it, in their chosen
 * language as every time on a page is (timeText), not the browser's.
 */
function endsAt(leftMs: number | undefined, locale: string): string | undefined {
  return leftMs === undefined ? undefined : timeText(Date.now() + leftMs, locale);
}

/**
 * The time a film leftMs from its end ends at, said again as leftMs changes and, while it does not,
 * a paused film's, every endsAtSaidEveryMs: the clock is read in an effect, never as the page draws,
 * where a drawing kept for the same leftMs kept the time of the pause (D650 §3). Undefined while the
 * film's length is not known.
 */
export function useEndsAt(leftMs: number | undefined, locale: string): string | undefined {
  const [said, setSaid] = useState(() => endsAt(leftMs, locale));
  useEffect(() => {
    const say = (): void => {
      setSaid(endsAt(leftMs, locale));
    };
    say();
    const timer = setInterval(say, endsAtSaidEveryMs);
    return () => {
      clearInterval(timer);
    };
  }, [leftMs, locale]);
  return said;
}
