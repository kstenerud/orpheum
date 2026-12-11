// SPDX-License-Identifier: MPL-2.0

/**
 * A decoding error is recovered once before it fails the playback, as hls.js's own guide asks
 * (docs/API.md, "Fatal Error Recovery"): `hls.recoverMediaError()` once the media element errors,
 * gated so a repeat soon after is not retried forever. Its sample code also offers
 * `hls.swapAudioCodec()` first for devices that mishandle HE-AAC and AAC, but v1.7.3's guide (the
 * version in web/node_modules/hls.js) now says that "should no longer be required and is not
 * recommended", so it is left out here. A second decoding error soon after the first gives the
 * quality loading up as one the device cannot play (D266), where a lower one is there to load, and
 * fails the playback at the lowest: a TCL TV's browser (TV Bro) said it played HEVC, and failed to
 * decode the film's own HEVC picture at every rebuild, so each such playback failed while the H.264
 * qualities below it were there (idiosyncrasies.md, "A TCL TV in TV Bro says it plays HEVC and fails
 * to decode it"; the owner's test, staging, 2026-11-06). MUX_ERROR is left to fail as today too: the
 * guide's own sample code has no case for it, only MEDIA_ERROR, so it falls to "cannot recover" there
 * as here.
 *
 * A decoding error has two sources, one count: hls.js's fatal MEDIA_ERROR, and, in a chunked
 * playback, the video's own error of code 3, which hls.js only logs (buffer-controller.ts,
 * _onMediaError) and makes one of its own of only at the next append: with the buffer full, nothing
 * was appended, the video paused by itself and stood 17 s, until a press and the standstill gave the
 * picture up (file 59121, its own picture coded as fields from 15 s, Chrome on a Mac; staging,
 * 2026-12-11). The owner chose, for a ladder quality, to recover once, then give up (2026-12-11).
 */

import Hls, { type ErrorData } from "hls.js";

import { startGateOf } from "@orpheum/sdk";

import { ownPictureLevel } from "./abr-choice.ts";
import { isRecovered, loadAgainFrom, recoverFrom } from "./abr-controller.ts";
import { hlsFailureText } from "./diagnosis.ts";
import { resumePositionOf, type ResumingHls } from "./resume-position.ts";
import { watchPersonsPause } from "./watch-persons-pause.ts";

/**
 * How long after recovering from a decoding error the playback must go on before another is
 * recovered rather than failed, in ms. hls.js's own sample code instead gates on wall time alone
 * since the last attempt, 5 s, which would let a decoder stuck in the same fault retry forever at a
 * steady pace; this window is long enough that a rebuilt decoding pipeline has actually loaded and
 * played several chunks cleanly before it is trusted again, so a second decoding error inside
 * it is taken for the same fault surfacing again, not a new one, and failed; short enough that a
 * later, unrelated decoding fault deep in a multi-hour film is not left to fail outright for the
 * rest of the playback. Half a minute of play.
 */
export const decodingRecoveryWindowMs = 30_000;

/**
 * What recovering from a decoding error needs of hls.js: its errors, loadAgainFrom's, and the
 * qualities playing and loading, which say whether a video's error is of the film's own picture.
 */
export type RecoveringFromDecoding = Pick<
  Hls,
  | "on"
  | "off"
  | "once"
  | "recoverMediaError"
  | "startLoad"
  | "levels"
  | "currentLevel"
  | "loadLevel"
> &
  ResumingHls;

/** The quality a decoding error a rebuild did not mend gives up: the playback's Choosing (abr.ts). */
export interface GivingUpQuality {
  /** Whether the quality loading can be given up, a lower one there to load. */
  readonly canGiveUpLoading: () => boolean;
  /** Gives the quality loading up as unplayable here, loading again from positionS below it. */
  readonly giveUpLoading: (positionS: number) => void;
}

/** What recovering tells and asks, beside hls.js (recoverFromDecodingErrors). */
export interface RecoveringBy {
  readonly note: (note: string) => void;
  readonly carrierOf?: (url: string) => string;
  /** The quality to give up at a second decoding error (a chunked playback's); none for a prepared copy's. */
  readonly quality?: () => GivingUpQuality | undefined;
  /** The page's clock, ms; performance.now's, as the recovery window is timed by it. */
  readonly nowMs?: () => number;
  /**
   * The video, a chunked playback's: its own decoding error is heard too, and it plays on after a
   * rebuild where the person had it playing. None for a prepared copy's.
   */
  readonly video?: HTMLVideoElement;
}

/** MediaError.MEDIA_ERR_DECODE: the browser could not decode what it was given. */
const mediaErrorDecode = 3;

/**
 * One playback's decoding errors, from either source, counted in one recovery window: the first is
 * recovered, hls.js's decoding built anew from where the playback resumes (resumePositionOf;
 * loadAgainFrom, which also recovers a hole it cannot step over, D266); a second within
 * decodingRecoveryWindowMs gives the quality loading up (quality, D266) where it can be, the lower
 * quality then having a recovery of its own; otherwise it is not recovered again, and fails as today.
 * A fault both sources tell, the video still in the error taken, counts once. Each attempt and its
 * outcome is noted, with what failed and what carried it, for the core's log.
 */
