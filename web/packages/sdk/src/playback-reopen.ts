// SPDX-License-Identifier: MPL-2.0

import { mayPass } from "./playback-report.ts";
import { ApiProblem, failureText } from "./problem.ts";
import { waitMs } from "./wait-ms.ts";

/**
 * A playback the core lost, and its asking for again: the one rule for what is lost and the one
 * way a lost playback is asked for again until the core answers, which the web app's Play page and
 * the player's playback session use alike (playback-assembled-once.md phase 3a).
 */

/** Whether the server refused because it no longer has the playback: it restarted, or ended it. */
export function isPlaybackGone(cause: unknown): boolean {
  return cause instanceof ApiProblem && cause.code === "playbackGone";
}

/**
 * The waits between asks for a lost playback's new one while the server does not answer, about a
 * minute in all: as long as a restart takes, and longer than a person waits without being told.
 */
export const reopenWaitsMs: readonly number[] = [1000, 2000, 4000, 8000, 15_000, 15_000, 15_000];

/**
 * The shortest time between two reopens of one page's film. A playback lost again sooner is not
 * reopened but told, so a server that loses each one it opens is no loop of them.
 */
export const reopenAtMostEveryMs = 60_000;

/**
 * Where a playback the server lost was, and whether its person had it paused: where the one opened
 * in its place starts, and whether it plays at once.
 */
export interface ReopenAt {
  readonly positionMs: number;
  readonly isPaused: boolean;
  /** The film's length, where its video knows it: a start near its end asks nothing ahead (D633). */
  readonly durationMs?: number | undefined;
}

/**
 * How long after a failed ask whether a film can be read again a player asks again, and how long a
 * playback whose load failed again within reopenAtMostEveryMs waits before it is asked for again.
 */
export const mediaBackAfterFailureMs = 10_000;

/**
 * One attempt an ask makes to reach the server: how long it took, on the caller's clock, and what
 * happened, "ok" or a failure's words (failureText). For a playback's start timing (play.tsx,
 * play-start-timing.ts), which a slow one tells the core's log, each attempt and all (VQ137).
 */
export interface AskAttempt {
  readonly ms: number;
  readonly outcome: string;
}

/** What timedAsk tells of each attempt, and the clock it times them on; both optional. */
export interface AskTiming {
  readonly onAttempt?: (attempt: AskAttempt) => void;
  readonly nowMs?: () => number;
}

/** Runs ask once, timed on timing's clock, telling its onAttempt how long it took and what happened. */
export async function timedAsk<T>(
  ask: () => Promise<T>,
  timing: AskTiming | undefined,
): Promise<T> {
  const nowMs = timing?.nowMs ?? (() => performance.now());
  const startedMs = nowMs();
  try {
    const result = await ask();
    timing?.onAttempt?.({ ms: Math.round(nowMs() - startedMs), outcome: "ok" });
    return result;
  } catch (cause) {
    timing?.onAttempt?.({ ms: Math.round(nowMs() - startedMs), outcome: failureText(cause) });
    throw cause;
  }
}

/**
 * What ask answers, asked again after each of reopenWaitsMs while it fails with what may pass; the
 * last failure, or the first that cannot pass, is thrown. Told timing's onAttempt, where given, how
 * long each try took and what it did, for a playback's start timing (play-start-timing.ts).
 */
export async function askUntilAnswered<T>(
  ask: () => Promise<T>,
  wait: (ms: number) => Promise<void> = waitMs,
  timing?: AskTiming,
): Promise<T> {
  for (const afterMs of reopenWaitsMs) {
    try {
      return await timedAsk(ask, timing);
    } catch (cause) {
      if (!mayPass(cause)) {
        throw cause;
      }
    }
    await wait(afterMs);
  }
  return await timedAsk(ask, timing);
}
