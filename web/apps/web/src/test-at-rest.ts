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
  await expect
    .poll(() => {
      const now = read();
      const isUnchanged = JSON.stringify(now) === JSON.stringify(last);
      last = now;
      return isUnchanged;
    })
    .toBe(true);
  return last;
}
