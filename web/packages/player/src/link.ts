// SPDX-License-Identifier: MPL-2.0

import type { MediaElement } from "@orpheum/sdk/media-element";

/** HTMLMediaElement.NETWORK_LOADING, which a plain page may not define: the element is fetching. */
const networkLoading = 2;

/**
 * The half-lives of the two moving averages of the link's speed, in seconds of loading: the
 * estimate is the lower of them, so it falls fast and rises slowly. hls.js's own (`abrEwmaFastVoD`,
 * `abrEwmaSlowVoD`; slow-links.md §2).
 */
const fastHalfLifeSeconds = 3;
const slowHalfLifeSeconds = 9;

/** How many seconds of loading the meter must see before it says anything: Media3's 2 s. */
export const trustAfterLoadingSeconds = 2;

/** How often the meter looks at the buffer. */
export const meterEveryMs = 1000;

/** The part of a video element the meter reads. */
export type MeteredMedia = Pick<
  MediaElement,
  "buffered" | "currentTime" | "networkState" | "seeking"
>;

/** The speed of a player's link, as it measures it. */
export interface LinkMeter {
  /** The link's speed in kb/s, or undefined until it has seen enough loading to say. */
  readonly estimateKbps: () => number | undefined;
  readonly stop: () => void;
}

/** A moving average weighted by seconds, as hls.js's EWMA: an estimate from zero is scaled up. */
class MovingAverage {
  readonly #alpha: number;
  #estimate = 0;
  #weightSeconds = 0;

  constructor(halfLifeSeconds: number) {
    this.#alpha = Math.exp(Math.log(0.5) / halfLifeSeconds);
  }

  add(weightSeconds: number, value: number): void {
    const alpha = this.#alpha ** weightSeconds;
    this.#estimate = value * (1 - alpha) + alpha * this.#estimate;
    this.#weightSeconds += weightSeconds;
  }

  value(): number {
    return this.#estimate / (1 - this.#alpha ** this.#weightSeconds);
  }
}

/** The buffered range the position is in, in seconds, or undefined outside one. */
function rangeAt(
  media: MeteredMedia,
): { readonly startSeconds: number; readonly endSeconds: number } | undefined {
  const { buffered, currentTime } = media;
  for (let index = 0; index < buffered.length; index++) {
    if (buffered.start(index) <= currentTime && currentTime <= buffered.end(index)) {
      return { startSeconds: buffered.start(index), endSeconds: buffered.end(index) };
    }
  }
  return undefined;
}

/**
 * Measures the link of a player playing a file as it is, whose bytes the page cannot count: while
 * the element loads, each second of film its buffer grows by is fileBitRateKbps of the link
 * (D247 §1). Only time spent loading counts, never the pauses between loads, which would read the
 * link as slower than it is (slow-links.md §2); a seek starts the measurement of a new stretch.
 */
export function meterBufferGrowth(
  media: MeteredMedia,
  options: { readonly fileBitRateKbps: number; readonly monotonicMs: () => number },
): LinkMeter {
  const fast = new MovingAverage(fastHalfLifeSeconds);
  const slow = new MovingAverage(slowHalfLifeSeconds);
  let loadedSeconds = 0;
  let last:
    | { readonly sampledMonoMs: number; readonly startSeconds: number; readonly endSeconds: number }
    | undefined;
  const look = (): void => {
    const range = rangeAt(media);
    const nowMs = options.monotonicMs();
    if (media.networkState !== networkLoading || media.seeking || range === undefined) {
      last = undefined;
      return;
    }
    const { startSeconds, endSeconds } = range;
    // The same stretch, grown: a seek elsewhere is a new stretch, measured from its next look.
    if (last?.startSeconds === startSeconds && endSeconds >= last.endSeconds) {
      const weightSeconds = (nowMs - last.sampledMonoMs) / 1000;
      if (weightSeconds > 0) {
        const kbps = ((endSeconds - last.endSeconds) * options.fileBitRateKbps) / weightSeconds;
        fast.add(weightSeconds, kbps);
        slow.add(weightSeconds, kbps);
        loadedSeconds += weightSeconds;
      }
    }
    last = { sampledMonoMs: nowMs, startSeconds, endSeconds };
  };
  const timer = setInterval(look, meterEveryMs);
  look();
  return {
    estimateKbps: () =>
      options.fileBitRateKbps > 0 && loadedSeconds >= trustAfterLoadingSeconds
        ? Math.min(fast.value(), slow.value())
        : undefined,
    stop: () => {
      clearInterval(timer);
    },
  };
}
