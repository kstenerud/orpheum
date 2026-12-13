// SPDX-License-Identifier: MPL-2.0

import {
  cueWords,
  nthLineKey,
  simpleLineKey,
  type SimpleLine,
  type SimpleLines,
} from "./subtitle-styling.ts";

/** How Simple draws a cue (D616 §3), and when it starts, in the video's time. */
export interface SimpleCue {
  readonly drawn: SimpleLine | undefined;
  readonly startTime: number;
}

/** Every cue of a text track, in the track's order: a TextTrackCueList. */
export type TrackCues = Iterable<object> & { readonly length: number };

/** A cue's key but for its place among those of the same words and length, and its start. */
function timedOf(cue: object): { readonly key: string; readonly startTime: number } | undefined {
  if (!("text" in cue) || typeof cue.text !== "string") {
    return undefined;
  }
  if (!("startTime" in cue) || !("endTime" in cue)) {
    return undefined;
  }
  const { startTime, endTime } = cue;
  if (typeof startTime !== "number" || typeof endTime !== "number") {
    return undefined;
  }
  return { key: simpleLineKey((endTime - startTime) * 100, cueWords(cue.text)), startTime };
}

/** Each cue's place among a track's cues of its words and length, counted once for a list's length. */
const placesByCues = new WeakMap<
  TrackCues,
  { readonly length: number; readonly places: Map<object, number> }
>();

/**
 * How many cues of cue's words and length come before it in cues: which of a track's lines of the
 * same key it is (`simpleLinesOf`). 0 with no cues to count in, or for a cue not among them.
 */
function placeAmong(cues: TrackCues | null | undefined, cue: object): number {
  if (cues === null || cues === undefined) {
    return 0;
  }
  let counted = placesByCues.get(cues);
  if (counted?.length !== cues.length) {
    const places = new Map<object, number>();
    const soFar = new Map<string, number>();
    for (const other of cues) {
      const key = timedOf(other)?.key;
      if (key !== undefined) {
        const place = soFar.get(key) ?? 0;
        places.set(other, place);
        soFar.set(key, place + 1);
      }
    }
    counted = { length: cues.length, places };
    placesByCues.set(cues, counted);
  }
  return counted.places.get(cue) ?? 0;
}

/**
 * How simple draws a cue (D616 §3), found by its length and words and, where several of cues have
 * the same, by its place among them: a sign set frame by frame is many cues of the same words, each
 * at its own place. drawn undefined, at the foot for its whole time, for a cue that is not listed;
 * undefined for one whose text and times the browser does not give, which is drawn so too.
 */
export function simpleLineOfCue(
  cue: object,
  simple: SimpleLines | undefined,
  cues?: TrackCues | null,
): SimpleCue | undefined {
  const timed = simple === undefined ? undefined : timedOf(cue);
  if (simple === undefined || timed === undefined) {
    return undefined;
  }
  return {
    drawn: simple.get(nthLineKey(timed.key, placeAmong(cues, cue))),
    startTime: timed.startTime,
  };
}
