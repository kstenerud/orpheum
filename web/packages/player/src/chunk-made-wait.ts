// SPDX-License-Identifier: MPL-2.0

/**
 * A chunk the core answered 425, being made, waited for on a request of its own and asked for again
 * as soon as that request answers (D625 §2). The core answers a chunk's GET at once, 425 where its
 * node is still making it (D250 §5), and a quarter second after each 425 hls.js asked again (D623 §1),
 * up to a quarter second after the chunk was made. Now, beside the 425, the player waits on a HEAD of
 * the chunk, which the core holds until the chunk is made, for up to 30 s (headChunkFile), and has
 * hls.js ask again at its answer. The wait goes apart from hls.js's loader, so hls.js never times it
 * as the chunk's download, which took a link of megabits for one of kilobits (D250 §5): its load and
 * its bandwidth estimate see only the 425 and the GET that brings the chunk, as before.
 *
 * hls.js has no way to be told to ask again now. Its stream controllers time an ask again by their
 * retryDate, which this sets: past the wait's longest at its start, so the wait, not a timer, says
 * when; to now at its answer. A wait that fails, or outlasts chunkMadeWaitAtMostMs, falls back to
 * asking every quarter second, as before, for the rest of that chunk's wait. A wait ends, its request
 * aborted, when hls.js stops waiting to ask for its chunk again: a seek, a change of quality or of
 * sound, a stop, or hls.js destroyed.
 */

import Hls, { AudioStreamController, ErrorDetails } from "hls.js";
import type { ErrorData, Fragment, HlsConfig, PlaylistLevelType } from "hls.js";

import { chunkMade, type ChunkMade } from "@orpheum/sdk/chunk-made";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import {
  beingMadeRetry,
  chunkAskAgainFirstMs,
  chunkBeingMadeWaitMs,
  chunkFirstByteWaitMs,
} from "./chunk-load-policy.ts";
import { tooEarlyStatus } from "./failure.ts";

/** Waits on the core for the chunk at url being made, until signal ends the wait (chunkMade). */
export type WaitForMade = (url: string, signal: AbortSignal) => Promise<ChunkMade>;

/**
 * How long a wait for a chunk being made is waited on before hls.js asks for the chunk again itself:
 * the core holds it for 30 s at most (chunkHoldLongest), as long as a chunk's first byte is waited for
 * (chunkFirstByteWaitMs), and answers 425 then; five seconds more is its answer's way over a slow
 * link. Under WebRTC a request silent for 40 s fails (silentAtMostMs), after this.
 */
export const chunkMadeWaitAtMostMs: number = chunkFirstByteWaitMs + 5000;

/** hls.js's state of a stream controller waiting to ask for its chunk again. */
const waitingToAskAgain = "FRAG_LOADING_WAITING_RETRY";

/** What of a stream controller the waits read and set, which hls.js keeps protected. */
interface WaitedController {
  /** The chunk it loads, or waits to ask for again; null with none. */
  readonly fragCurrent: () => Fragment | null;
  /** Whether it waits to ask for its chunk again. */
  readonly isWaitingToAskAgain: () => boolean;
  /** Has it ask for its chunk again at askMonoMs, on hls.js's clock, performance.now's; now where 0. */
  readonly askAgainAt: (askMonoMs: number) => void;
}

/** A wait for a chunk being made, on its way. */
interface Waiting {
  readonly frag: Fragment;
  readonly ending: AbortController;
  /** When, on hls.js's clock, it is given up and the chunk asked for every quarter second. */
  readonly outlastsMonoMs: number;
}

/** Whether hls.js's error is the core's 425 for a chunk's load: being made. */
function isBeingMade(data: ErrorData): boolean {
  return data.details === ErrorDetails.FRAG_LOAD_ERROR && data.response?.code === tooEarlyStatus;
}

/** The waits of one stream controller for the chunks the core makes, one at a time. */
class MadeWaits {
  readonly #waitForMade: WaitForMade;
  readonly #controller: WaitedController;
  #waiting: Waiting | undefined;
  /** The chunk last answered 425, and when it first was in a row, for chunkBeingMadeWaitMs. */
  #beingMade: { readonly frag: Fragment; readonly sinceMs: number } | undefined;
  /** The chunk whose wait failed or outlasted its time: asked for every quarter second from then. */
  #fellBack: Fragment | undefined;

