// SPDX-License-Identifier: MPL-2.0

import {
  mediaBackAfterFailureMs,
  reopenAtMostEveryMs,
  type ReopenAt,
} from "@orpheum/sdk/playback-reopen";

/**
 * How many times a film's opening asks its playback again after a load of it failed for good while
 * the core said the film could be read (the backstop, playback-assembled-once.md phase 3c): a node
 * that went silent and came back, whose chunks answered 503 meanwhile, stopped the film for good.
 */
export const loadFailedAsksAtMost = 3;

/**
 * Asks a session's playback again where a load of it failed for good while its film could be read,
 * at most loadFailedAsksAtMost times in the session: at once after one that played on for
 * reopenAtMostEveryMs, else after a short wait (mediaBackAfterFailureMs), as a film that can be read
 * once its node is back is opened again (mediaBack). One waiting takes no other; once the bound is
 * spent the player's failure stands.
 */
export class LoadFailedAsks {
  #asks = 0;
  #lastMs: number | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  readonly #nowMs: () => number;
  readonly #askAt: (at: ReopenAt) => void;

  constructor(nowMs: () => number, askAt: (at: ReopenAt) => void) {
    this.#nowMs = nowMs;
    this.#askAt = askAt;
  }

  /** A load of the playback failed for good while its film could be read, the video at at. */
  failed(at: ReopenAt): void {
    if (this.#asks >= loadFailedAsksAtMost || this.#timer !== undefined) {
      return;
    }
    this.#asks += 1;
    const lastMs = this.#lastMs;
    const hasPlayedOn = lastMs === undefined || this.#nowMs() - lastMs >= reopenAtMostEveryMs;
    this.#timer = setTimeout(
      () => {
        this.#timer = undefined;
        this.#lastMs = this.#nowMs();
        this.#askAt(at);
      },
      hasPlayedOn ? 0 : mediaBackAfterFailureMs,
    );
  }

  /** Asks nothing more: the session ended. */
  stop(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#asks = loadFailedAsksAtMost;
  }
}
