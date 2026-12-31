// SPDX-License-Identifier: MPL-2.0

import { playerSkippedEvent, skippedStretchOf, type SkippedStretch } from "@orpheum/player";
import { useEffect, useState, type RefObject } from "react";

import { useLatest } from "./latest.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

// The film's stretches its player stepped over (skipped-parts.tsx): heard from the player, and how
// long a long one's Pill shows.

/**
 * How long a long stretch's Pill shows over the film (SkippedPopUp), in ms: as long as the other
 * notes over the film that need no answer (cornerNoteShownMs), long enough to
 * read its line once. A justified constant.
 */
export const skippedShownMs = 5000;

/**
 * The stretches the player of videoRef stepped over in this viewing, in the order met: a stretch
 * that grows (chunks in a row not made) is one, at its latest length.
 */
export function useSkippedStretches(
  videoRef: RefObject<VideoElement | null>,
): readonly SkippedStretch[] {
  const [stretches, setStretches] = useState<readonly SkippedStretch[]>([]);
  useEffect(() => {
    const video = videoRef.current;
    if (video === null) {
      return undefined;
    }
    const heard = (event: Event): void => {
      const stretch = skippedStretchOf(event);
      if (stretch !== undefined) {
        setStretches((was) => [...was.filter(({ fromMs }) => fromMs !== stretch.fromMs), stretch]);
      }
    };
    video.addEventListener(playerSkippedEvent, heard);
    return () => {
      video.removeEventListener(playerSkippedEvent, heard);
    };
  }, [videoRef]);
  return stretches;
}

/** Has a long stretch's Pill gone, by onGone, skippedShownMs after it shows. */
export function useSkippedPillGoes(onGone: () => void): void {
  const onGoneRef = useLatest(onGone);
  useEffect(() => {
    const timer = setTimeout(() => {
      onGoneRef.current();
    }, skippedShownMs);
    return () => {
      clearTimeout(timer);
    };
  }, [onGoneRef]);
}
