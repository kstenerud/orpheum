// SPDX-License-Identifier: MPL-2.0

/**
 * What this device's starts needed (D631): each start's time from the page asking the core for its
 * playback to the video being able to play at its start, kept in this browser's storage past the tab
 * and the session, as the device's measure and not its account's. A Watch Together viewer's start
 * asks ahead of its playing group by it (viewersStartOf). Its seeks' times are kept alike
 * (seekNeededMemory, D802), a viewer's start waiting ahead of its group no longer than one.
 */

import { browserStorage, type StringStorage } from "./browser-storage.ts";

/** The storage key the last starts' times are kept under (client-keys.ts): whole ms, comma-separated. */
export const neededMsKey: string = "orpheum.start.neededMs";

/** The storage key the last seeks' times are kept under (client-keys.ts), as the starts' are. */
export const seekNeededMsKey: string = "orpheum.start.seekNeededMs";

/**
 * How many of the device's last starts the kept measure is the larger of (D631 §2): a start slow
 * for a passing reason counts for this many starts at most.
 */
const startsMeasuredKept: number = 2;

/** The longest start kept, in ms: a time beyond it, or below 0, is no start's, and is not read. */
export const longestStartKeptMs: number = 60_000;

/** A kept time as a start's, or undefined for one that is none. */
function startTimeOf(kept: string): number | undefined {
  if (!/^\d+$/u.test(kept)) {
    return undefined;
  }
  const ms = Number(kept);
  return ms <= longestStartKeptMs ? ms : undefined;
}

/** The starts' times a kept value says, oldest first; none where any part of it is no start's. */
function startTimesOf(kept: string | null): number[] {
  if (kept === null) {
    return [];
  }
  const times = kept.split(",").map(startTimeOf);
  const read = times.filter((ms) => ms !== undefined);
  return read.length === times.length && read.length <= startsMeasuredKept ? read : [];
}

/** This device's memory of what its last starts, or its last seeks, needed (D631 §2, D802). */
export interface StartNeededMemory {
  /** The larger of the last times, in ms; undefined where the device has measured none. */
  readonly recall: () => number | undefined;
  /** Keeps a time, in ms, the oldest kept let go of. */
  readonly keep: (ms: number) => void;
}

/** This device's memory of its starts, in storage, this browser's when not given. */
export function startNeededMemory(
  storage: () => StringStorage = browserStorage,
): StartNeededMemory {
  return neededMemory(neededMsKey, storage);
}

/**
 * This device's memory of its seeks (D802): each seek's time from its seeking to the video being
 * able to play where it went (seek-timing.ts), the larger of its last two recalled, as a start's.
 */
export function seekNeededMemory(storage: () => StringStorage = browserStorage): StartNeededMemory {
  return neededMemory(seekNeededMsKey, storage);
}

/** The memory of the times kept under key, in storage. */
function neededMemory(key: string, storage: () => StringStorage): StartNeededMemory {
  const read = (): number[] => startTimesOf(storage().getItem(key));
  return {
    recall: () => {
      const times = read();
      return times.length === 0 ? undefined : Math.max(...times);
    },
    keep: (ms) => {
      const rounded = Math.round(ms);
      if (!Number.isFinite(rounded) || rounded < 0 || rounded > longestStartKeptMs) {
        return;
      }
      const times = [...read(), rounded].slice(-startsMeasuredKept);
      storage().setItem(key, times.join(","));
    },
  };
}

/**
 * The playback whose start was kept last: a player made again for it, as a move to a lower quality
 * makes one, keeps no second time for the same start.
 */
const lastKept: { mediaToken: string | undefined } = { mediaToken: undefined };

/**
 * Keeps what the start of the playback mediaToken names needed, neededMs, once for its playback
 * (D631 §1): a person's start alone and a viewer's alike, a direct play as one on a ladder.
 */
export function keepStartNeeded(
  mediaToken: string,
  neededMs: number,
  memory: StartNeededMemory = startNeededMemory(),
): void {
  if (lastKept.mediaToken === mediaToken) {
    return;
  }
  lastKept.mediaToken = mediaToken;
  memory.keep(neededMs);
}
