// SPDX-License-Identifier: MPL-2.0

import JASSUB from "jassub";

import {
  addFullscreenCaptions,
  canShowCaptions,
  type CaptionSource,
} from "./fullscreen-captions.ts";
import { drawPageCaption } from "./page-caption.ts";
import { doesStylingMatter } from "./subtitle-styling.ts";

/** A subtitle track shown over a video: drawn as its author styled it, or as the page's caption. */
export interface SubtitleLayer {
  /** Shows the subtitles this many milliseconds later, or earlier when negative. */
  readonly setOffsetMs: (offsetMs: number) => void;
  /**
   * The page's controls cover this share of the video's height from its bottom, 0 when they hide:
   * the page's own caption of a plain track stands above them (D612). JASSUB's canvas is lifted by
   * the page's own CSS, so this moves nothing it draws.
   */
  readonly setCoveredShare: (share: number) => void;
  /** Stops drawing and removes the layer. */
  readonly destroy: () => void;
}

/**
 * The time JASSUB adds to the video's before drawing, in seconds, for a subtitle offset in
 * milliseconds. Showing the subtitles later means drawing, at each moment, the one due earlier.
 */
export function jassubTimeOffset(offsetMs: number): number {
  return -offsetMs / 1000;
}

/**
 * Shows a subtitle track over video, offset by offsetMs. A plain one, whose styling and placement
 * do not matter (`doesStylingMatter`), is the page's own caption, text read from the WebVTT track's
 * active cues, wherever the browser has text tracks (D611, D612): JASSUB's canvas over the whole
 * picture drops frames on a Fire TV stick. Otherwise the ASS track, assText, is drawn with JASSUB
 * (D217 §4). The text was fetched through the SDK. Fonts come from the track's own styles and
 * JASSUB's bundled default; the page never asks the browser for its local fonts, which would
 * prompt the viewer, nor any font service.
 * Nothing the page draws is seen in the browser's own fullscreen, so the same track, captions, is
 * given to the browser to show there (D254), for either. track.captionClass is the class the
 * page's caption
 * is drawn with, which the page's own stylesheet dresses and places it by: its look is the page's.
 */
export function drawSubtitles(
  video: HTMLVideoElement,
  track: {
    readonly assText: string;
    readonly captions: CaptionSource;
    readonly captionClass: string;
  },
  offsetMs: number,
): SubtitleLayer {
  const isCaptionable = canShowCaptions(video);
  if (isCaptionable && !doesStylingMatter(track.assText)) {
    const shown = addFullscreenCaptions(video, track.captions, offsetMs);
    const caption = drawPageCaption(video, shown.track, { className: track.captionClass });
    return {
      setOffsetMs: (newOffsetMs) => {
        shown.captions.setOffsetMs(newOffsetMs);
      },
      setCoveredShare: caption.setCoveredShare,
      destroy: () => {
        caption.remove();
        shown.remove();
      },
    };
  }
  const renderer = new JASSUB({
    video,
    subContent: track.assText,
    timeOffset: jassubTimeOffset(offsetMs),
    queryFonts: false,
  });
  // A browser that shows no text track has none to show in its fullscreen either.
  const fullscreen = isCaptionable
    ? addFullscreenCaptions(video, track.captions, offsetMs)
    : undefined;
  return {
    setOffsetMs: (newOffsetMs) => {
      renderer.timeOffset = jassubTimeOffset(newOffsetMs);
      fullscreen?.captions.setOffsetMs(newOffsetMs);
      // A paused video shows no new frame, so the change is drawn now.
      void renderer.resize(true);
    },
    // Its captions show in the video's own fullscreen alone, where the page draws no controls.
    setCoveredShare: () => undefined,
    destroy: () => {
      void renderer.destroy();
      fullscreen?.remove();
    },
  };
}
