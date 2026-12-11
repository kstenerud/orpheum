// SPDX-License-Identifier: MPL-2.0

import JASSUB from "jassub";

import {
  addFullscreenCaptions,
  canShowCaptions,
  type CaptionSource,
} from "./fullscreen-captions.ts";
import { drawPageCaption } from "./page-caption.ts";
import { noteCanvasOffThePicture } from "./subtitle-canvas-box.ts";
import { doesStylingMatter, simpleLinesOf } from "./subtitle-styling.ts";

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
 * How a person chose a text subtitle track drawn (D616 §1): Automatic, the page's own caption unless
 * its styling matters (D612); Simple, always the page's own caption, lines placed by `\pos` at their
 * places (D616 §3); Full, always as its author styled it, by JASSUB.
 */
export type SubtitleStyle = "automatic" | "simple" | "full";

/**
 * Whether a track in a style is the page's own caption, not JASSUB's: never in Full; in Simple
 * wherever the browser has text tracks; in Automatic there too when its styling does not matter
 * (D611, D612). Where the browser has none, JASSUB draws every track, as before.
 */
function isPageCaption(style: SubtitleStyle, assText: string, isCaptionable: boolean): boolean {
  if (!isCaptionable || style === "full") {
    return false;
  }
  return style === "simple" || !doesStylingMatter(assText);
}

/**
 * Shows a subtitle track over video, offset by offsetMs, in the person's style (D616), Automatic
 * unless named: Full always JASSUB, Simple always the page's own caption. In Automatic a plain one, whose styling and placement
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
    /** How the person chose it drawn (D616); Automatic when not named. */
    readonly style?: SubtitleStyle | undefined;
  },
  offsetMs: number,
): SubtitleLayer {
  const isCaptionable = canShowCaptions(video);
  const style = track.style ?? "automatic";
  if (isPageCaption(style, track.assText, isCaptionable)) {
    const shown = addFullscreenCaptions(video, track.captions, offsetMs);
    const caption = drawPageCaption(video, shown.track, {
      className: track.captionClass,
      simple: style === "simple" ? simpleLinesOf(track.assText) : undefined,
    });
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
  // Its canvas standing off the picture is noted for the log, once per box (12-12 batch, item E).
  const canvas: unknown = Reflect.get(renderer, "_canvas");
  const stopNoting =
    canvas instanceof HTMLCanvasElement ? noteCanvasOffThePicture(video, canvas) : undefined;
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
      stopNoting?.();
      void renderer.destroy();
      fullscreen?.remove();
    },
  };
}
