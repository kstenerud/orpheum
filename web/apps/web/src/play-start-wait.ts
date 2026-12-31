// SPDX-License-Identifier: MPL-2.0

/*
 * How long the Play page waits for its playback's answer before it says the server has not
 * answered and offers to ask again (play-opening-note.tsx). The owner's Chrome, 2026-12-31: the
 * ask went over a dying WebRTC connection and "Loading…" stood with nothing else to do, the ask
 * itself kept up to about two minutes by askWhileUnanswered's asks again (reopen.ts).
 */

import { useEffect, useState } from "react";

/**
 * How long a playback start may go unanswered before the page says so: well past an ordinary start,
 * which answers in well under playbackStartSlowAfterMs (play-start-timing.ts), and short of the
 * 40 s a silent ask over WebRTC takes to be given up (silentAtMostMs), so the person is told while
 * the page still waits. A justified constant of how the page talks, not a setting.
 */
export const playbackUnansweredAfterMs = 10_000;

/**
 * Whether the page's playback start has been waited on for playbackUnansweredAfterMs while
 * isWaiting, counted from the first time it waited: one page asks for its start once, and Try again
 * draws the page afresh.
 */
export function useIsStartUnanswered(isWaiting: boolean): boolean {
  const [hasWaitedLong, setHasWaitedLong] = useState(false);
  useEffect(() => {
    if (!isWaiting || hasWaitedLong) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setHasWaitedLong(true);
    }, playbackUnansweredAfterMs);
    return () => {
      clearTimeout(timer);
    };
  }, [isWaiting, hasWaitedLong]);
  return isWaiting && hasWaitedLong;
}
