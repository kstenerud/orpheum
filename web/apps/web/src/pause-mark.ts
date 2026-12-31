// SPDX-License-Identifier: MPL-2.0

import { isPausedAsAsked } from "@orpheum/sdk/playback-interest";
import { startGateWaitChangedEvent } from "@orpheum/sdk/start-gate";
import { useState, type RefObject } from "react";

import { useVideoStanding, type StandingTaken } from "./video-standing.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

// The pause mark over the picture (pause-mark-shown.tsx): when a pause shows it, and
// for how long (D701 §2).

/**
 * The pause mark: which pause it marks, counted, so a new pause draws it afresh, its fade starting
 * again, and it is said again.
 */
export interface PauseMark {
  readonly count: number;
}

/** Whether the film stands paused as asked (isPausedAsAsked), and whether it ran to its end. */
export interface FilmHalt {
  readonly isPaused: boolean;
  readonly hasEnded: boolean;
}

/**
 * The mark after the film's halt changed from wasPaused to now (D701 §2): a fresh one as it pauses,
 * the overlay showing or not (the owner, 2026-12-13: "The pause pill should show even with the
 * overlay present"), and not at its end, which the film's end answers; none as it plays, at once.
 */
export function markAfter(
  last: PauseMark | undefined,
  wasPaused: boolean,
  now: FilmHalt,
): PauseMark | undefined {
  const isMarked = !wasPaused && now.isPaused && !now.hasEnded;
  return isMarked ? { count: (last?.count ?? 0) + 1 } : undefined;
}

/**
 * The video's events at which its halt may change: a play, a pause, its end, a failed load, and its
 * start gate's wait, while which a film meant to play is not paused as asked.
 */
const haltEvents = ["play", "pause", "ended", "error", startGateWaitChangedEvent];

/** The halt taken from the video's one reading (useVideoStanding), read at once. */
const haltTaking: StandingTaken<FilmHalt> = {
  take: (standing, video) => ({
    isPaused: standing.isPaused && isPausedAsAsked(video),
    hasEnded: standing.hasEnded,
  }),
  isSame: (one, other) => one.isPaused === other.isPaused && one.hasEnded === other.hasEnded,
  initial: { isPaused: true, hasEnded: false },
  isReadAtOnce: true,
};

/**
 * The pause mark over the video in videoRef (D701 §2), however the pause was made, a key's, a
 * remote's, a click's, a tap's or another device's: there from the pause, its view fading it from
 * the first moment (pause-mark-shown.css); gone at once as it plays.
 */
export function usePauseMark(videoRef: RefObject<VideoElement | null>): PauseMark | undefined {
  const halt = useVideoStanding(videoRef, haltEvents, haltTaking);
  const [wasPaused, setWasPaused] = useState(halt.isPaused);
  const [mark, setMark] = useState<PauseMark | undefined>(undefined);
  // Answered in the render the halt changes in, so the frame that plays has no mark.
  if (wasPaused !== halt.isPaused) {
    setWasPaused(halt.isPaused);
    setMark(markAfter(mark, wasPaused, halt));
  }
  return mark;
}