  constructor(waitForMade: WaitForMade, controller: WaitedController) {
    this.#waitForMade = waitForMade;
    this.#controller = controller;
  }

  /**
   * Before hls.js's stream controller reads its error: a chunk the core has been making for
   * chunkBeingMadeWaitMs since its first 425 in a row is given up, as hls.js gives up one asked for
   * again beingMadeRetry's times, its waits no longer counting a quarter second each.
   */
  beforeError(data: ErrorData): void {
    const { frag, errorAction } = data;
    if (!isBeingMade(data) || frag === undefined) {
      return;
    }
    const nowMonoMs = performance.now();
    if (this.#beingMade?.frag !== frag) {
      this.#beingMade = { frag, sinceMs: nowMonoMs };
    }
    if (nowMonoMs - this.#beingMade.sinceMs >= chunkBeingMadeWaitMs && errorAction?.retryConfig) {
      errorAction.retryConfig = { ...beingMadeRetry, maxNumRetry: 0 };
    }
  }

  /**
   * After hls.js's stream controller read its error: where it waits to ask again for a chunk the core
   * answered 425, the chunk is waited for, and asked for again at the wait's answer.
   */
  afterError(data: ErrorData): void {
    const { frag } = data;
    if (
      !isBeingMade(data) ||
      frag === undefined ||
      frag !== this.#controller.fragCurrent() ||
      !this.#controller.isWaitingToAskAgain() ||
      frag === this.#fellBack
    ) {
      return;
    }
    this.end();
    const url = frag.url;
    const waiting = {
      frag,
      ending: new AbortController(),
      outlastsMonoMs: performance.now() + chunkMadeWaitAtMostMs,
    };
    this.#waiting = waiting;
    this.#controller.askAgainAt(waiting.outlastsMonoMs);
    this.#waitForMade(url, waiting.ending.signal).then(
      () => {
        this.#answered(waiting, 0); // made, or still not after the core's hold: asked again now
      },
      () => {
        // Failed, not ended: asked for every quarter second from now (D623 §1).
        if (this.#waiting === waiting) {
          this.#fellBack = waiting.frag;
        }
        this.#answered(waiting, performance.now() + chunkAskAgainFirstMs);
      },
    );
  }

  /**
   * Before each of hls.js's ticks: a wait whose chunk hls.js no longer waits to ask for again ends,
   * and one that outlasted its time falls back to asking every quarter second.
   */
  tick(): void {
    const current = this.#controller.fragCurrent();
    if (this.#beingMade !== undefined && this.#beingMade.frag !== current) {
      this.#beingMade = undefined; // its 425s in a row ended: it came, or hls.js moved on
    }
    if (this.#fellBack !== current) {
      this.#fellBack = undefined;
    }
    const waiting = this.#waiting;
    if (waiting === undefined) {
      return;
    }
    if (
      waiting.frag !== this.#controller.fragCurrent() ||
      !this.#controller.isWaitingToAskAgain()
    ) {
      this.end();
    } else if (performance.now() >= waiting.outlastsMonoMs) {
      this.#fellBack = waiting.frag;
      this.end(); // hls.js asks again on this tick, at the time the wait set
    }
  }

  /** The player sought: a wait ends, and its chunk, where hls.js still waits for it, is asked now. */
  sought(): void {
    if (this.#waiting !== undefined) {
      this.end();
      if (this.#controller.isWaitingToAskAgain()) {
        this.#controller.askAgainAt(0);
      }
    }
  }

  /** Ends the wait on its way, its request aborted: hls.js no longer waits for its chunk. */
  end(): void {
    const waiting = this.#waiting;
    this.#waiting = undefined;
    waiting?.ending.abort();
  }

  /** waiting answered: where it is still the wait and hls.js still waits for its chunk, ask at askMonoMs. */
  #answered(waiting: Waiting, askMonoMs: number): void {
    if (this.#waiting !== waiting) {
      return; // ended before its answer
    }
    this.#waiting = undefined;
    if (waiting.frag === this.#controller.fragCurrent() && this.#controller.isWaitingToAskAgain()) {
      this.#controller.askAgainAt(askMonoMs);
    }
  }
}