class DecodingRecovery {
  readonly #hls: RecoveringFromDecoding;
  readonly #by: RecoveringBy;
  readonly #pause: ReturnType<typeof watchPersonsPause> | undefined;
  #recoveredAtMs: number | undefined;
  /** The video's error the last fault taken was, so the other source's telling of it counts once. */
  #taken: MediaError | null = null;

  constructor(hls: RecoveringFromDecoding, by: RecoveringBy) {
    this.#hls = hls;
    this.#by = by;
    // Paused at first: a video that never played is not played on.
    this.#pause = by.video === undefined ? undefined : watchPersonsPause(by.video, true);
  }

  /**
   * hls.js's fatal MEDIA_ERROR, never its MUX_ERROR, taken where nothing else recovered it
   * (isRecovered) and marked recovered when taken, so failOnFatal, told after, passes it by.
   */
  readonly hlsError = (_event: unknown, data: ErrorData): void => {
    if (!data.fatal || data.type !== Hls.ErrorTypes.MEDIA_ERROR || isRecovered(data)) {
      return;
    }
    const error = this.#by.video?.error ?? null;
    const what = hlsFailureText(data, this.#by.carrierOf);
    if (error !== null && error === this.#taken) {
      recoverFrom(data);
      this.#by.note(`a decoding error the video's error was taken for already: ${what}`);
      return;
    }
    this.#take(what, () => {
      recoverFrom(data);
      this.#taken = error;
    });
  };

  /**
   * The video's decoding error (MediaError code 3). The film's own picture, the quality both playing
   * and loading, is given up at once, through the standstill's own give-up, from where the video
   * stands (the third way it is found unplayable, after a refused append and a standstill); a ladder
   * quality's is recovered once, then given up, as hls.js's.
   */
  readonly videoError = (): void => {
    const error = this.#by.video?.error ?? null;
    if (error?.code !== mediaErrorDecode || error === this.#taken) {
      return;
    }
    if (this.#isOwnPicture()) {
      const quality = this.#by.quality?.();
      if (quality?.canGiveUpLoading() === true) {
        this.#taken = error;
        quality.giveUpLoading(resumePositionOf(this.#hls));
      }
      return;
    }
    this.#take(`the video's error ${String(error.code)}: ${error.message}`, () => {
      this.#taken = error;
    });
  };

  /** Whether the quality both playing and loading is the film's own picture. */
  #isOwnPicture(): boolean {
    const hls = this.#hls;
    const own = ownPictureLevel(hls.levels);
    return hls.currentLevel === own && hls.loadLevel === own;
  }

  stop(): void {
    this.#pause?.stop();
  }

  /** Recovers a decoding error, or gives its quality up at a second in the window; mark when taken. */
  #take(what: string, mark: () => void): void {
    const now = (this.#by.nowMs ?? (() => performance.now()))();
    const lastMs = this.#recoveredAtMs;
    if (lastMs !== undefined && now - lastMs < decodingRecoveryWindowMs) {
      const quality = this.#by.quality?.();
      if (quality?.canGiveUpLoading() !== true) {
        this.#by.note(
          `a decoding error ${String(now - lastMs)} ms after the last recovered is not` +
            ` recovered again: ${what}`,
        );
        return; // fails as today: left unrecovered for failOnFatal
      }
      mark();
      this.#recoveredAtMs = undefined;
      const positionS = resumePositionOf(this.#hls);
      this.#by.note(
        `a decoding error ${String(now - lastMs)} ms after the last recovered gives` +
          ` its quality up as unplayable here, loading again below it from` +
          ` ${positionS.toFixed(1)} s: ${what}`,
      );
      this.#playOnOnceRebuilt();
      quality.giveUpLoading(positionS);
      return;
    }
    mark();
    this.#recoveredAtMs = now;
    const positionS = resumePositionOf(this.#hls);
    this.#by.note(
      `a decoding error is recovered, loading again from ${positionS.toFixed(1)} s: ${what}`,
    );
    this.#playOnOnceRebuilt();
    loadAgainFrom(this.#hls, positionS);
  }

  /**
   * Plays the video on, through its start gate, once its rebuilt media is attached, where the person
   * had it playing: a rebuild's new media source leaves it paused (the load algorithm, in Chrome and
   * Firefox alike, with no pause event), and the browser paused it at its own error besides.
   */
  #playOnOnceRebuilt(): void {
    const video = this.#by.video;
    const pause = this.#pause;
    if (video === undefined || pause === undefined) {
      return;
    }
    this.#hls.once(Hls.Events.MEDIA_ATTACHED, () => {
      if (!pause.isPaused() && !video.ended) {
        startGateOf(video).play(() => {
          video.play().catch(() => undefined);
        });
      }
    });
  }
}

/**
 * Recovers once from a decoding error, hls.js's fatal MEDIA_ERROR or, where by.video is given, the
 * video's own, giving its quality up at a second within the window (DecodingRecovery). Returns the
 * stopping.
 */
export function recoverFromDecodingErrors(
  hls: RecoveringFromDecoding,
  by: RecoveringBy,
): () => void {
  const recovery = new DecodingRecovery(hls, by);
  hls.on(Hls.Events.ERROR, recovery.hlsError);
  by.video?.addEventListener("error", recovery.videoError);
  return () => {
    hls.off(Hls.Events.ERROR, recovery.hlsError);
    by.video?.removeEventListener("error", recovery.videoError);
    recovery.stop();
  };
}
