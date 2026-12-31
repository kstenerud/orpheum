// SPDX-License-Identifier: MPL-2.0

/**
 * What was true of a player's page as its video paused or moved, sent with the event, which says where
 * the pause or the move came from: the page hidden or its window unfocused, the person's own gesture,
 * a media-session action (a media key, the desktop's controls), or hls.js moving the video itself
 * over a hole or a stall; and what the picture's and the sound's buffers held. Two players' 0.2 s
 * pauses and one 0.25 s jump forward were heard as hiccups, and nothing could say why (the owner,
 * 2026-10-17).
 */

import { diagnosisOf } from "./diagnosis.ts";
import type { MediaSessionAction } from "./media-session.ts";
import { bufferedTextMost, type PlayEventContext } from "./report.ts";
import type { MediaElement } from "@orpheum/sdk/media-element";

/** What hls.js moved the video over by itself: a hole in what it loaded, or a stall it nudged on. */
export type SkippedBy = NonNullable<PlayEventContext["skippedBy"]>;

/** The page a video is on, as far as an event's context reads it. */
export interface ContextPage {
  readonly visibilityState: DocumentVisibilityState;
  hasFocus(): boolean;
}

/** The context of a pause or a move of video on page, with what else is known of it. */
export function eventContextOf(
  video: Pick<MediaElement, "readyState" | "error">,
  page: ContextPage,
  known: {
    readonly isUserActive?: boolean | undefined;
    readonly mediaSessionAction?: MediaSessionAction | undefined;
    readonly skippedBy?: SkippedBy | undefined;
    /** What on the page asked the seek, as "<command>-<source>" (seekBack-media). */
    readonly soughtBy?: string | undefined;
  },
): PlayEventContext {
  const diagnosis = diagnosisOf(video);
  return {
    ...(page.visibilityState === "hidden" ? { isPageHidden: true } : {}),
    ...(page.hasFocus() ? { hasFocus: true } : {}),
    ...(known.isUserActive === true ? { isUserActive: true } : {}),
    ...(known.mediaSessionAction === undefined
      ? {}
      : { mediaSessionAction: known.mediaSessionAction }),
    ...(known.skippedBy === undefined ? {} : { skippedBy: known.skippedBy }),
    ...(known.soughtBy === undefined ? {} : { soughtBy: known.soughtBy }),
    readyState: video.readyState,
    ...(diagnosis === undefined
      ? {}
      : {
          videoBuffered: diagnosis.videoBuffered.slice(-bufferedTextMost),
          audioBuffered: diagnosis.audioBuffered.slice(-bufferedTextMost),
        }),
  };
}

/**
 * What moved the video itself, from the event it moved it by: hls.js over a hole or by a nudge, or a
 * sound switched in (seekWhereItPlays); undefined for any other.
 */
export function skippedByOf(event: Event): SkippedBy | undefined {
  const detail: unknown = event instanceof CustomEvent ? event.detail : undefined;
  return detail === "hole" || detail === "nudge" || detail === "soundSwitch" ? detail : undefined;
}
