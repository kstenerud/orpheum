// SPDX-License-Identifier: MPL-2.0

import { timedAsk, type AskTiming, type ReopenAt } from "@orpheum/sdk/playback-reopen";
import { verdictOf } from "@orpheum/sdk/failure-verdict";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** Whether video is paused, and the film's length where it knows it, for a ReopenAt from it. */
export function pausedAndLengthOf(
  video: Pick<VideoElement, "paused" | "duration"> | null,
): Pick<ReopenAt, "isPaused" | "durationMs"> {
  const isPaused = video?.paused ?? false;
  const durationSeconds = video?.duration;
  return durationSeconds === undefined || !Number.isFinite(durationSeconds)
    ? { isPaused }
    : { isPaused, durationMs: Math.round(durationSeconds * 1000) };
}

// Whether a failure may pass is the SDK's one rule, a report's refusal for good judged by it too.
export { mayPass } from "@orpheum/sdk/playback-report";
// A lost playback, and its asking for again until the core answers, are the SDK's, which the
// player's playback session uses too (playback-assembled-once.md phase 3a).
export {
  askUntilAnswered,
  isPlaybackGone,
  reopenWaitsMs,
  type AskAttempt,
  type AskTiming,
  type ReopenAt,
} from "@orpheum/sdk/playback-reopen";

/**
 * Whether a request over WebRTC went unanswered, the one verdict's path lost by a request unanswered
 * (D805), the failure itself or what a path's naming of it wraps: it heard nothing from the core for
 * silentAtMostMs (SilentRequestError), whose connection is replaced then, or its channel closed or
 * failed before its answer ended (ChannelClosedError), its connection gone under it; asked again, it
 * goes on a new one. The verdict knows them by their names, so those of the loader's own copy of the
 * SDK too.
 */
export function isUnanswered(cause: unknown): boolean {
  const verdict = verdictOf(cause);
  return verdict.kind === "lost" && verdict.by === "unanswered";
}

/**
 * How many times a request the core answered nothing for is asked in all (askWhileUnanswered): each
 * unanswered ask takes silentAtMostMs, 40 s, at most (one whose channel closed under it fails at
 * once), so three keep a page waiting two minutes at most before it says it failed, and the second
 * goes on a new connection, the silent or gone one replaced.
 */
const unansweredAsksAtMost = 3;

/**
 * What ask answers, asked again at once each time the core answered nothing over WebRTC
 * (isUnanswered), whose connection is replaced so the next ask goes on a new one, up to
 * unansweredAsksAtMost asks; each such failure is told to report, for the core's log. Any other
 * failure is thrown at once, as the last unanswered one is. A Play page whose playback the core
 * started but whose answer never came said "Loading…" for good, and its host's Watch Together player,
 * drawn only once the playback is, never attached (the owner's Chrome back from another site, staging,
 * 2026-10-29).
 */
export async function askWhileUnanswered<T>(
  ask: () => Promise<T>,
  report: (cause: unknown) => void,
  timing?: AskTiming,
): Promise<T> {
  for (let asked = 1; asked < unansweredAsksAtMost; asked += 1) {
    try {
      return await timedAsk(ask, timing);
    } catch (cause) {
      if (!isUnanswered(cause)) {
        throw cause;
      }
      report(cause);
    }
  }
  return await timedAsk(ask, timing);
}
