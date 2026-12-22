// SPDX-License-Identifier: MPL-2.0

/**
 * The chunked player's bitrate controller inside hls.js (D265 §1): a subclass of hls.js's own,
 * which hands every choice to a Choosing (abr.ts) and feeds hls.js's estimator for its other
 * controllers to read.
 */

import {
  AbrController,
  ErrorDetails,
  Events,
  PlaylistLevelType,
  type Fragment,
  type FragBufferedData,
  type FragLoadedData,
  type FragLoadingData,
  type ErrorData,
  type LevelLoadedData,
} from "hls.js";
import type Hls from "hls.js";

import { Choosing } from "./abr.ts";
import { arrivalMs } from "./abr-choice.ts";
import type { ChoiceWhy, ChoosingOptions } from "./abr-options.ts";
import { nextChunkBytes, StepDown, type PictureRoom } from "./picture-room.ts";
import { cannotMakeStatus, tooEarlyStatus } from "./failure.ts";
import { rebuilt, rebuildingFrom, resumePositionOf } from "./resume-position.ts";

/** Fatal errors the player recovers from by itself, which are no failure (failOnFatal). */
const recovered = new WeakSet<object>();

/**
 * Whether a fatal error is one the player recovers from by itself: giving a quality up at a hole
 * (D266), or asking hls.js to load on after a load that failed (loadOnAfterFailures, load-again.ts).
 */
export function isRecovered(data: object): boolean {
  return recovered.has(data);
}

/** Marks a fatal error as one the player recovers from by itself (isRecovered). */
export function recoverFrom(data: object): void {
  recovered.add(data);
}

/** Whether hls.js's error is the core's 425 for a chunk, being made, which hls.js asks for again. */
export function isBeingMade(data: Pick<ErrorData, "details" | "response">): boolean {
  return data.details === ErrorDetails.FRAG_LOAD_ERROR && data.response?.code === tooEarlyStatus;
}

/**
 * Whether hls.js's error is the core's 422 for a chunk of the film's picture: one it cannot make, in
 * any quality, a fault of the file, stepped over (skip-unmade.ts).
 */
export function isNotMade(data: Pick<ErrorData, "details" | "response" | "frag">): boolean {
  return (
    data.details === ErrorDetails.FRAG_LOAD_ERROR &&
    data.response?.code === cannotMakeStatus &&
    data.frag?.type === PlaylistLevelType.MAIN
  );
}

/**
 * Whether a sound's playlist address is a track's own sound copied rather than made, as the core's
 * master playlist names it ("sound0-own/stream.m3u8").
 */
