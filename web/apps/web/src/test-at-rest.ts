// SPDX-License-Identifier: MPL-2.0

/**
 * A page's measures at rest, for a browser-mode test to wait on: a count of frames is a guess at
 * the machine's speed, and a slower one has not finished its layout by then.
 */

import type { expect as vitestExpect } from "vitest";

/**
 * What `read` measures once two readings in a row agree: the page's layout at rest, however many
 * frames this machine took to reach it. The test file passes vitest's own expect, to poll by.
 */
export async function measuredAtRest<Measures>(
  expect: typeof vitestExpect,
  read: () => Measures,
): Promise<Measures> {
  let last = read();
  // The poll reads once at once, of the same moment as the reading above, no frame drawn between:
  // that one is not compared. Each later reading is the poll's interval after the one before.
  let isFirst = true;
  await expect
    .poll(() => {
      const now = read();
      const isUnchanged = !isFirst && JSON.stringify(now) === JSON.stringify(last);
      isFirst = false;
      last = now;
      return isUnchanged;
    })
    .toBe(true);
  return last;
}
