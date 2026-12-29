// SPDX-License-Identifier: MPL-2.0

/**
 * A page's measures at rest, for a browser-mode test to wait on: a count of frames is a guess at
 * the machine's speed, and a slower one has not finished its layout by then.
 */

import type { expect as vitestExpect } from "vitest";

/**
 * How many readings in a row, each in the next drawn frame's callback, must agree for the page to be
 * at rest: two frames drawn between the first and the last.
 */
const READINGS_AT_REST = 3;

/**
 * What `read` measures once READINGS_AT_REST readings, each taken in the next
 * `requestAnimationFrame` callback, agree: the page's layout at rest over frames actually drawn,
 * however many this machine took to reach it. Two readings a timer apart were taken as rest with no
 * frame drawn between them: a loaded Firefox was measured before the rows near the view were laid
 * out (check-pr-time-2026-12-18.md §3, item 2). The test file passes vitest's own expect, to poll by.
 */
export async function measuredAtRest<Measures>(
  expect: typeof vitestExpect,
  read: () => Measures,
): Promise<Measures> {
  // One object the frame callbacks write, so what they wrote is not narrowed away where it is read.
  const seen: {
    last: { readonly measures: Measures; readonly key: string } | undefined;
    failure: { readonly error: unknown } | undefined;
  } = { last: undefined, failure: undefined };
  let readingsAgreeing = 0;
  let isStopped = false;
  const onFrame = (): void => {
    if (isStopped) {
      return;
    }
    try {
      const measures = read();
      const key = JSON.stringify(measures);
      readingsAgreeing = key === seen.last?.key ? readingsAgreeing + 1 : 1;
      seen.last = { measures, key };
    } catch (error: unknown) {
      seen.failure = { error };
      return;
    }
    if (readingsAgreeing < READINGS_AT_REST) {
      requestAnimationFrame(onFrame);
    }
  };
  requestAnimationFrame(onFrame);
  try {
    await expect
      .poll(() => {
        if (seen.failure !== undefined) {
          throw seen.failure.error;
        }
        return readingsAgreeing;
      })
      .toBeGreaterThanOrEqual(READINGS_AT_REST);
  } finally {
    isStopped = true;
  }
  if (seen.last === undefined) {
    throw new Error("measuredAtRest: no reading was taken");
  }
  return seen.last.measures;
}

/**
 * Waits until no animation or transition of element (and, with `isSubtreeToo`, of what it holds) is
 * running. One cancelled before it finished rejects its `finished` with an AbortError, as a dialog's
 * rise does when a new window width's media query reaches it after it has opened and swaps the rise
 * for the width's own (flakes.md F36): its successor, if any, is then read again and waited on.
 */
export async function animationsSettled(
  element: Element,
  options: { readonly isSubtreeToo?: boolean } = {},
): Promise<void> {
  for (;;) {
    const running = element
      .getAnimations({ subtree: options.isSubtreeToo ?? false })
      .filter((animation) => animation.playState === "running");
    if (running.length === 0) {
      return;
    }
    await Promise.allSettled(running.map(async (animation) => await animation.finished));
  }
}
