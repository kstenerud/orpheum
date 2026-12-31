// SPDX-License-Identifier: MPL-2.0

/**
 * A chunk the core cannot make, stepped over: the film plays up to it and on from the chunk after,
 * the page told what was skipped (the owner, 2026-11-03: "Can it just skip automatically … If it's
 * able to skip forward, and will skip more than 15 seconds (or simply can't play any further), show
 * a pop-up dialog as well"; toolkit.md item 12).
 */

import Hls, { type ErrorData, type Fragment } from "hls.js";

import { ownPictureLevel } from "./abr-choice.ts";
import { isNotMade, isOwnSoundNotMade, loadAgainFrom, recoverFrom } from "./abr-controller.ts";
import type { GivingUpQuality } from "./decode-recovery.ts";
import { seekTo } from "./seek-to.ts";
import { resumePositionOf, type ResumingHls } from "./resume-position.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** The event a video is sent each time its player steps over chunks the core cannot make. */
export const playerSkippedEvent = "orpheumplayerskipped";

/**
 * The event a video is sent, once, when its player is refused a chunk of a track's own sound,
 * copied, as one the core cannot make: the copy was given up, and the page starts the playback again
 * where the video stands, its new playback offered the sound the server makes (D533 §2). Its detail
 * is an OwnSoundGivenUp.
 */
export const playerOwnSoundGivenUpEvent = "orpheumplayerownsoundgivenup";

/** Where the video stood when its player was refused its own sound, in ms of the film. */
export interface OwnSoundGivenUp {
  readonly positionMs: number;
}

/** The OwnSoundGivenUp an event carries, or undefined where it carries none. */
export function ownSoundGivenUpOf(event: Event): OwnSoundGivenUp | undefined {
  if (!(event instanceof CustomEvent)) {
    return undefined;
  }
  const detail: unknown = event.detail;
  if (typeof detail !== "object" || detail === null) {
    return undefined;
  }
  const { positionMs } = Object.fromEntries(Object.entries(detail));
  return typeof positionMs === "number" ? { positionMs } : undefined;
}

/**
 * A stretch of the film stepped over, from where it starts to where the film plays on, in ms of the
 * film: chunks in a row the core could not make are one stretch, sent again as it grows, its fromMs
 * the same.
 */
export interface SkippedStretch {
  readonly fromMs: number;
  readonly toMs: number;
  /**
   * Whether the film cannot go on past it: stepping over would pass skipsAtMostMs or the film's
   * end, and the playback ends (cannotMake).
   */
  readonly isWhereItStops?: boolean;
}

/**
 * The longest stretch stepped over: the owner's cap (2026-11-03, agreeing to the lead's proposal),
 * past which the playback ends as one that cannot go on. The server's start steps over no more
 * (the owner, 2026-12-07: "Stop skipping at 120s"): both are pinned to
 * internal/core/chunks/testdata/skip-unmade.json (skip-unmade-cap.test.ts).
 */
export const skipsAtMostMs = 120_000;

/**
 * How near the video's position comes to a chunk not made before it is stepped over, in seconds: a
 * video standing at the end of what is loaded stands a picture or two short of the next chunk.
 */
const arrivedWithinSeconds = 0.5;

/** What stepping over a chunk needs of a video: where it is, the film's length, and its events. */
export type SkippingVideo = Pick<
  VideoElement,
  "currentTime" | "duration" | "addEventListener" | "removeEventListener" | "dispatchEvent"
>;

/** A SkippedStretch an event carries, or undefined where it carries none. */
export function skippedStretchOf(event: Event): SkippedStretch | undefined {
  if (!(event instanceof CustomEvent)) {
    return undefined;
  }
  const detail: unknown = event.detail;
  if (typeof detail !== "object" || detail === null) {
    return undefined;
  }
  const fields = Object.fromEntries(Object.entries(detail));
  const { fromMs, toMs } = fields;
  if (typeof fromMs !== "number" || typeof toMs !== "number") {
    return undefined;
  }
  return fields["isWhereItStops"] === true
    ? { fromMs, toMs, isWhereItStops: true }
    : { fromMs, toMs };
}

/**
 * Steps over each picture chunk the core answers with 422, cannotConvert (cannotMakeStatus), at
 * once: the core cannot make it in any quality, and hls.js is kept from trying another
 * (abr-controller.ts's keepTheQualityAtNotMade), a fault of the file being no reason to step down (the owner,
 * 2026-11-03). Its loading is stopped and the error marked recovered, so failOnFatal, told after,
 * passes it by; the film plays what it has up to the chunk; there it is moved into the next chunk and
 * loaded on from there, its decoding built anew (loadAgainFrom), and the video is sent a playerSkippedEvent. A chunk after it that fails too
 * lengthens the same stretch. A stretch that would pass skipsAtMostMs, or the film's end, fails
 * (cannotMake), the video sent a playerSkippedEvent that says so (isWhereItStops). A seek of the
 * person's before the move is theirs: loading goes on from where they went. A chunk's init the core
 * answers so is no chunk to step over, and is left to hls.js (isInitsLoad). A chunk of the film's
 * own picture, copied, is not stepped over where its quality can be given up (quality): the core
 * refuses the copy's chunks at bounds its node cannot cut, and offers the twin instead, so the copy
 * is given up for it (D266), the page reopening at the twin (D323 §2), rather than stepped over chunk
 * by chunk (file 17099 on staging, 2026-11-16; D500 §2). A chunk of a track's own sound, copied,
 * that the core answers so is not stepped over either: the core gave the copy up, so the player stops
 * loading and asks the page to start the playback again where the video stands
 * (restartAtTheMadeSound), its film's sound having started 32 s late and failed at a 404 before
 * (film 20597 on staging, 2026-11-22; D533 §2). Returns the stopping.
 */
