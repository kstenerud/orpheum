// SPDX-License-Identifier: MPL-2.0

/**
 * Each playback's decision times, kept from its asking until its reporting takes them: apart from
 * the Play page's reporting (play-state-video-events.ts), which loads the player, so a film's page,
 * which notes them as it warms its film up (watching.ts), does not wait on hls.js (the web client's
 * architecture audit of 2026-11-10, Playback 2).
 */

import { takeStartMarks, type BeforeAsk } from "./start-marks.ts";

/**
 * When a playback's player asked how its file plays, and was answered, on the page's clock; and the
 * last steps of the film page's preload that loaded its first buffer, where one did (D260 §3).
 */
export interface DecisionTimes {
  readonly askedMs: number;
  readonly decidedMs: number;
  readonly preloadSteps?: string | undefined;
  /** Where its start's time went before it asked, where its way to the Play page was noted (start-marks.ts). */
  readonly beforeAsk?: BeforeAsk | undefined;
}

/** How many playbacks' decision times a tab keeps, the newest: more than a person starts at once. */
export const decisionTimesKept = 8;

/**
 * Each playback's decision times, by media token, until its reporting takes them, the newest
 * decisionTimesKept.
 */
const decisionTimesByToken = new Map<string, DecisionTimes>();

/**
 * Keeps when a playback's player asked how its file plays and was answered, askedMs and decidedMs
 * from performance.now(), so its reports can say how long it took to start playing; and what the
 * film page's preload did before it, where one did; and the marks of the way to its Play page
 * before it asked, which it takes (takeStartMarks), unless asked says it is a warm-up's.
 *
 * A warm-up's decision is asked ahead of the start it may become, and takes none: a Continue
 * Watching tile's press warms its film up (warm-on-press.ts) once the route's change has begun the
 * way, so its decision took the way's marks, and the Play page's taking of it (Watching.decide),
 * noted again from that taking, found none: the commonest start told nothing of its time before its
 * ask (staging, 2026-12-06). They are left for that taking, the played start's ask.
 */
export function noteDecisionTimes(
  mediaToken: string,
  times: DecisionTimes,
  asked: { readonly isWarmUp?: boolean } = {},
): void {
  const beforeAsk = asked.isWarmUp === true ? undefined : takeStartMarks(times.askedMs);
  decisionTimesByToken.set(mediaToken, beforeAsk === undefined ? times : { ...times, beforeAsk });
  // A film page's warm-up that is never played is never told: the oldest are let go of, so the
  // tab keeps a few at most (the M4 closing audit, 2026-10-08).
  for (const oldest of decisionTimesByToken.keys()) {
    if (decisionTimesByToken.size <= decisionTimesKept) {
      break;
    }
    decisionTimesByToken.delete(oldest);
  }
}

/** When the playback mediaToken names was asked for and decided, until its start is told. */
export function decisionTimesOf(mediaToken: string): DecisionTimes | undefined {
  return decisionTimesByToken.get(mediaToken);
}

/** Forgets when the playback mediaToken names was asked for and decided, once its start is told. */
export function forgetDecisionTimes(mediaToken: string): void {
  decisionTimesByToken.delete(mediaToken);
}