/** hls.js's stream controller for the picture's chunks, waiting for each the core makes (MadeWaits). */
class PictureController extends Hls.DefaultConfig.streamController {
  readonly #waits: MadeWaits;

  constructor(
    waitForMade: WaitForMade,
    ...hlsParts: ConstructorParameters<typeof Hls.DefaultConfig.streamController>
  ) {
    super(...hlsParts);
    this.#waits = new MadeWaits(waitForMade, {
      fragCurrent: () => this.fragCurrent,
      isWaitingToAskAgain: () => this.state === waitingToAskAgain,
      askAgainAt: (askMonoMs) => {
        this.retryDate = askMonoMs;
        this.tickImmediate();
      },
    });
    const seeking = this.onMediaSeeking;
    this.onMediaSeeking = () => {
      seeking();
      this.#waits.sought();
    };
  }

  protected override onFragmentOrKeyLoadError(type: PlaylistLevelType, data: ErrorData): void {
    this.#waits.beforeError(data);
    super.onFragmentOrKeyLoadError(type, data);
    this.#waits.afterError(data);
  }

  protected override doTick(): void {
    this.#waits.tick();
    super.doTick();
  }

  protected override abortCurrentFrag(): void {
    this.#waits.end();
    super.abortCurrentFrag();
  }

  override stopLoad(): void {
    this.#waits.end();
    super.stopLoad();
  }
}

/** hls.js's stream controller for the sound's chunks, waiting for each the core makes (MadeWaits). */
class SoundController extends AudioStreamController {
  readonly #waits: MadeWaits;

  constructor(
    waitForMade: WaitForMade,
    ...hlsParts: ConstructorParameters<typeof AudioStreamController>
  ) {
    super(...hlsParts);
    this.#waits = new MadeWaits(waitForMade, {
      fragCurrent: () => this.fragCurrent,
      isWaitingToAskAgain: () => this.state === waitingToAskAgain,
      askAgainAt: (askMonoMs) => {
        this.retryDate = askMonoMs;
        this.tickImmediate();
      },
    });
    const seeking = this.onMediaSeeking;
    this.onMediaSeeking = () => {
      seeking();
      this.#waits.sought();
    };
  }

  protected override onFragmentOrKeyLoadError(type: PlaylistLevelType, data: ErrorData): void {
    this.#waits.beforeError(data);
    super.onFragmentOrKeyLoadError(type, data);
    this.#waits.afterError(data);
  }

  override doTick(): void {
    this.#waits.tick();
    super.doTick();
  }

  protected override abortCurrentFrag(): void {
    this.#waits.end();
    super.abortCurrentFrag();
  }

  override stopLoad(): void {
    this.#waits.end();
    super.stopLoad();
  }
}

/**
 * hls.js's stream controllers for the picture and the sound, each waiting for a chunk the core
 * answered 425 by waitForMade, and asking for it again at its answer (D625 §2).
 */
export function madeWaitingControllers(
  waitForMade: WaitForMade,
): Pick<HlsConfig, "streamController" | "audioStreamController"> {
  return {
    streamController: class extends PictureController {
      constructor(...hlsParts: ConstructorParameters<typeof Hls.DefaultConfig.streamController>) {
        super(waitForMade, ...hlsParts);
      }
    },
    audioStreamController: class extends SoundController {
      constructor(...hlsParts: ConstructorParameters<typeof AudioStreamController>) {
        super(waitForMade, ...hlsParts);
      }
    },
  };
}

/**
 * The wait for a chunk being made that goes as the chunk's GET went: with the headers headersOf gives
 * for each request, its authorization among them, by fetch where the player's chunks go by it (the
 * cast receiver's), else by the page's fetch, through its service worker as the GET's XHR (chunkMade).
 */
export function madeWaitBy(
  headersOf: () => Iterable<readonly [string, string]>,
  fetch: FetchRequest | undefined,
): WaitForMade {
  return (url, signal) => chunkMade(url, { headers: headersOf(), signal, fetch });
}
