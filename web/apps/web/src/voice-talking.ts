// SPDX-License-Identifier: MPL-2.0

import type { TogetherVoice } from "@orpheum/sdk/together-voice";
import { useEffect } from "react";

import { noteOthersTalking } from "./session-store.ts";
import { monotonicMs } from "./use-together.ts";

// Who of the others talks, as this tab hears them (D742 §1): each one's voice measured where it
// plays, read often enough to light their ring as they speak, and noted in the session's one store.
// Nothing is sent: each device lights the rings of the voices it hears.

/**
 * How often the levels are read, how loud a voice is to count as talking (a 0..1 level), and how long
 * the ring stays lit after it falls quieter, so a pause between words does not blink it. First
 * guesses, to tune on devices (VQ502).
 */
export const heardTalking = { readEveryMs: 100, threshold: 0.03, holdMs: 400 } as const;

/**
 * Reads how loud voice hears each other person every heardTalking.readEveryMs and notes who talks in
 * the session of credential, each held talking for heardTalking.holdMs after their level falls; the
 * returned stop ends it and notes that the tab hears nobody.
 */
export function followOthersTalking(
  credential: string,
  voice: Pick<TogetherVoice, "readHeardLevels">,
  nowMs: () => number,
): () => void {
  const lastLoudAtMs = new Map<number, number>();
  let isReading = false;
  let isStopped = false;
  const read = async (): Promise<void> => {
    const levels = await voice.readHeardLevels().catch(() => new Map<number, number>());
    if (isStopped) {
      return;
    }
    const now = nowMs();
    for (const [memberId, level] of levels) {
      if (level > heardTalking.threshold) {
        lastLoudAtMs.set(memberId, now);
      }
    }
    const talking: number[] = [];
    for (const [memberId, loudAtMs] of lastLoudAtMs) {
      if (levels.has(memberId) && now - loudAtMs < heardTalking.holdMs) {
        talking.push(memberId);
      } else {
        lastLoudAtMs.delete(memberId);
      }
    }
    noteOthersTalking(credential, talking);
  };
  const timer = setInterval(() => {
    if (isReading) {
      return;
    }
    isReading = true;
    void read().finally(() => {
      isReading = false;
    });
  }, heardTalking.readEveryMs);
  return () => {
    isStopped = true;
    clearInterval(timer);
    noteOthersTalking(credential, undefined);
  };
}

/** Notes who of the others voice hears talking, in the one store of credential's session, until it goes. */
export function useOthersTalkingNoted(credential: string, voice: TogetherVoice): void {
  useEffect(() => followOthersTalking(credential, voice, monotonicMs), [credential, voice]);
}
