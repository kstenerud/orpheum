// SPDX-License-Identifier: MPL-2.0

/**
 * A caption's times, in seconds of the video, as a TextTrackCue holds them; and, where it is a
 * VTTCue, the line it stands on, which the page's controls lift it from (D611).
 */
export interface CaptionTimes {
  startTime: number;
  endTime: number;
  line?: LineAndPositionSetting | undefined;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- VTTCue's own name
  snapToLines?: boolean | undefined;
  lineAlign?: LineAlignSetting | undefined;
  /** A VTTCue's words, a line break between its lines. */
  text?: string | undefined;
}

/** A cue's own line, kept while the page's controls lift it, to put back as they hide. */
interface OwnLine {
  readonly line: LineAndPositionSetting | undefined;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- VTTCue's own name
  readonly snapToLines: boolean | undefined;
  readonly lineAlign: LineAlignSetting | undefined;
}

/**
 * The most of the video's height a lift may raise a caption by, from the bottom: a page whose controls
 * cover more still shows the caption, at the top. A justified constant, a share of the height.
 */
const mostCoveredShare = 0.9;

/**
 * The lines a caption is taken to stand on beyond those its text has, where its height is reckoned
 * (ReckonedPlacing): room for its box's edges and for a long line the browser breaks. A justified
 * constant, in lines.
 */
const spareLines = 1;

/** The lines of a caption's text, as its author broke them. */
function linesOf(cue: CaptionTimes): number {
  return (cue.text ?? "").trim().split("\n").length;
}

/**
 * How a browser that does not put a caption's bottom edge at its line (lineAlign "end") places it,
 * as measured (idiosyncrasies.md, "No browser places a caption by its bottom edge"): Chromium puts
 * the point line% down the caption's box at line% down the video; Firefox puts the box's middle there.
 */
export type CaptionPlacing = "byOwnShare" | "byMiddle";

/** A browser's placing of a caption, and the share of the video's height one line of it takes now. */
export interface ReckonedPlacing {
  readonly placing: CaptionPlacing;
  readonly heightOfALine: () => number;
}

/**
 * The line, in hundredths of the video's height, that stands the bottom edge of a caption heightShare
 * high at bottomShare of the height, under placing.
 */
function lineWithBottomAt(
  bottomShare: number,
  heightShare: number,
  placing: CaptionPlacing,
): number {
  const bounded = Math.min(heightShare, 0.9);
  const line =
    placing === "byMiddle" ? bottomShare - bounded / 2 : (bottomShare - bounded) / (1 - bounded);
  return Math.max(0, line) * 100;
}

/** The text track the browser shows the captions with: a TextTrack, its cues those it loaded. */
export interface CaptionTrack {
  mode: TextTrackMode;
  readonly cues: Iterable<CaptionTimes> | null;
}

/**
 * When the browser shows the captions: only in the video's own fullscreen, where JASSUB's drawn layer
 * is not seen (D254), or always, for a plain subtitle JASSUB does not draw (D611).
 */
export type CaptionsShown = "inFullscreen" | "always";

/**
 * The captions a video shows while it is in the browser's own fullscreen, where the drawn layer
 * over it is not seen (D254): the chosen track as WebVTT, which the browser draws itself. Hidden out
 * of fullscreen, where the drawn layer shows the same track as its author styled it; a plain
 * subtitle, which no layer draws, shows always (D611). Each caption is moved by the subtitle offset,
 * later when it is positive, as the drawn layer is, and lifted above the page's controls while they
 * cover the video's bottom, out of fullscreen, as the page's CSS lifts the drawn layer.
 */
export class FullscreenCaptions {
  readonly #track: CaptionTrack;
  readonly #shown: CaptionsShown;
  readonly #reckoned: ReckonedPlacing | undefined;
  #offsetMs: number;
  /** The offset the loaded captions are moved by now. */
  #appliedMs = 0;
  #isFullscreen = false;
  /** The share of the video's height the page's controls cover from its bottom; 0 when none. */
  #coveredShare = 0;
  /** The lifted cues' own lines. */
  readonly #ownLines = new WeakMap<CaptionTimes, OwnLine>();

  /**
   * shown is when the browser shows them, in the video's own fullscreen alone when not given;
   * reckoned is given where the browser does not put a caption's bottom edge at its line.
   */
  constructor(
    track: CaptionTrack,
    offsetMs: number,
    how: { readonly shown?: CaptionsShown; readonly reckoned?: ReckonedPlacing | undefined } = {},
  ) {
    const { shown = "inFullscreen", reckoned } = how;
    this.#track = track;
    this.#shown = shown;
    this.#reckoned = reckoned;
    this.#offsetMs = offsetMs;
    // Hidden, not disabled: a disabled track's captions are never loaded.
    this.#track.mode = shown === "always" ? "showing" : "hidden";
  }

  /** The browser loaded the captions, as the file has them: they are moved by the offset. */
  loaded(): void {
    this.#appliedMs = 0;
    this.#apply();
    this.#place();
  }

