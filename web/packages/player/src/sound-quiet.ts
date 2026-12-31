// SPDX-License-Identifier: MPL-2.0

import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * Watches a playing film's sound for going quiet while its picture plays on, and for its return
 * (D898 §1): the engine's count of the sound it has decoded (webkitAudioDecodedByteCount, Chromium's
 * alone) growing no more for soundQuietAfterMs while the position moves on, the film playing and
 * neither muted nor at no volume. A guest's sound went quiet for about 11 minutes on production and
 * nothing in the log said so. A browser that does not count its sound is not watched.
 */

/**
 * How long the decoded sound may not grow, while the position moves on, before the sound is quiet: an
 * engine decodes a film's sound some hundreds of ms ahead in blocks, so a shorter wait would take the
 * gap between two blocks for silence; D898 §1's 2 s.
 */
export const soundQuietAfterMs = 2000;

/** How often the count is read: a quarter of soundQuietAfterMs, so quiet is said within 2.5 s. */
export const soundQuietReadEveryMs = 500;

/** One reading of the film. */
export interface SoundReading {
  readonly nowMs: number;
  readonly positionS: number;
  readonly decodedBytes: number;
  /** Playing: not paused, not seeking, not ended. */
  readonly isPlaying: boolean;
  /** Heard: not muted and its volume above none. */
  readonly isHeard: boolean;
}

/** What the readings so far say: the last, whether the sound has been decoded at all, and its quiet. */
export interface SoundQuietState {
  readonly last?: SoundReading | undefined;
  /** Whether the count has grown since the watch began: a film with no sound never does. */
  readonly hasGrown: boolean;
  /** Since when, and from where, the count has not grown while it should have. */
  readonly stillSince?: { readonly nowMs: number; readonly positionS: number } | undefined;
  readonly isQuiet: boolean;
}

/** A change the readings say: the sound gone quiet, or come back, where and after how long. */
export interface SoundQuietChange {
  readonly kind: "quiet" | "back";
  readonly positionS: number;
  readonly quietForMs: number;
  readonly decodedBytes: number;
}

export const soundQuietStart: SoundQuietState = { hasGrown: false, isQuiet: false };

/**
 * The state after reading, and the change it says, if any. A count that changes at all is decoding:
 * one that falls is a new source's. Quiet is said once, and its return once the count grows again;
 * a pause, a seek or a muting meanwhile neither ends the quiet nor starts one.
 */
export function nextSoundQuiet(
  state: SoundQuietState,
  reading: SoundReading,
): { readonly state: SoundQuietState; readonly change?: SoundQuietChange | undefined } {
  const { last } = state;
  if (last !== undefined && reading.decodedBytes !== last.decodedBytes) {
    return {
      state: { last: reading, hasGrown: true, isQuiet: false },
      change: backOf(state, reading),
    };
  }
  if (last === undefined || !shouldDecode(state, last, reading)) {
    // Quiet stays until the sound comes back; a count not yet due waits for its film to play again.
    return {
      state: { ...state, last: reading, stillSince: state.isQuiet ? state.stillSince : undefined },
    };
  }
  const stillSince = state.stillSince ?? { nowMs: last.nowMs, positionS: last.positionS };
  const isNowQuiet = !state.isQuiet && reading.nowMs - stillSince.nowMs >= soundQuietAfterMs;
  return {
    state: { ...state, last: reading, stillSince, isQuiet: state.isQuiet || isNowQuiet },
    change: isNowQuiet
      ? {
          kind: "quiet",
          positionS: stillSince.positionS,
          quietForMs: reading.nowMs - stillSince.nowMs,
          decodedBytes: reading.decodedBytes,
        }
      : undefined,
  };
}

/** The sound's return the reading says, its count having grown: none where it was not quiet. */
function backOf(state: SoundQuietState, reading: SoundReading): SoundQuietChange | undefined {
  if (!state.isQuiet || state.stillSince === undefined) {
    return undefined;
  }
  return {
    kind: "back",
    positionS: reading.positionS,
    quietForMs: reading.nowMs - state.stillSince.nowMs,
    decodedBytes: reading.decodedBytes,
  };
}

/** Whether the count should have grown since last: it grew before, and the film plays on, heard. */
function shouldDecode(state: SoundQuietState, last: SoundReading, reading: SoundReading): boolean {
  return (
    state.hasGrown && reading.isPlaying && reading.isHeard && reading.positionS > last.positionS
  );
}

/** What the watch reads of the film. */
export type SoundWatchedFilm = Pick<
  VideoElement,
  | "currentTime"
  | "paused"
  | "seeking"
  | "ended"
  | "muted"
  | "volume"
  | "webkitAudioDecodedByteCount"
>;

/**
 * Reads video every soundQuietReadEveryMs and tells onChange of each change (nextSoundQuiet), where
 * its engine counts its decoded sound; where it does not, nothing is read. Returns the stopping.
 */
export function watchSoundGoneQuiet(
  video: SoundWatchedFilm,
  onChange: (change: SoundQuietChange) => void,
  nowMs: () => number = () => performance.now(),
): () => void {
  if (typeof video.webkitAudioDecodedByteCount !== "number") {
    return () => undefined;
  }
  let state = soundQuietStart;
  const timer = setInterval(() => {
    const next = nextSoundQuiet(state, {
      nowMs: nowMs(),
      positionS: video.currentTime,
      decodedBytes: video.webkitAudioDecodedByteCount ?? 0,
      isPlaying: !video.paused && !video.seeking && !video.ended,
      isHeard: !video.muted && video.volume > 0,
    });
    state = next.state;
    if (next.change !== undefined) {
      onChange(next.change);
    }
  }, soundQuietReadEveryMs);
  return () => {
    clearInterval(timer);
  };
}