export function skipChunksNotMade(
  hls: SkippingHls,
  video: SkippingVideo,
  by: {
    readonly note: (note: string) => void;
    /** The quality to give the film's own picture up from (a chunked playback's Choosing). */
    readonly quality?: () => GivingUpQuality | undefined;
  },
): () => void {
  const { note, quality } = by;
  const skipping = new Skipping(hls, video, note);
  const restart = restartAtTheMadeSound(hls, video, note);
  const onError = (_event: unknown, data: ErrorData): void => {
    if (isOwnSoundNotMade(data)) {
      restart(data);
      return;
    }
    const { frag } = data;
    if (frag === undefined || !isNotMade(data) || isInitsLoad(data, frag)) {
      return;
    }
    const giving = quality?.();
    if (
      giving?.canGiveUpLoading() === true &&
      frag.level === hls.loadLevel && // the quality giveUpLoading gives up
      frag.level === ownPictureLevel(hls.levels)
    ) {
      recoverFrom(data);
      const positionSeconds = resumePositionOf(hls);
      note(
        `the film's own picture cannot be made at ${frag.start.toFixed(1)} s: given up for the` +
          ` quality below it, loading again from ${positionSeconds.toFixed(1)} s`,
      );
      giving.giveUpLoading(positionSeconds);
      return;
    }
    skipping.cannotMake(data, frag);
  };
  const moveIfArrived = (): void => {
    skipping.moveIfArrived();
  };
  const onSeeking = (): void => {
    skipping.seeking();
  };
  hls.on(Hls.Events.ERROR, onError);
  video.addEventListener("timeupdate", moveIfArrived);
  video.addEventListener("waiting", moveIfArrived);
  video.addEventListener("seeking", onSeeking);
  return () => {
    hls.off(Hls.Events.ERROR, onError);
    video.removeEventListener("timeupdate", moveIfArrived);
    video.removeEventListener("waiting", moveIfArrived);
    video.removeEventListener("seeking", onSeeking);
  };
}

/**
 * Answers each refusal of a chunk of a track's own sound, copied, as one the core cannot make
 * (isOwnSoundNotMade): the error marked recovered, so failOnFatal passes it by, and the loading
 * stopped, where hls.js would ask for it again; the first sends the video a playerOwnSoundGivenUpEvent
 * from where it stands, for the page to start the playback again there (D533 §2).
 */
function restartAtTheMadeSound(
  hls: Pick<Hls, "stopLoad">,
  video: Pick<SkippingVideo, "currentTime" | "dispatchEvent">,
  note: (note: string) => void,
): (data: ErrorData) => void {
  let isAsked = false;
  return (data) => {
    recoverFrom(data);
    hls.stopLoad();
    if (isAsked) {
      return;
    }
    isAsked = true;
    const positionMs = Math.round(video.currentTime * 1000);
    const chunkSeconds = data.frag?.start ?? 0;
    note(
      `the film's own sound cannot be made at ${chunkSeconds.toFixed(1)} s: the playback` +
        ` starts again at ${(positionMs / 1000).toFixed(1)} s with the sound the server makes`,
    );
    const givenUp: OwnSoundGivenUp = { positionMs };
    video.dispatchEvent(new CustomEvent(playerOwnSoundGivenUpEvent, { detail: givenUp }));
  };
}

/**
 * What stepping over a chunk needs of hls.js: its errors, its loading, and loadAgainFrom's; its
 * qualities and where it resumes, to give its own picture up.
 */
type SkippingHls = Pick<
  Hls,
  "on" | "off" | "once" | "recoverMediaError" | "startLoad" | "stopLoad" | "levels" | "loadLevel"
> &
  ResumingHls;

/**
 * Whether hls.js's error is of the load of a chunk's init rather than of the chunk: hls.js 1.7.3 says
 * an init's failure with the chunk it loaded the init for (loadInitSegmentIfNeeded), the response's
 * URL the init's (idiosyncrasies.md). Stepped over as the chunk, the init of file 17137's picture,
 * which the core refused while its chunk 0 was given up, was never asked for again, and its player
 * stood with nothing loaded (staging, 2026-11-16).
 */
