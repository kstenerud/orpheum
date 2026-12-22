// SPDX-License-Identifier: MPL-2.0

import Hls, { ErrorDetails, Events } from "hls.js";
import type { ErrorData, LoaderResponse, LoadPolicy, RetryConfig } from "hls.js";

import {
  diskFullStatus,
  noRoomToMakeStatus,
  tooEarlyStatus,
  goneStatus,
  unansweredStatus,
  unreachableStatus,
} from "./failure.ts";

/**
 * How long a chunk may take to begin arriving: longer than the core holds a request for one a run
 * is still making, at most 30 s (chunkHoldSeconds; by default it does not), so a chunk on its way is
 * waited for, not given up on (D247 §10).
 */
export const chunkFirstByteWaitMs = 30_000;

/**
 * How long after the core's 425, "being made", a chunk is asked for again, each time, the wait never
 * growing (D623): a quarter second, as a sought chunk is made in a quarter to three fifths of one
 * (staging, 2026-11-17; D514). The 425 tells the player at once what the core is doing (D250 §5);
 * hls.js's back-off after it, doubling the wait to two seconds, its count shared by the picture's
 * and the sound's chunks, put the second stream's first chunk at 1.4–3.4 s on cold starts whose node
 * had it at 0.6–1.2 s (staging, 2026-12-06).
 */
export const chunkAskAgainFirstMs = 250;

/**
 * How long, in all, a chunk the core says is being made (425) is asked for again: longer than a
 * player catching up waits for the run already making its quality to reach where it jumped to, at
 * most a minute of film ahead (D250 §4, §5). hls.js counts the asks of the picture's and the sound's
 * chunks together, so it is three minutes while one stream's chunk is being made and a minute and a
 * half while both are, as the 90 asks two seconds apart were before D623.
 */
export const chunkBeingMadeWaitMs = 180_000;

/** How many times a chunk the core says is being made (425) is asked for again: chunkBeingMadeWaitMs's. */
export const chunkAskAgainCount: number = chunkBeingMadeWaitMs / chunkAskAgainFirstMs;

/**
 * How many times in a row a chunk's load that nothing answered (unansweredStatus) is asked for again
 * while the browser is online, at the quality chosen as before, before hls.js takes it for its
 * quality's failure and loads a lower one: its connection was lost, not its quality, and asked again,
 * hls.js waiting errorRetry's 250 ms, 500 ms, 1 s and then 2 s, as long in all as the 1 s and 2 s it
 * waited before chunkAskAgainFirstMs (D514), it goes on the connection that replaced it, which the
 * transport holds it for until one is up. Taken for its quality's failure, a chunk of the owner's
 * Firefox on Wi-Fi dropping out, lost with its WebRTC connection (replaced within half a second),
 * forced the quality from level 5 to 4 for a minute and left a 0.17 s hole, stepped over with a
 * 252 ms stand-still (staging, 2026-11-12). Offline, hls.js asks again itself once the browser is
 * back.
 */
export const unansweredAskAgainCount = 4;

/** The core's statuses after which a chunk is never asked for again, whatever hls.js would do. */
const neverAskedAgain: ReadonlySet<number> = new Set([
  noRoomToMakeStatus, // the core has no room to make it: asking again finds none (D250 §6)
  diskFullStatus, // its machine's disk is too full to prepare it, which may last days (D543)
  // Its film cannot be read now: the page says why and plays again once it can, where ninety asks
  // again spun the player for minutes, saying nothing (the owner's test, 2026-10-21).
  unreachableStatus,
  goneStatus, // the core no longer has the playback: the page opens it again (goneStatus)
]);

/**
 * Whether a chunk's load is tried again: as hls.js would, after the core's 425 too, and after a load
 * nothing answered for the first unansweredAskAgainCount times in a row, count being hls.js's own (the
 * playback's chunks failed since a chunk of their quality last buffered); never after the core's
 * 404, 429 or 503, which asking again does not change.
 */
