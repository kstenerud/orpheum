// SPDX-License-Identifier: MPL-2.0

import type { TrackCues } from "./simple-cue.ts";
import { earliest } from "./video-time-wait.ts";

/**
 * A text track's list of cues, as a `TextTrackCueList` has them: in the order of their starts, the
 * longer first of two that start together (the WebVTT standard's order), each by its index.
 */
export type CueList = TrackCues & Readonly<Record<number, object | undefined>>;

/** A cue's start in the video's time; never, for one that has none. */
function startOf(cue: object | undefined): number {
  return cue !== undefined && "startTime" in cue && typeof cue.startTime === "number"
    ? cue.startTime
    : Number.POSITIVE_INFINITY;
}

/** A cue's end in the video's time; already, for one that has none. */
function endOf(cue: object): number {
  return "endTime" in cue && typeof cue.endTime === "number"
    ? cue.endTime
    : Number.NEGATIVE_INFINITY;
}

/** The longest cue of each list seen, by the list's length when it was measured. */
const longestByList = new WeakMap<
  CueList,
  { readonly length: number; readonly longestSeconds: number }
>();

/**
 * How long the longest of cues is, in seconds: how far before a time a cue can start and still be
 * due at it. Measured once per list and length: a list grows as its cues load, and the offset
 * (`FullscreenCaptions`) moves every cue alike, which leaves each one's length as it was.
 */
function longestOf(cues: CueList): number {
  const known = longestByList.get(cues);
  if (known?.length === cues.length) {
    return known.longestSeconds;
  }
  let longestSeconds = 0;
  for (const cue of cues) {
    const length = endOf(cue) - startOf(cue);
    if (Number.isFinite(length)) {
      longestSeconds = Math.max(longestSeconds, length);
    }
  }
  longestByList.set(cues, { length: cues.length, longestSeconds });
  return longestSeconds;
}

/** The index of the first of cues that starts after now, by halves: every cue before it has started. */
function firstAfter(cues: CueList, now: number): number {
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (startOf(cues[middle]) <= now) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

/** The cues of a track due at a time, and the next time one is due or ends. */
export interface DueCues {
  /** Each due, in the track's order. */
  readonly cues: readonly object[];
  /** The next start of a cue not yet due, or end of one due; undefined for none. */
  readonly nextChange: number | undefined;
}

/**
 * The cues of a track's list, cues, due at the video's time now (D708 §2): each that has started and
 * not ended (`startTime <= now < endTime`), in the track's order, read by the caption itself and not
 * from the cues the browser calls active, which follow a `currentTime` that can stand and jump (D706
 * §5). The list is in the order of the cues' starts, so the cues started by now are found by halves,
 * and only those started within the longest cue's length of now are looked at, not the whole list at
 * every draw.
 */
export function dueCuesOf(cues: CueList | null | undefined, now: number): DueCues {
  if (cues === null || cues === undefined) {
    return { cues: [], nextChange: undefined };
  }
  const after = firstAfter(cues, now);
  const next = startOf(cues[after]);
  let nextChange = Number.isFinite(next) ? next : undefined;
  const earliestDue = now - longestOf(cues);
  const due: object[] = [];
  for (let index = after - 1; index >= 0 && startOf(cues[index]) >= earliestDue; index -= 1) {
    const cue = cues[index];
    if (cue !== undefined && now < endOf(cue)) {
      due.push(cue);
      nextChange = earliest(nextChange, endOf(cue));
    }
  }
  return { cues: due.reverse(), nextChange };
}