function isInitsLoad(data: Pick<ErrorData, "response">, frag: Fragment): boolean {
  if (frag.sn === "initSegment") {
    return true;
  }
  const { initSegment } = frag;
  return initSegment !== null && data.response?.url === initSegment.url;
}

/** A chunk as hls.js gives it with its error: where in the film it starts, and how long it is. */
type ChunkSpan = Pick<Fragment, "start" | "duration">;

/** The stretch a playback is stepping over, and the move it waits to make (skipChunksNotMade). */
class Skipping {
  #fromSeconds: number | undefined;
  #toSeconds: number | undefined;
  #waiting: { readonly chunkStartSeconds: number; readonly toSeconds: number } | undefined;
  #isOwnMove = false;
  readonly #hls: SkippingHls;
  readonly #video: SkippingVideo;
  readonly #note: (note: string) => void;

  constructor(hls: SkippingHls, video: SkippingVideo, note: (note: string) => void) {
    this.#hls = hls;
    this.#video = video;
    this.#note = note;
  }

  /** Whether chunk starts where the stretch being stepped over ends. */
  #continuesTheStretch(chunk: ChunkSpan): boolean {
    return (
      this.#toSeconds !== undefined &&
      Math.abs(chunk.start - this.#toSeconds) < arrivedWithinSeconds
    );
  }

  /** The core cannot make chunk: it is stepped over once the film reaches it, or the film stops. */
  cannotMake(data: Pick<ErrorData, "fatal">, chunk: ChunkSpan): void {
    this.#hls.stopLoad(); // where hls.js would ask for it again

    const fromSeconds =
      this.#continuesTheStretch(chunk) && this.#fromSeconds !== undefined
        ? this.#fromSeconds
        : chunk.start;
    const toSeconds = chunk.start + chunk.duration;
    const { duration } = this.#video;
    const isPastTheEnd = Number.isFinite(duration) && toSeconds >= duration - arrivedWithinSeconds;
    if (isPastTheEnd || (toSeconds - fromSeconds) * 1000 > skipsAtMostMs) {
      this.#tell({ fromSeconds, toSeconds, isWhereItStops: true });
      // eslint-disable-next-line no-param-reassign -- so failOnFatal ends the playback, saying why
      data.fatal = true;
      return;
    }
    recoverFrom(data);
    this.#fromSeconds = fromSeconds;
    this.#waiting = { chunkStartSeconds: chunk.start, toSeconds };
    this.moveIfArrived();
  }

  /** Moves the film past the chunk not made, once it has played up to it. */
  moveIfArrived(): void {
    const waiting = this.#waiting;
    if (
      waiting === undefined ||
      this.#video.currentTime < waiting.chunkStartSeconds - arrivedWithinSeconds
    ) {
      return;
    }
    const { toSeconds } = waiting;
    this.#waiting = undefined;
    this.#toSeconds = toSeconds;
    this.#isOwnMove = true;
    // hls.js loads from where the video is, not where startLoad says, and goes back for the chunk
    // before where the next one's picture starts after the video (staging, 2026-11-03): moved first,
    // into the next chunk, loading begins past the chunk not made. It begins anew, its decoding
    // rebuilt (loadAgainFrom), once the loads the stop aborted have ended: started again at once, an
    // init the stop aborted, failing after, aborted the chunk then loading, whose next ask aborted the
    // init asked for with it, and so on, so the init never came (idiosyncrasies.md; file 17137 on
    // staging, 2026-11-16).
    const onSeconds = toSeconds + arrivedWithinSeconds;
    seekTo(this.#video, onSeconds * 1000);
    loadAgainFrom(this.#hls, onSeconds);
    this.#tell({ fromSeconds: this.#fromSeconds ?? toSeconds, toSeconds, isWhereItStops: false });
  }

  /** A seek of the person's ends the stretch, and loading goes on from where they went. */
  seeking(): void {
    if (this.#isOwnMove) {
      this.#isOwnMove = false;
      return;
    }
    this.#fromSeconds = undefined;
    this.#toSeconds = undefined;
    if (this.#waiting !== undefined) {
      this.#waiting = undefined;
      this.#hls.startLoad(this.#video.currentTime); // loading stopped at the chunk
    }
  }

  #tell(stretchSeconds: {
    readonly fromSeconds: number;
    readonly toSeconds: number;
    readonly isWhereItStops: boolean;
  }): void {
    const { fromSeconds, toSeconds, isWhereItStops } = stretchSeconds;
    const what = isWhereItStops ? "cannot step over" : "stepped over";
    this.#note(
      `${what} chunks the core cannot make, ${fromSeconds.toFixed(1)} s to ${toSeconds.toFixed(1)} s`,
    );
    const stretch: SkippedStretch = {
      fromMs: Math.round(fromSeconds * 1000),
      toMs: Math.round(toSeconds * 1000),
      ...(isWhereItStops ? { isWhereItStops } : {}),
    };
    this.#video.dispatchEvent(new CustomEvent(playerSkippedEvent, { detail: stretch }));
  }
}
