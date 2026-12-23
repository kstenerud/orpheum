// SPDX-License-Identifier: MPL-2.0

import { trustedScriptAddress } from "@orpheum/sdk-web";
import JASSUB, { type JASSUBOptions } from "jassub";
import jassubWorkerFile from "jassub/dist/worker/worker.js?worker&url";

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
  /** Stops drawing and removes the layer. */
  readonly destroy: () => void;
}

/**
 * JASSUB's worker as the page may start it: the address the build gave the bundled worker, through
 * the Trusted Types policy "jassubWorker", which gives that address and refuses any other
 * (trustedScriptAddress). Left to itself JASSUB starts its worker from a plain address, which the
 * page's content policy (`require-trusted-types-for 'script'`) notes, and once enforced refuses, so
 * no styled subtitle would draw (staging, 2026-12-12 to 12-18).
 */
export function jassubWorkerAddress(): unknown {
  return trustedScriptAddress("jassubWorker", jassubWorkerFile);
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
    /** The least room the page's caption keeps under it, in CSS px (CaptionLook's). */
    readonly leastRoomBelow?: (() => number) | undefined;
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
      leastRoomBelow: track.leastRoomBelow,
    });
    return {
      setOffsetMs: (newOffsetMs) => {
        shown.captions.setOffsetMs(newOffsetMs);
      },
      destroy: () => {
        caption.remove();
        shown.remove();
      },
    };
  }
  const options: JASSUBOptions = {
    video,
    subContent: track.assText,
    timeOffset: jassubTimeOffset(offsetMs),
    queryFonts: false,
  };
  // JASSUB's types say a string; a Worker takes the TrustedScriptURL as well, which they lack.
  Reflect.set(options, "workerUrl", jassubWorkerAddress());
  const renderer = new JASSUB(options);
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
    destroy: () => {
      stopNoting?.();
      void renderer.destroy();
      fullscreen?.remove();
    },
  };
}
