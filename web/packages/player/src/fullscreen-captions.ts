// SPDX-License-Identifier: MPL-2.0

import { isInPictureInPicture } from "./hidden.ts";

/** A caption's times, in seconds of the video, as a TextTrackCue holds them. */
export interface CaptionTimes {
  startTime: number;
  endTime: number;
}

/** The text track the browser shows the captions with: a TextTrack, its cues those it loaded. */
export interface CaptionTrack {
  mode: TextTrackMode;
  readonly cues: Iterable<CaptionTimes> | null;
}

/**
 * The captions a video shows while it is in the browser's own fullscreen, where nothing the page
 * draws over it is seen (D254): the chosen track as WebVTT, which the browser draws itself. Hidden
 * out of fullscreen, where the page shows the same track, JASSUB's layer as its author styled it or,
 * for a plain one, the page's own caption (D612), which reads the hidden track's active cues. Each
 * caption is moved by the subtitle offset, later when it is positive, as the drawn layer is.
 */
export class FullscreenCaptions {
  readonly #track: CaptionTrack;
  #offsetMs: number;
  /** The offset the loaded captions are moved by now. */
  #appliedMs = 0;

  constructor(track: CaptionTrack, offsetMs: number) {
    this.#track = track;
    this.#offsetMs = offsetMs;
    // Hidden, not disabled: a disabled track's captions are never loaded, nor its cues made active.
    this.#track.mode = "hidden";
  }

  /** The browser loaded the captions, as the file has them: they are moved by the offset. */
  loaded(): void {
    this.#appliedMs = 0;
    this.#apply();
  }

  /** The video entered or left the browser's own fullscreen. */
  fullscreenChanged(isFullscreen: boolean): void {
    this.#track.mode = isFullscreen ? "showing" : "hidden";
  }

  /** Shows the captions this many milliseconds later, or earlier when negative. */
  setOffsetMs(offsetMs: number): void {
    this.#offsetMs = offsetMs;
    this.#apply();
  }

  #apply(): void {
    const cues = this.#track.cues;
    if (cues === null) {
      return;
    }
    const shiftSeconds = (this.#offsetMs - this.#appliedMs) / 1000;
    for (const cue of cues) {
      cue.startTime += shiftSeconds;
      cue.endTime += shiftSeconds;
    }
    this.#appliedMs = this.#offsetMs;
  }
}

/** What the browser's own fullscreen captions are made from: the track as WebVTT, and its name. */
export interface CaptionSource {
  readonly vttUrl: string;
  /** Its language, as BCP 47, or empty when not known. */
  readonly language: string;
  readonly label: string;
}

/**
 * Whether the browser itself draws the video, where nothing the page draws is seen: the video, not the
 * page around it, in the browser's own fullscreen, or in its picture-in-picture window.
 */
function isDrawnByTheBrowser(video: HTMLVideoElement): boolean {
  const document = video.ownerDocument;
  return document.fullscreenElement === video || isInPictureInPicture(video, document);
}

/**
 * Whether the browser has text tracks, whose active cues the page's own caption reads (D611, D612):
 * the video has text tracks and a <track> element carries one. A check of the feature, never of a
 * device's name.
 */
export function canShowCaptions(video: HTMLVideoElement): boolean {
  return "textTracks" in video && "track" in video.ownerDocument.createElement("track");
}

/**
 * Adds source to video as a text track the browser shows only while the video is in its own
 * fullscreen (D254): the fullscreen of its controls on Android and a computer, and the iPhone's
 * player, which is always fullscreen; and while it is in the browser's picture-in-picture window,
 * where the page's own caption is not seen either. Each caption is moved by offsetMs. Returns its
 * captions, the text track itself, whose active cues the page's own caption reads (D612), and how to take them
 * away.
 */
export function addFullscreenCaptions(
  video: HTMLVideoElement,
  source: CaptionSource,
  offsetMs: number,
): {
  readonly captions: FullscreenCaptions;
  readonly track: TextTrack;
  readonly remove: () => void;
} {
  const element = video.ownerDocument.createElement("track");
  element.kind = "subtitles";
  element.label = source.label;
  if (source.language !== "") {
    element.srclang = source.language;
  }
  element.src = source.vttUrl;
  video.append(element);
  const captions = new FullscreenCaptions(element.track, offsetMs);
  const onLoad = (): void => {
    captions.loaded();
  };
  const onFullscreenChange = (): void => {
    captions.fullscreenChanged(isDrawnByTheBrowser(video));
  };
  // The iPhone's player is not the page's fullscreen: it says so on the video, prefixed.
  const onIPhoneBegin = (): void => {
    captions.fullscreenChanged(true);
  };
  const onIPhoneEnd = (): void => {
    captions.fullscreenChanged(false);
  };
  element.addEventListener("load", onLoad);
  video.ownerDocument.addEventListener("fullscreenchange", onFullscreenChange);
  video.addEventListener("webkitbeginfullscreen", onIPhoneBegin);
  video.addEventListener("webkitendfullscreen", onIPhoneEnd);
  // Its picture-in-picture window is the browser's too: the page's caption stays behind on the page.
  video.addEventListener("enterpictureinpicture", onFullscreenChange);
  video.addEventListener("leavepictureinpicture", onFullscreenChange);
  video.addEventListener("webkitpresentationmodechanged", onFullscreenChange);
  captions.fullscreenChanged(isDrawnByTheBrowser(video));
  return {
    captions,
    track: element.track,
    remove: () => {
      element.removeEventListener("load", onLoad);
      video.ownerDocument.removeEventListener("fullscreenchange", onFullscreenChange);
      video.removeEventListener("webkitbeginfullscreen", onIPhoneBegin);
      video.removeEventListener("webkitendfullscreen", onIPhoneEnd);
      video.removeEventListener("enterpictureinpicture", onFullscreenChange);
      video.removeEventListener("leavepictureinpicture", onFullscreenChange);
      video.removeEventListener("webkitpresentationmodechanged", onFullscreenChange);
      element.track.mode = "disabled";
      element.remove();
    },
  };
}
