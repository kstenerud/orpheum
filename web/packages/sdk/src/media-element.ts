// SPDX-License-Identifier: MPL-2.0

/**
 * The SDK's own shape of a page's video or audio element: the members its players, Watch Together
 * and the web app's playback behaviour read and call. A browser's HTMLMediaElement has them all, so
 * a page hands its element in as it is; a native client hands in its own engine with the same
 * members. The SDK names no DOM type (README.md); outside the web's adapters, nothing that plays a
 * film names one either (D895 §1, the client audit's recommendation (a)).
 */

/**
 * How much of its film an element holds, as its readyState tells it: HTML's own values, which a
 * native engine reports the same way. A page's HTMLMediaElement.HAVE_* names them too, but a plain
 * page (a test's, a worker's) may not define them, and a native engine has no such global.
 */
export const HAVE_NOTHING = 0;
/** Its duration and picture size are known, but no frame at the position. */
export const HAVE_METADATA = 1;
/** The frame at the position, but none after it. */
export const HAVE_CURRENT_DATA = 2;
/** Enough past the position to play on a little. */
export const HAVE_FUTURE_DATA = 3;
/** Enough to play on to the end at the rate it loads. */
export const HAVE_ENOUGH_DATA = 4;

/** The parts of a film an element has loaded, as its buffered tells them. */
export interface MediaRanges {
  readonly length: number;
  start(index: number): number;
  end(index: number): number;
}

/** An element's error, as HTML's MediaError tells it: its code (1 aborted to 4 not supported). */
export interface MediaFault {
  readonly code: number;
  readonly message: string;
}

/** The frames a video has shown and dropped since its source began. */
export interface MediaFramesCount {
  readonly totalVideoFrames: number;
  readonly droppedVideoFrames: number;
}

/**
 * A frame the engine presented, as a browser's requestVideoFrameCallback tells it: its times on the
 * page's monotonic clock, in ms, and its own in the film, in seconds.
 */
export interface PresentedFrame {
  /** When the frame was handed to the compositor. */
  readonly presentationTime: number;
  /** When it is expected on screen; where an engine cannot say, presentationTime. */
  readonly expectedDisplayTime: number;
  /** The frame's own time in the film. */
  readonly mediaTime: number;
  /** How many frames were presented since the source began, where the engine counts them. */
  readonly presentedFrames?: number;
}

/** A video or audio element, as the SDK uses one. */
export interface MediaElement {
  /* eslint-disable @typescript-eslint/naming-convention -- HTMLMediaElement's own names, which this stands in for */
  currentTime: number;
  muted: boolean;
  autoplay: boolean;
  playbackRate: number;
  preservesPitch: boolean;
  volume: number;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly seeking: boolean;
  /* eslint-enable @typescript-eslint/naming-convention -- the rest follow the convention */
  readonly readyState: number;
  readonly networkState: number;
  readonly buffered: MediaRanges;
  readonly duration: number;
  readonly error: MediaFault | null;
  play(): Promise<void>;
  pause(): void;
  addEventListener(
    type: string,
    listener: (event: Event) => void,
    options?: AddEventListenerOptions | boolean,
  ): void;
  removeEventListener(
    type: string,
    listener: (event: Event) => void,
    options?: EventListenerOptions | boolean,
  ): void;
  dispatchEvent(event: Event): boolean;
}

/**
 * A video, as the player and the web app's playback behaviour use one: the engine a film plays in.
 * A browser's HTMLVideoElement is one as it is; a native client's player supplies the same members.
 * What only a page's element can do (hls.js's attachment, AirPlay's source, fullscreen, picture in
 * picture, captions drawn over it) stays in the web's adapters, which take the element itself.
 */
export interface VideoElement extends MediaElement {
  /** The picture's own size, 0 by 0 before its first frame is known. */
  readonly videoWidth: number;
  readonly videoHeight: number;
  /** Where the engine counts the frames it shows; none where it does not. */
  readonly getVideoPlaybackQuality?: (() => MediaFramesCount) | undefined;
  /**
   * Asks to be told of the next frame the engine presents, and returns the ask's handle; none where
   * the engine does not tell of its frames (an older browser, a native engine that cannot), so a
   * caller feature-detects it and does without. Called as the video's method, never detached.
   */
  readonly requestVideoFrameCallback?:
    ((callback: (nowMs: number, frame: PresentedFrame) => void) => number) | undefined;
  /** Takes back an ask requestVideoFrameCallback's handle names; present wherever that is. */
  readonly cancelVideoFrameCallback?: ((handle: number) => void) | undefined;
  /**
   * The bytes of sound the engine has decoded since its source began; none where it does not count
   * them (only Chromium's engine does), so a caller feature-detects it and does without (D898 §1).
   */
  readonly webkitAudioDecodedByteCount?: number | undefined;
}