function isOwnSoundAddress(address: string): boolean {
  return /(?:^|\/)sound\d+-own\/stream\.m3u8(?:[?#]|$)/u.test(address);
}

/**
 * Whether hls.js's error is the core's 422 for a chunk of a track's own sound, copied: a copy given
 * up, which the playback started again where it is plays as the server makes it (D533 §2;
 * skip-unmade.ts's restartAtTheMadeSound).
 */
export function isOwnSoundNotMade(data: Pick<ErrorData, "details" | "response" | "frag">): boolean {
  return (
    data.details === ErrorDetails.FRAG_LOAD_ERROR &&
    data.response?.code === cannotMakeStatus &&
    data.frag?.type === PlaylistLevelType.AUDIO &&
    isOwnSoundAddress(data.frag.baseurl)
  );
}

/**
 * Keeps hls.js from changing quality at a chunk not made (isNotMade), or its sound at a chunk of its
 * own sound not made (isOwnSoundNotMade), and nothing else: its error controller has
 * chosen to try another quality, which it does after every controller has heard the error, this one
 * among the first; the action is made nothing, so the quality stays and the chunk is stepped over in
 * it. A fault of the file is no reason to step down; only the link or the device is (the owner,
 * 2026-11-03: "It should only step down when playback problems are due to bandwidth or processor
 * issues that warrant it"). hls.js's actions are const enums, which a module cannot read: 0 is
 * NetworkErrorAction.DoNothing and ErrorActionFlags.None.
 */
function keepTheQualityAtNotMade(data: ErrorData): void {
  const { errorAction } = data;
  if (errorAction !== undefined && (isNotMade(data) || isOwnSoundNotMade(data))) {
    Object.assign(errorAction, { action: 0, flags: 0, nextAutoLevel: undefined, resolved: true });
  }
}

/** Whether hls.js's error is a chunk's load failing or timing out, the core's 425 and 422 aside. */
export function isLoadFailure(data: Pick<ErrorData, "details" | "response" | "frag">): boolean {
  return (
    (data.details === ErrorDetails.FRAG_LOAD_ERROR ||
      data.details === ErrorDetails.FRAG_LOAD_TIMEOUT) &&
    !isBeingMade(data) &&
    !isNotMade(data)
  );
}

/**
 * Builds hls's video's decoding anew (recoverMediaError), and starts its loading again from positionSeconds
 * once the new media source is attached. hls.js restarts only a loader still stopped then, and a
 * chunk the detach aborted marks the picture's loader idle while detached (resetFragmentLoading, with
 * no chunk current): at 0:00 its loader then never loaded again, from where it had loaded to, the
 * video holding nothing (a Mac's Firefox giving up a film's own picture, the owner's test
 * on staging, 2026-10-18). Until it is attached, the position to resume from is positionSeconds
 * (resumePositionOf); after, hls.js seeks the video there once it has loaded there.
 */
export function loadAgainFrom(
  hls: Pick<Hls, "once" | "recoverMediaError" | "startLoad">,
  positionSeconds: number,
): void {
  rebuildingFrom(hls, positionSeconds);
  hls.once(Events.MEDIA_ATTACHED, () => {
    rebuilt(hls);
    hls.startLoad(positionSeconds);
  });
  hls.recoverMediaError();
}

/** Whether a chunk is one of picture, which alone measures the link and is chosen among. */
function isPicture(frag: Fragment): boolean {
  return frag.type === PlaylistLevelType.MAIN && frag.sn !== "initSegment";
}

/**
 * Whether hls.js's error is the browser refusing to append a chunk of picture: an append error, or
 * the one hls.js makes of it when the MediaSource has ended or the video errored
 * (MEDIA_SOURCE_REQUIRES_RESET, its frag kept), never a full buffer's nor a SourceBuffer's state
 * (QuotaExceededError, InvalidStateError), which hls.js too takes for no fault of the quality
 * (error-controller.ts, isCodecRelated). hls.js switches to another quality and rebuilds the media
 * itself, but forgets the refusal: a Fire TV stepped back up to film 219's own picture 42 s after
 * refusing it, to refuse it again (staging, 2026-12-06).
 */
export function isAppendRefused(data: Pick<ErrorData, "details" | "frag" | "error">): boolean {
  const { frag, details } = data;
  // Its init too: the stick may refuse a picture at the init that names its codec, before any chunk.
  if (frag?.type !== PlaylistLevelType.MAIN) {
    return false;
  }
  return (
    details === ErrorDetails.MEDIA_SOURCE_REQUIRES_RESET ||
    (details === ErrorDetails.BUFFER_APPEND_ERROR &&
      data.error.name !== "QuotaExceededError" &&
      data.error.name !== "InvalidStateError")
  );
}

/**
 * Each controller's listeners on hls.js, kept outside it: hls.js registers them from its own
 * constructor, before the controller's fields exist.
 */
const listenersOf = new WeakMap<
  OrpheumAbrController,
  ReturnType<OrpheumAbrController["listeners"]>
>();

/**
 * hls.js's own bitrate controller, its estimator still fed for its other controllers to read, with
 * every choice handed to a Choosing (D265), which chooses by its own estimate (D352 §2). A chunk
 * given up is aborted as hls.js's own controller does, and hls.js loads again from where it was.
 */
class OrpheumAbrController extends AbrController {
  readonly choosing: Choosing<Fragment>;
  /** Its picture buffer's room, and the step-down of a chunk that does not fit (D464); undefined for none. */
  readonly room: { readonly picture: PictureRoom; readonly step: StepDown } | undefined;
  /** Whether hls.js destroyed it: a hole's loading again, waiting on a timer, then does nothing. */
  private isDestroyed = false;

  constructor(hls: Hls, options: ChoosingOptions, room?: PictureRoom) {
    super(hls);
    this.room =
      room === undefined
        ? undefined
        : {
            picture: room,
            step: new StepDown(hls, room, {
              note: options.noteStep,
              foresee: options.foreseeStepDown,
            }),
          };
    // hls.js's own giving up of a chunk on its way is off: choosing's is the one (D265 §3, D323). It
    // timed a chunk from its first ask, so one the core answered 425 while it made it looked stalled,
    // and with little loaded ahead it switched down to the quality it reckoned would arrive in time,
    // every quality waiting as long: from the twin to 360p on a 120 Mb/s link, mid-film (the owner's
    // Firefox on the production NAS, 2026-10-20). Its check runs from its own timer, read when each chunk loads.
    Reflect.set(this, "_abandonRulesCheck", () => undefined);
    this.choosing = new Choosing<Fragment>(hls, options, {
      measureGivenUp: (durationMs, bytes) => {
        this.bwEstimator.sample(durationMs, bytes);
      },
      giveUp: (frag) => {
        frag.abortRequests();
        hls.trigger(Events.FRAG_LOAD_EMERGENCY_ABORTED, { frag, part: null, stats: frag.stats });
      },
      loadAgain: (positionSeconds) => {
        // A new MediaSource, so the browser's decoding is built anew: dropping the buffer alone
        // left Firefox on macOS stuck after that film's HEVC, every lower quality frozen too, for
        // two minutes (the owner's test, 2026-10-08).
        loadAgainFrom(hls, positionSeconds);
      },
    });
  }

  /** What it listens to: a picture chunk's loading, loading and buffering, and the quality switching. */
  listeners(): {
    readonly loading: (event: Events.FRAG_LOADING, data: FragLoadingData) => void;
    readonly loaded: (event: Events.FRAG_LOADED, data: FragLoadedData) => void;
    readonly buffered: (event: Events.FRAG_BUFFERED, data: FragBufferedData) => void;
    readonly levelLoaded: (event: Events.LEVEL_LOADED, data: LevelLoadedData) => void;
    readonly switched: () => void;
    readonly error: (event: Events.ERROR, data: ErrorData) => void;
  } {
    return {
      loading: (event, data) => {
        this.onFragLoading(event, data);
      },
      loaded: (event, data) => {
        this.onFragLoaded(event, data);
      },
      buffered: (event, data) => {
        this.onFragBuffered(event, data);
        this.#held(data.frag);
      },
      // hls.js's own: the estimate's half-lives, and a timed-out chunk's sample.
      levelLoaded: (event, data) => {
        this.onLevelLoaded(event, data);
      },
      switched: () => {
        this.choosing.switched();
      },
      error: (event, data) => {
        keepTheQualityAtNotMade(data);
        this.onError(event, data);
        this.passAHole(data);
        const { frag } = data;
        if (frag !== undefined && isPicture(frag) && isBeingMade(data)) {
          this.choosing.beingMade(frag);
        } else if (frag !== undefined && isPicture(frag) && isLoadFailure(data)) {
          this.choosing.failed(frag, data.details);
        }
        this.#refused(data);
        this.#appendRefused(data);
        if (
          data.details === ErrorDetails.BUFFER_APPEND_NO_PROGRESS &&
          frag !== undefined &&
          isPicture(frag)
        ) {
          this.choosing.notHeld(frag.level);
        }
      },
    };
  }

  /**
   * The browser refused a chunk of picture for its memory: its room is told, with the chunk's bytes
   * as loaded, else as the room counts the next (D651).
   */
  #refused(data: ErrorData): void {
    const room = this.room;
    if (
      room === undefined ||
      data.details !== ErrorDetails.BUFFER_FULL_ERROR ||
      data.sourceBufferName !== "video"
    ) {
      return;
    }
    const chunkBytes =
      data.frag?.stats.loaded ?? nextChunkBytes(this.hls, room.picture, room.step.chosen());
    room.picture.refused(chunkBytes, this.hls.mainForwardBufferInfo);
  }

  /** The browser refused to append a chunk of picture: its quality is chosen no more (isAppendRefused). */
  #appendRefused(data: ErrorData): void {
    if (data.frag !== undefined && isAppendRefused(data)) {
      this.choosing.appendRefused(data.frag.level);
    }
  }

  /** A chunk of picture buffered is held in its room, with what is loaded where it plays. */
  #held(frag: Fragment): void {
    if (this.room === undefined || !isPicture(frag) || typeof frag.sn !== "number") {
      return;
    }
    this.room.picture.buffered(
      {
        sn: frag.sn,
        level: frag.level,
        startSeconds: frag.start,
        endSeconds: frag.start + frag.duration,
        bytes: frag.stats.loaded,
      },
      this.hls.mainForwardBufferInfo,
    );
  }

  /**
   * At a hole hls.js could not step over, which it says is fatal, gives the quality up and loads
   * again below it, rather than letting the playback end (D266): the error is marked recovered, so
   * failOnFatal passes it by, and the giving up waits for hls.js to have finished with the error.
   */
  passAHole(data: ErrorData): void {
    const choosing = this.choosing;
    const media = this.hls.media;
    if (
      data.details !== ErrorDetails.BUFFER_SEEK_OVER_HOLE ||
      !data.fatal ||
      media === null ||
      !choosing.canGiveUpLoading()
    ) {
      return;
    }
    recoverFrom(data);
    const positionSeconds = resumePositionOf(this.hls);
    setTimeout(() => {
      if (this.isDestroyed) {
        return;
      }
      choosing.giveUpLoading(positionSeconds);
      this.hls.startLoad(positionSeconds);
    }, 0);
  }

  protected override registerListeners(): void {
    const { hls } = this;
    const listeners = this.listeners();
    listenersOf.set(this, listeners);
    hls.on(Events.FRAG_LOADING, listeners.loading);
    hls.on(Events.FRAG_LOADED, listeners.loaded);
    hls.on(Events.FRAG_BUFFERED, listeners.buffered);
    hls.on(Events.LEVEL_LOADED, listeners.levelLoaded);
    hls.on(Events.LEVEL_SWITCHED, listeners.switched);
    hls.on(Events.ERROR, listeners.error);
  }

  protected override unregisterListeners(): void {
    const { hls } = this;
    const listeners = listenersOf.get(this);
    if (listeners === undefined) {
      return;
    }
    hls.off(Events.FRAG_LOADING, listeners.loading);
    hls.off(Events.FRAG_LOADED, listeners.loaded);
    hls.off(Events.FRAG_BUFFERED, listeners.buffered);
    hls.off(Events.LEVEL_LOADED, listeners.levelLoaded);
    hls.off(Events.LEVEL_SWITCHED, listeners.switched);
    hls.off(Events.ERROR, listeners.error);
  }

  protected override onFragLoading(_event: Events.FRAG_LOADING, data: FragLoadingData): void {
    if (isPicture(data.frag)) {
      this.choosing.loading(data.frag);
    }
  }

  protected override onFragLoaded(event: Events.FRAG_LOADED, data: FragLoadedData): void {
    super.onFragLoaded(event, data); // its time to first byte
    if (isPicture(data.frag)) {
      this.choosing.loaded(data.frag);
    }
  }

  /**
   * A chunk of picture that measures the link is sampled over the time its bytes took to arrive
   * (arrivalMs), not hls.js's from the ask to the chunk parsed, which counts the wait for the first
   * byte as the link's.
   */
  protected override onFragBuffered(_event: Events.FRAG_BUFFERED, data: FragBufferedData): void {
    const { frag } = data;
    if (isPicture(frag) && !frag.stats.aborted && this.choosing.measures(frag)) {
      this.bwEstimator.sample(arrivalMs(frag.stats.loading), frag.stats.loaded);
    }
  }

  override get firstAutoLevel(): number {
    return this.choosing.firstLevel();
  }

  override get forcedAutoLevel(): number {
    return this.choosing.forcedLevel();
  }

  /** The choosing's quality for the next chunk, stepped down where the chunk does not fit (D464 §3). */
  override get nextAutoLevel(): number {
    const chosen = this.choosing.nextLevel();
    return this.room === undefined ? chosen : this.room.step.level(chosen);
  }

  /** A quality hls.js sets, passed to the choosing unless it is the step-down's echo. */
  override set nextAutoLevel(level: number) {
    if (this.room?.step.isEcho(level) !== true) {
      this.choosing.setLevel(level);
    }
  }

  override destroy(): void {
    this.isDestroyed = true;
    this.choosing.stop();
    super.destroy();
  }
}

/**
 * A playback's bitrate controller, made for hls.js's config, and once hls.js made it its choosing,
 * its step-down's last choice before stepping, and why it chose a quality, the step-down's where it
 * stepped down to it.
 */
export interface OrpheumAbr {
  readonly controller: typeof AbrController;
  readonly choosing: () => Choosing<Fragment> | undefined;
  readonly chosenLevel: () => number | undefined;
  readonly whyChose: (level: number) => ChoiceWhy | undefined;
}

/**
 * The bitrate controller of one chunked playback, choosing by options (D265), each chunk stepped
 * down where it does not fit in room (D464).
 */
export function orpheumAbr(options: ChoosingOptions, room?: PictureRoom): OrpheumAbr {
  let made: OrpheumAbrController | undefined;
  const madeAs = (controller: OrpheumAbrController): void => {
    made = controller;
  };
  class PlaybackAbrController extends OrpheumAbrController {
    constructor(hls: Hls) {
      super(hls, options, room);
      madeAs(this);
    }
  }
  return {
    controller: PlaybackAbrController,
    choosing: () => made?.choosing,
    chosenLevel: () => made?.room?.step.chosen(),
    whyChose: (level) => made?.room?.step.whyChose(level) ?? made?.choosing.whyChose(level),
  };
}
