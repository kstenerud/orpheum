// SPDX-License-Identifier: MPL-2.0

import { ChannelClosedError, SilentRequestError, timedAsk, type AskTiming } from "@orpheum/sdk";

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

/** Whether video is paused, and the film's length where it knows it, for a ReopenAt from it. */
export function pausedAndLengthOf(
  video: Pick<HTMLVideoElement, "paused" | "duration"> | null,
): Pick<ReopenAt, "isPaused" | "durationMs"> {
  const isPaused = video?.paused ?? false;
  const durationS = video?.duration;
  return durationS === undefined || !Number.isFinite(durationS)
    ? { isPaused }
    : { isPaused, durationMs: Math.round(durationS * 1000) };
}

// Whether a failure may pass is the SDK's one rule, a report's refusal for good judged by it too.
export { mayPass } from "@orpheum/sdk";
// A lost playback, and its asking for again until the core answers, are the SDK's, which the
// player's playback session uses too (playback-assembled-once.md phase 3a).
export {
  askUntilAnswered,
  isPlaybackGone,
  reopenAtMostEveryMs,
  reopenWaitsMs,
  type AskAttempt,
  type AskTiming,
} from "@orpheum/sdk";

/** The names a SilentRequestError and a ChannelClosedError of any copy of the SDK carry. */
const unansweredNames: ReadonlySet<string> = new Set([
  new SilentRequestError("").name,
  new ChannelClosedError("", "closed").name,
]);

/**
 * Whether a request over WebRTC went unanswered, the failure itself or what a path's naming of it
 * wraps: it heard nothing from the core for silentAtMostMs (SilentRequestError), whose connection is
 * replaced then, or its channel closed or failed before its answer ended (ChannelClosedError), its
 * connection gone under it; asked again, it goes on a new one. Known by its name too: under a
 * discovery's loader the request is carried, and fails, in the loader's own copy of the SDK, whose
 * class is not this copy's where the two are of different builds, as a client origin's loader and
 * its core's client are across a deploy of either.
 */
export function isUnanswered(cause: unknown): boolean {
  for (let each: unknown = cause; each instanceof Error; each = each.cause) {
    if (
      each instanceof SilentRequestError ||
      each instanceof ChannelClosedError ||
      unansweredNames.has(each.name)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * How many times a request the core answered nothing for is asked in all (askWhileUnanswered): each
 * unanswered ask takes silentAtMostMs, 40 s, at most (one whose channel closed under it fails at
 * once), so three keep a page waiting two minutes at most before it says it failed, and the second
 * goes on a new connection, the silent or gone one replaced.
 */
export const unansweredAsksAtMost = 3;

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
