// SPDX-License-Identifier: MPL-2.0

import type { components } from "@orpheum/sdk/gen/api";
import { useEffect, useRef, useState, type RefObject } from "react";

import { askedByOf } from "./seek-ahead.ts";
import { seekAheadOf } from "./seek-ahead-video.ts";
import { hearStanding } from "./video-standing.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

// The file's segments as the player skips them (segments.tsx): a skip's showing and its focus, and
// the commercials skipped as the film comes to them.

/** A typed range of the file playing (plans/media-segments.md), as POST /playback gives it. */
export type MediaSegment = components["schemas"]["SegmentBody"];

/**
 * How long a skip shows on its own as its segment starts, in ms, the rest of the controls hidden:
 * long enough to read and press, as Netflix's does; after it, it shows while the controls do. A
 * justified constant, the length of Up next's countdown (upNextCountdownMs) for the same reason.
 */
export const skipShownAloneMs = 10_000;

/** Whether positionMs is inside segment: from its start, to just before its end. */
export function isInside(segment: MediaSegment, positionMs: number): boolean {
  return positionMs >= segment.startMs && positionMs < segment.endMs;
}

/** The video's events at which a skip reads where the film stands. */
export const skipEvents: readonly string[] = ["loadeddata", "timeupdate", "seeked"];

/** The frames a skip waits for its convenience area to be drawn before it gives up its focus. */
const focusTriesFrames = 10;

/**
 * Focuses the skip's button in buttonRef as it shows, where nothing but the video or the page has
 * focus, so a remote's OK presses it; never from another control, so a press already on its way
 * goes where it was aimed. The overlay draws its convenience area a render after the skip tells it
 * it shows (onOffered), and a button not yet drawn takes no focus (segments.browser.test.tsx), so it
 * tries at each frame until it has focus, focus goes elsewhere, or focusTriesFrames pass.
 */
export function useFocusAsItIsDrawn(
  isShown: boolean,
  buttonRef: RefObject<HTMLButtonElement | null>,
): void {
  useEffect(() => {
    if (!isShown) {
      return undefined;
    }
    let frame = 0;
    let tries = 0;
    const tryFocus = (): void => {
      const focused = document.activeElement;
      const button = buttonRef.current;
      const isFree =
        focused === null || focused === document.body || focused instanceof HTMLVideoElement;
      if (button === null || !isFree) {
        return;
      }
      focusWithTheBrowsersRing(button);
      tries += 1;
      if (document.activeElement !== button && tries < focusTriesFrames) {
        frame = requestAnimationFrame(tryFocus);
      }
    };
    tryFocus();
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [isShown, buttonRef]);
}

/**
 * For the segment at (by its place), whether its skip was pressed, and whether it is still in its
 * first skipShownAloneMs; each segment come to starts both again.
 */
export function useSkipShowing(at: number | undefined): {
  readonly isPressed: boolean;
  readonly isAlone: boolean;
  readonly press: () => void;
} {
  const [shownAt, setShownAt] = useState(at);
  const [isPressed, setIsPressed] = useState(false);
  const [isAlone, setIsAlone] = useState(true);
  // Adjusted as it renders.
  if (shownAt !== at) {
    setShownAt(at);
    setIsPressed(false);
    setIsAlone(true);
  }
  useEffect(() => {
    if (at === undefined) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setIsAlone(false);
    }, skipShownAloneMs);
    return () => {
      clearTimeout(timer);
    };
  }, [at]);
  return {
    isPressed,
    isAlone,
    press: () => {
      setIsPressed(true);
    },
  };
}

/** Seeks the video in videoRef to the end of segment, its skip pressed. */
export function skipPast(videoRef: RefObject<VideoElement | null>, segment: MediaSegment): void {
  const video = videoRef.current;
  if (video !== null) {
    seekAheadOf(video).aim(segment.endMs, 0, askedByOf("skip", segment.type));
  }
}

/**
 * Skips each commercial among segments as video comes to it, once in the playback (D82;
 * plans/media-segments.md: a commercial skips itself): seeking back into one plays it.
 */
export function useSkippedCommercials(
  video: VideoElement | null,
  segments: readonly MediaSegment[],
): void {
  // Each commercial skipped, by where it starts: kept for the playback, whatever renders between.
  const skippedRef = useRef(new Set<number>());
  useEffect(() => {
    const commercials = segments.filter((segment) => segment.type === "commercial");
    if (video === null || commercials.length === 0) {
      return undefined;
    }
    const skipped = skippedRef.current;
    return hearStanding(video, skipEvents, (standing) => {
      const coming = commercials.find(
        (segment) => !skipped.has(segment.startMs) && isInside(segment, standing.positionMs),
      );
      if (coming !== undefined) {
        skipped.add(coming.startMs);
        seekAheadOf(video).aim(coming.endMs, 0, askedByOf("skip", "commercial"));
      }
    });
  }, [video, segments]);
}
