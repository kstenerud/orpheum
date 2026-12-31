// SPDX-License-Identifier: MPL-2.0

/**
 * Timing for the Play page's playback request and the steps before its player starts: the decision
 * asked of the server (watching.ts's decide, askPlayback, by which play-opened.ts's session asks) and each re-ask
 * (reopen.ts's askUntilAnswered and askWhileUnanswered). The owner's Chrome, on staging, clicked a
 * Continue-watching tile at 21:14:00 UTC and saw "Loading…" for near a minute with nothing told
 * the core's log at all, until the playback started at 21:14:50 (VQ137, 2026-10-29): no report of a
 * newer-client reload, no screen-load failure, no silent-request report. This times every attempt
 * from the first ask, and tells the core's log, once the total is slow, each attempt's time and
 * outcome, and what carries the request now.
 */

import { apiPrefix } from "@orpheum/sdk/client";
import { mediaCarrierOf } from "@orpheum/sdk/media-carrier";
import type { PlayableFormats } from "@orpheum/sdk/playable-formats";
import { reportFailure } from "@orpheum/sdk/problem";
import { startPlaceOf, windowAskedFor } from "@orpheum/sdk/start-window";

import { askUntilAnswered, askWhileUnanswered, type AskAttempt, type ReopenAt } from "./reopen.ts";
import type { PlaybackDecision, StartCause, Watching } from "./watching.ts";

/** A decision for the Play page, and whether its film waits to be played, as one opened again. */
export interface Opened {
  readonly decision: PlaybackDecision;
  readonly isStartPaused?: boolean;
}

/** The decision opened from at, where its video stood, in place of its resume position. */
function openedAt(decision: PlaybackDecision, at: ReopenAt): Opened {
  return {
    decision: { ...decision, resumePositionMs: Math.round(at.positionMs) },
    isStartPaused: at.isPaused,
  };
}

/**
 * The decision of a start asked for at at's place for cause, opened where its window lets it begin
 * (startPlaceOf, D633): on the chunk start the core answered where it lies in the window, else at
 * the place itself.
 */
export function openedInItsWindow(
  decision: PlaybackDecision,
  cause: StartCause,
  at: ReopenAt,
): Opened {
  const window = windowAskedFor({
    cause,
    startPositionMs: at.positionMs,
    durationMs: at.durationMs,
  });
  const positionMs = startPlaceOf(at.positionMs, window, decision.resumePositionMs);
  return openedAt(decision, { ...at, positionMs });
}

/**
 * Where a start is asked: a place, or, a resume, none (the server's answer gives it); paused there or
 * not either way.
 */
type AskedAt = Omit<ReopenAt, "positionMs"> & { readonly positionMs?: number | undefined };

/**
 * The decision of a start asked at askedAt for cause: in its window where it gave a place
 * (openedInItsWindow), else at the resume position answered, paused there where it was asked so.
 */
function openedAsAsked(
  decision: PlaybackDecision,
  cause: StartCause,
  askedAt: AskedAt | undefined,
): Opened {
  const positionMs = askedAt?.positionMs;
  if (askedAt === undefined || positionMs === undefined) {
    return askedAt?.isPaused === true ? { decision, isStartPaused: true } : { decision };
  }
  return openedInItsWindow(decision, cause, { ...askedAt, positionMs });
}

/**
 * How the Play page asks for a playback: why, from where (a resume where askedAt is undefined or
 * gives no place), and whether it is opened again where one stood (isReopen: the server lost it, its
 * player gave the film's own picture or sound up, or its film can be read again).
 */
export interface PageAsk {
  readonly cause: StartCause;
  readonly askedAt: AskedAt | undefined;
  readonly isReopen: boolean;
}

/**
 * Where the playback asked starts, and whether it waits paused: a reopen where it stood, else as it
 * was asked (openedAsAsked).
 */
export function openedOf(decision: PlaybackDecision, asked: PageAsk): Opened {
  const { askedAt } = asked;
  if (!asked.isReopen) {
    return openedAsAsked(decision, asked.cause, askedAt);
  }
  return openedAt(decision, {
    positionMs: askedAt?.positionMs ?? 0,
    isPaused: askedAt?.isPaused === true,
  });
}

