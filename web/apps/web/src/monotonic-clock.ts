// SPDX-License-Identifier: MPL-2.0

/**
 * The device's monotonic clock, in milliseconds: what a Watch Together player keeps time by, since
 * no clock is shared (D66), a player measures its link by (D247 §1), and a hand-over counts its 30 s
 * by (D752 §12). A module of its own, so the session store reads it without the page's connection.
 */
export function monotonicMs(): number {
  return performance.now();
}
