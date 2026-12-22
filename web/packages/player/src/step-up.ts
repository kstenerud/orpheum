// SPDX-License-Identifier: MPL-2.0

/**
 * The speed, as a multiple of a quality's rate, that a step up to it needs at the steadiness levels
 * 0 and 1 (D247 §9, D352 §3), and below which a stall at the lowest quality is beyond the link
 * (D247 §8, beyondTheLink). Steadier levels ask more (steadiness.ts).
 */
export const stepUpHeadroom = 1.5;

/** How much must be loaded ahead before stepping up: a step up spends some of it loading anew. */
export const stepUpBufferMs = 20_000;

/**
 * How much loaded ahead holds the quality loading, in seconds: while at least this much is loaded,
 * no reading of the link lowers it, neither the next chunk's choice nor the ceiling, at starting's
 * end or after; the link decides again once less is loaded, on the evidence then. A step down exists
 * so the player does not run dry, and with this much loaded it is not about to: a Fire TV with
 * 37.3 s loaded fell from its top quality to its second lowest on one slow sample, and the change
 * of sound with it threw its loaded sound away and stalled it (staging, a film, 2026-10-28). The
 * step-up's own (stepUpBufferMs): what is enough to climb on is enough to stay on, and a climb that
 * does not hold is followed down once the buffer it spent falls under it.
 */
export const holdsQualityAheadSeconds: number = stepUpBufferMs / 1000;

/**
 * A quality the player may play: its average bit rate, as its playlist's AVERAGE-BANDWIDTH says, the
 * sound's included, which the step-up weighs against the link.
 */
export interface Level {
  readonly averageBitrate: number;
}

/** Where a chunked playback is, as the step-up looks at it. */
export interface StepUpState {
  /** The qualities, lowest first, as hls.js orders them. */
  readonly levels: readonly Level[];
  /** The highest quality the player's bitrate controller may choose now (D265). */
  readonly cap: number;
  /** The quality playing. */
  readonly playing: number;
  /** The link's confident estimate, bits a second (D352 §2, LinkEstimate). */
  readonly estimateBitsPerSecond: number;
  readonly bufferedAheadMs: number;
  /** How long it has been since the cap or the quality playing last changed. */
  readonly sinceChangeMs: number;
  /** The hold before a step up, and the headroom it needs, at the playback's steadiness (D352 §3). */
  readonly holdMs: number;
  readonly headroom: number;
  /** Whether it climbs one quality at a time: when its samples disagree, or its link has swung or flaked. */
  readonly isOneAtATime: boolean;
}

/**
 * The highest quality the bitrate controller may choose next (D352 §2): once the player has played
 * at the cap for holdMs with stepUpBufferMs loaded ahead, the highest quality whose average rate
 * times headroom the confident estimate carries, or only the one above the cap when isOneAtATime;
 * else the cap as it is, never past the top. Stepping down is the bitrate controller's own (abr.ts,
 * D265 §3–§4), at once, on its measurement.
 */
export function nextCap(state: StepUpState): number {
  const { cap } = state;
  if (
    state.playing < cap ||
    state.sinceChangeMs < state.holdMs ||
    state.bufferedAheadMs < stepUpBufferMs
  ) {
    return cap;
  }
  const highest = highestCarried(state);
  return state.isOneAtATime ? Math.min(highest, cap + 1) : highest;
}

/**
 * The highest quality from cap up whose average rate times headroom the estimate carries, each one
 * between carried too; cap where the one above it is not, never past the top: the step-up's own
 * measure of what the link carries, which a start held by its node's speed jumps to (start-jump.ts).
 */
export function highestCarried(
  state: Pick<StepUpState, "levels" | "cap" | "estimateBitsPerSecond" | "headroom">,
): number {
  const isCarried = (index: number): boolean => {
    const level = state.levels[index];
    return (
      level !== undefined && state.headroom * level.averageBitrate <= state.estimateBitsPerSecond
    );
  };
  let highest = state.cap;
  while (isCarried(highest + 1)) {
    highest += 1;
  }
  return highest;
}

/**
 * Notes how long a step up takes to show: from its decision to the first time a quality above the
 * one playing then plays (forward-buffer-2026-10-29.md P6). Everything loaded below it plays first,
 * minutes of it at hls.js's own buffer (staging, 2026-10-29). The first step up waiting is the one
 * timed; a switch to no higher, or a ceiling lowered to no higher, forgets it.
 */
export class StepUpShown {
  readonly #note: (note: string) => void;
  #waiting:
    | {
        readonly steppedUpMonoMs: number;
        readonly fromLevel: number;
        readonly aheadSeconds: number;
      }
    | undefined;

  constructor(note: (note: string) => void) {
    this.#note = note;
  }

  /** The ceiling stepped up at steppedUpMonoMs, fromLevel playing, aheadSeconds loaded ahead. */
  steppedUp(steppedUpMonoMs: number, fromLevel: number, aheadSeconds: number): void {
    this.#waiting ??= { steppedUpMonoMs, fromLevel, aheadSeconds };
  }

  /** The ceiling was lowered to level. */
  lowered(level: number): void {
    if (this.#waiting !== undefined && level <= this.#waiting.fromLevel) {
      this.#waiting = undefined;
    }
  }

  /** The quality playing changed to playing at nowMs. */
  switched(nowMs: number, playing: number): void {
    const waiting = this.#waiting;
    this.#waiting = undefined;
    if (waiting !== undefined && playing > waiting.fromLevel) {
      this.#note(
        `stepped up to ${String(playing)} shown after ${String(Math.round(nowMs - waiting.steppedUpMonoMs))} ms,` +
          ` from ${String(waiting.fromLevel)}, ${waiting.aheadSeconds.toFixed(1)} s loaded ahead at the step`,
      );
    }
  }
}
