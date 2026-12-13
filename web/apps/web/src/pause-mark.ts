// SPDX-License-Identifier: MPL-2.0

import { isPausedAsAsked, startGateWaitChangedEvent } from "@orpheum/sdk";
import { useEffect, useState, type RefObject } from "react";

import type { OverlayShown } from "./player-overlay-state.ts";
import { useVideoStanding, type StandingTaken } from "./video-standing.ts";

// The pause mark over the picture (pause-mark-shown.tsx): when a pause shows it, and
// for how long (D701 §2).

/**
 * How long the pause mark shows before it fades, in ms (D701 §2): the owner's, 2026-12-13, "stays
 * 0.5s". A justified constant, the owner's to dial on a device.
 */
export const pauseMarkShownMs = 500;

/**
 * The pause mark: which pause it marks, counted, so a new pause draws it afresh and it is said again;
 * and whether it shows, or fades, its time up.
 */
export interface PauseMark {
  readonly count: number;
  readonly isShown: boolean;
}

/** Whether the film stands paused as asked (isPausedAsAsked), and whether it ran to its end. */
export interface FilmHalt {
  readonly isPaused: boolean;
  readonly hasEnded: boolean;
}

/**
 * The mark after the film's halt changed from wasPaused to halt, the overlay showing shown (D701 §2):
 * a fresh one as it pauses with all of the overlay not showing, whose Play button says it, and not
 * at its end, which the film's end answers; none as it plays, at once; else none.
 */
export function markAfter(
  last: PauseMark | undefined,
  wasPaused: boolean,
  now: FilmHalt & { readonly shown: OverlayShown },
): PauseMark | undefined {
  const isMarked = !wasPaused && now.isPaused && !now.hasEnded && now.shown !== "full";
  return isMarked ? { count: (last?.count ?? 0) + 1, isShown: true } : undefined;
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
 * remote's, a click's, a tap's or another device's: shown pauseMarkShownMs as the film pauses with
 * all of the overlay not showing (shown, read as it pauses), then fading; gone at once as it plays.
 */
export function usePauseMark(
  videoRef: RefObject<HTMLVideoElement | null>,
  shown: OverlayShown,
): PauseMark | undefined {
  const halt = useVideoStanding(videoRef, haltEvents, haltTaking);
  const [wasPaused, setWasPaused] = useState(halt.isPaused);
  const [mark, setMark] = useState<PauseMark | undefined>(undefined);
  // Answered in the render the halt changes in, so the frame that plays has no mark.
  if (wasPaused !== halt.isPaused) {
    setWasPaused(halt.isPaused);
    setMark(markAfter(mark, wasPaused, { ...halt, shown }));
  }
  const isShown = mark?.isShown === true;
  useEffect(() => {
    if (!isShown) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setMark((last) => (last === undefined ? undefined : { ...last, isShown: false }));
    }, pauseMarkShownMs);
    return () => {
      clearTimeout(timer);
    };
  }, [isShown, mark?.count]);
  return mark;
}
