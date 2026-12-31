// SPDX-License-Identifier: MPL-2.0

import { createContext, use, useLayoutEffect, type RefObject } from "react";

import { tellFilmLength } from "./video-standing.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

// The film's length as its playback answered it (film-stage.tsx FilmAsAnswered), told to the stage's
// video before anything that draws by the video's standing reads it.

/** How long the film being played is, in milliseconds, as its playback's answer says; 0 for none. */
export const FilmLengthContext: React.Context<number> = createContext(0);

/**
 * Tells the video in videoRef the film's length as its playback answered it (tellFilmLength), before
 * anything that draws by its standing first reads it.
 */
export function useAnsweredFilmLength(videoRef: RefObject<VideoElement | null> | undefined): void {
  const durationMs = use(FilmLengthContext);
  useLayoutEffect(() => {
    const video = videoRef?.current ?? null;
    if (video !== null) {
      tellFilmLength(video, durationMs);
    }
  }, [videoRef, durationMs]);
}