// eslint-disable-next-line max-params -- hls.js's own signature for shouldRetry
function isChunkAskedAgain(
  _config: unknown,
  count: number,
  _timedOut: unknown,
  response: LoaderResponse | undefined,
  isRetry: boolean,
): boolean {
  const code = response?.code;
  if (code !== undefined && neverAskedAgain.has(code)) {
    return false;
  }
  if (code === unansweredStatus && count < unansweredAskAgainCount) {
    return true; // its connection was lost: asked again on the next, at its quality
  }
  return isRetry || code === tooEarlyStatus;
}

/**
 * How a chunk is asked for again after a load that failed otherwise than by a 425: hls.js's
 * errorRetry, a quarter second after it, the wait doubling each time after, to two seconds at most,
 * 90 times; a load nothing answered among them (unansweredAskAgainCount).
 */
const failedRetry: RetryConfig = {
  maxNumRetry: 90,
  retryDelayMs: chunkAskAgainFirstMs,
  maxRetryDelayMs: 2000,
  shouldRetry: isChunkAskedAgain,
};

/**
 * How a chunk the core answered 425, "being made", is asked for again: every chunkAskAgainFirstMs,
 * the wait never growing, chunkAskAgainCount times (D623). hls.js has one errorRetry for every failed
 * load, so ChunkErrorController hands it this one for a 425's.
 */
export const beingMadeRetry: RetryConfig = {
  ...failedRetry,
  maxNumRetry: chunkAskAgainCount,
  backoff: "linear",
};

/**
 * How a chunked playback loads its chunks: waiting as long as the core may hold one being made,
 * asking again after the core's 425, "being made", every quarter second for chunkBeingMadeWaitMs
 * (beingMadeRetry, by ChunkErrorController), and after a load nothing answered
 * unansweredAskAgainCount times in a row, at its quality, the wait doubling (isChunkAskedAgain);
 * hls.js's own defaults give up after ten seconds, and never ask again after a 425.
 */
export const chunkLoadPolicy: LoadPolicy = {
  default: {
    maxTimeToFirstByteMs: chunkFirstByteWaitMs,
    maxLoadTimeMs: 120_000,
    timeoutRetry: { maxNumRetry: 2, retryDelayMs: 0, maxRetryDelayMs: 0 },
    errorRetry: failedRetry,
  },
};

/**
 * Has hls.js ask a chunk (or an init) the core answered 425 for again by beingMadeRetry, its wait
 * flat, where its error controller chose to ask again by the policy's errorRetry, whose wait doubles
 * with the count of the playback's failed loads, the other stream's 425s among them (D623).
 */
function asksBeingMadeAgainFlat(_event: Events.ERROR, data: ErrorData): void {
  const action = data.errorAction;
  if (
    data.details === ErrorDetails.FRAG_LOAD_ERROR &&
    data.response?.code === tooEarlyStatus &&
    action?.retryConfig !== undefined
  ) {
    action.retryConfig = beingMadeRetry;
  }
}

/**
 * hls.js's error controller, a chunk the core answered 425 asked for again by beingMadeRetry
 * (D623): hls.js builds it before its stream controllers, so its listener, added after the error
 * controller's own, changes the action hls.js chose before the controller of the chunk's stream
 * reads it and sets when to ask again. The load itself still fails with its 425, for every reader
 * of it (link-wait.ts, the bitrate controller, the diagnosis), and the wait is hls.js's own, which
 * a seek, a quality's change or destroy ends.
 */
export class ChunkErrorController extends Hls.DefaultConfig.errorController {
  readonly #hls: Hls;

  constructor(hls: Hls) {
    super(hls);
    this.#hls = hls;
    hls.on(Events.ERROR, asksBeingMadeAgainFlat);
  }

  override destroy(): void {
    this.#hls.off(Events.ERROR, asksBeingMadeAgainFlat);
    super.destroy();
  }
}
