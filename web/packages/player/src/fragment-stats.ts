// SPDX-License-Identifier: MPL-2.0

import { LoadStats, type LoaderStats } from "hls.js";

/**
 * A loader's stats as a fragment's, which hls.js's fragment loader makes them as it begins a load.
 * hls.js types a loader's stats as the LoaderStats interface and a fragment's as its LoadStats
 * class; every loader a playback has makes its stats by that class (hls.js's own, fetch-loader.ts,
 * freshStats), so stats made otherwise is a loader's mistake, and fails here.
 */
export function fragmentStatsOf(stats: LoaderStats): LoadStats {
  if (!(stats instanceof LoadStats)) {
    throw new TypeError("a loader's stats were not made by hls.js's LoadStats");
  }
  return stats;
}