/**
 * How long the Play page's playback may take to open before it tells the core's log where the time
 * went: far past any ordinary decision, which answers in well under a second even over a slow
 * link's first round trip, and far short of a person wondering why nothing happened, let alone the
 * owner's near-minute wait with nothing told (VQ137). A justified constant, not a setting.
 */
export const playbackStartSlowAfterMs = 3000;

/** One attempt's line for the report: its number from 1, how long it took, and what happened. */
function attemptLine(attempt: AskAttempt, index: number): string {
  return `attempt ${String(index + 1)}: ${String(attempt.ms)} ms (${attempt.outcome})`;
}

/**
 * Collects each attempt the Play page's playback makes to open, timed from now on nowMs, and, once
 * finish() is called, tells report where the time went when the total reaches
 * playbackStartSlowAfterMs: the file, the total, each attempt's line, and carrierOf() read at that
 * moment. Tells nothing for an ordinary, fast one. onAttempt is passed to askUntilAnswered and
 * askWhileUnanswered (reopen.ts) as their own telemetry hook.
 */
export function timePlaybackStart(parts: {
  readonly fileId: number;
  readonly carrierOf: () => string;
  readonly report: (text: string) => void;
  readonly nowMs?: () => number;
}): { readonly onAttempt: (attempt: AskAttempt) => void; readonly finish: () => void } {
  const nowMs = parts.nowMs ?? (() => performance.now());
  const startedMs = nowMs();
  const attempts: AskAttempt[] = [];
  return {
    onAttempt: (attempt) => {
      attempts.push(attempt);
    },
    finish: () => {
      const totalMs = Math.round(nowMs() - startedMs);
      if (totalMs < playbackStartSlowAfterMs) {
        return;
      }
      const lines = attempts.map((attempt, index) => attemptLine(attempt, index)).join("; ");
      parts.report(
        `the Play page's playback for file ${String(parts.fileId)} took ${String(totalMs)} ms ` +
          `to start, carried ${parts.carrierOf()}: ${lines}`,
      );
    },
  };
}

/**
 * The playback request's own address, for mediaCarrierOf to say what carries it now: an exact
 * match, where the transport in use tracked this very URL, answers with its connection's own
 * detail; otherwise, still "http" or the path's name, never nothing (media-carrier.ts).
 */
function playbackRequestUrl(): string {
  return new URL(`${apiPrefix}/playback`, window.location.origin).toString();
}

/**
 * Asks for the Play page's playback, timed from here (VQ137): asked again while the core answers
 * nothing (askWhileUnanswered), or, a playback opened again, asked for about a minute
 * (askUntilAnswered), the server perhaps still starting. Where it starts is openedOf's.
 */
export async function askPlayback(parts: {
  readonly watching: Watching;
  readonly fileId: number;
  /** The title the file was opened from, which it plays as (StartAsked's itemId). */
  readonly itemId: number | undefined;
  readonly playableFormats: PlayableFormats;
  readonly asked: PageAsk;
  /** Aborts as the page goes: its ask is given up, never waited on (the owner's Chrome, 2026-12-31). */
  readonly signal: AbortSignal;
}): Promise<PlaybackDecision> {
  const { watching, fileId, itemId, playableFormats, asked, signal } = parts;
  const { cause, askedAt } = asked;
  const timing = timePlaybackStart({
    fileId,
    carrierOf: () => mediaCarrierOf(playbackRequestUrl()),
    report: reportFailure,
  });
  try {
    if (!asked.isReopen) {
      // Asked again on a new connection when the core answered nothing over WebRTC (the owner's
      // Chrome back from another site, staging, 2026-10-29: "Loading…" for good).
      return await askWhileUnanswered(
        async () => {
          signal.throwIfAborted(); // asked again after the page went: not asked at all
          return await watching.decide(fileId, playableFormats, {
            cause,
            startPositionMs: askedAt?.positionMs,
            durationMs: askedAt?.durationMs,
            itemId,
            signal,
          });
        },
        reportFailure,
        { onAttempt: timing.onAttempt },
      );
    }
    return await askUntilAnswered(
      async () => {
        signal.throwIfAborted();
        return await watching.decide(fileId, playableFormats, { cause, itemId, signal });
      },
      undefined,
      { onAttempt: timing.onAttempt },
    );
  } finally {
    timing.finish();
  }
}