  /** The video entered or left the browser's own fullscreen. */
  fullscreenChanged(isFullscreen: boolean): void {
    this.#isFullscreen = isFullscreen;
    this.#track.mode = isFullscreen || this.#shown === "always" ? "showing" : "hidden";
    this.#place();
  }

  /**
   * The page's controls cover this share of the video's height from its bottom, 0 when they hide:
   * each caption stands above them, out of the video's own fullscreen, where the page draws none,
   * and back on its own line as they hide (D611).
   */
  setCoveredShare(share: number): void {
    const bounded = Math.min(Math.max(share, 0), mostCoveredShare);
    if (bounded !== this.#coveredShare) {
      this.#coveredShare = bounded;
      this.#place();
    }
  }

  #place(): void {
    const cues = this.#track.cues;
    if (cues === null) {
      return;
    }
    const share = this.#isFullscreen ? 0 : this.#coveredShare;
    for (const cue of cues) {
      if (!("line" in cue)) {
        continue;
      }
      const own = this.#ownLines.get(cue);
      if (share > 0) {
        if (own === undefined) {
          this.#ownLines.set(cue, {
            line: cue.line,
            snapToLines: cue.snapToLines,
            lineAlign: cue.lineAlign,
          });
        }
        // A share of the height, its bottom edge at the controls' top.
        cue.snapToLines = false;
        const reckoned = this.#reckoned;
        cue.line =
          reckoned === undefined
            ? (1 - share) * 100
            : lineWithBottomAt(
                1 - share,
                (linesOf(cue) + spareLines) * reckoned.heightOfALine(),
                reckoned.placing,
              );
        cue.lineAlign = "end";
      } else if (own !== undefined) {
        cue.snapToLines = own.snapToLines;
        cue.line = own.line;
        cue.lineAlign = own.lineAlign;
        this.#ownLines.delete(cue);
      }
    }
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
 * The share of a caption's line in the shorter side of the video's box, as Chromium and Firefox draw
 * it: a font of a twentieth of that side, its line a quarter higher (measured on Silk, Chrome and
 * Firefox, 2026-12-03).
 */
const lineShareOfShortSide = 0.0625;

/**
 * How the browser showing video places a caption that is not put by its bottom edge; undefined where
 * it is (Safari, by the standard; not measured). No feature tells Firefox's placing, so it is named.
 */
function reckonedPlacingIn(video: HTMLVideoElement): ReckonedPlacing | undefined {
  const view = video.ownerDocument.defaultView;
  if (view === null || !("VTTCue" in view)) {
    return undefined;
  }
  const isFirefox = /\b(?:Firefox|FxiOS)\//u.test(view.navigator.userAgent);
  if (!isFirefox && "lineAlign" in view.VTTCue.prototype) {
    return undefined;
  }
  return {
    placing: isFirefox ? "byMiddle" : "byOwnShare",
    heightOfALine: () => {
      const { clientWidth, clientHeight } = video;
      return clientHeight > 0
        ? (lineShareOfShortSide * Math.min(clientWidth, clientHeight)) / clientHeight
        : lineShareOfShortSide;
    },
  };
}

/** Whether the video itself is in the browser's own fullscreen, not the page around it. */
function isVideoFullscreen(video: HTMLVideoElement): boolean {
  return video.ownerDocument.fullscreenElement === video;
}

/**
 * Whether the browser can show a text track over the video itself (D611): the video has text tracks
 * and a <track> element carries one. A check of the feature, never of a device's name.
 */
export function canShowCaptions(video: HTMLVideoElement): boolean {
  return "textTracks" in video && "track" in video.ownerDocument.createElement("track");
}

/**
 * Adds source to video as a text track the browser shows only while the video is in its own
 * fullscreen (D254): the fullscreen of its controls on Android and a computer, and the iPhone's
 * player, which is always fullscreen; or at all times, when shown says so (D611). Each caption is
 * moved by offsetMs. Returns its captions and how to take them away.
 */
export function addFullscreenCaptions(
  video: HTMLVideoElement,
  source: CaptionSource,
  how: { readonly offsetMs: number; readonly shown?: CaptionsShown },
): { readonly captions: FullscreenCaptions; readonly remove: () => void } {
  const { offsetMs, shown = "inFullscreen" } = how;
  const element = video.ownerDocument.createElement("track");
  element.kind = "subtitles";
  element.label = source.label;
  if (source.language !== "") {
    element.srclang = source.language;
  }
  element.src = source.vttUrl;
  video.append(element);
  const captions = new FullscreenCaptions(element.track, offsetMs, {
    shown,
    reckoned: reckonedPlacingIn(video),
  });
  const onLoad = (): void => {
    captions.loaded();
  };
  const onFullscreenChange = (): void => {
    captions.fullscreenChanged(isVideoFullscreen(video));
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
  captions.fullscreenChanged(isVideoFullscreen(video));
  return {
    captions,
    remove: () => {
      element.removeEventListener("load", onLoad);
      video.ownerDocument.removeEventListener("fullscreenchange", onFullscreenChange);
      video.removeEventListener("webkitbeginfullscreen", onIPhoneBegin);
      video.removeEventListener("webkitendfullscreen", onIPhoneEnd);
      element.track.mode = "disabled";
      element.remove();
    },
  };
}
