// SPDX-License-Identifier: MPL-2.0

import type { Api } from "./client.ts";
import type { components } from "./gen/api.ts";
import { ApiProblem, throwIfRefused } from "./problem.ts";

/**
 * The one sender of a player's play reports, POST /playback/{token}/report (cut-a §5), and the one
 * rule for a report refused for good: the Play page, the Watch Together guest's page and the Google
 * Cast receiver each send theirs here (playback-assembled-once.md phase 1, D636 §1).
 */

type Schemas = components["schemas"];

/**
 * A play report as a player keeps it: the body of POST /playback/{token}/report, its lists read-only.
 * The player always sends its changes and spans, if only none, where the API also takes null.
 */
export type PlayReport = Readonly<
  Omit<Schemas["ReportInputBody"], "events" | "spans" | "stalls" | "pathMoves">
> & {
  readonly events: readonly Readonly<Schemas["EventBody"]>[];
  readonly spans: readonly Readonly<Schemas["SpanBody"]>[];
  readonly stalls?: readonly Readonly<Schemas["StallBody"]>[];
  readonly pathMoves?: readonly Readonly<Schemas["PathMoveBody"]>[];
};

/**
 * What a report's sending rejects with when it failed for good: the server refused it for a reason that
 * sending it again cannot change (the playback it names is gone). The reporter then stops; the
 * cause is what the server said.
 */
export class ReportRefused extends Error {
  override readonly cause: unknown;

  constructor(cause: unknown) {
    super("the server refused the play report for good");
    this.name = "ReportRefused";
    this.cause = cause;
  }
}

/**
 * Where a report goes: the playback its media token names, by the session's own authorization, or
 * by the headers given, as a Watch Together viewer's membership (D247 §2).
 */
export interface ReportTo {
  readonly mediaToken: string;
  readonly headers?: Readonly<Record<string, string>>;
  /** The page is going (hidden, or pagehide): the report is sent to survive it. */
  readonly isLeaving?: boolean;
}

/** What a report is answered with: the admin's stop, a lower quality to move to, or neither. */
export interface ReportAnswer {
  readonly stop?: { readonly message: string };
  readonly lowerQuality?: Schemas["LadderBody"];
}

/** Under keepalive's 64 KiB body limit, in characters (the body is text; a margin is kept). */
const keepaliveBodyMost = 48_000;

/**
 * Sends one play report for the playback the media token names, and answers what the server says:
 * that the playback was stopped (D243 §9), or a lower quality to move to (D247 §2). A refusal that
 * sending again cannot change (the playback is gone, the session is not allowed it: one mayPass
 * does not pass) rejects with ReportRefused, so the reporter stops; a failure that may pass (no
 * answer, a server busy or updating) rejects as it came, so the report goes again with the next.
 */
export async function sendReport(
  api: Api,
  to: ReportTo,
  report: PlayReport,
): Promise<ReportAnswer> {
  const answer = await api.POST("/playback/{token}/report", {
    params: { path: { token: to.mediaToken } },
    ...(to.headers === undefined ? {} : { headers: to.headers }),
    // keepalive lets the browser finish a report as the page goes, within its 64 KiB of body.
    keepalive: to.isLeaving === true && JSON.stringify(report).length <= keepaliveBodyMost,
    body: bodyOf(report),
  });
  try {
    throwIfRefused(answer);
    return answerOf(answer.data);
  } catch (cause) {
    if (cause instanceof ApiProblem && !mayPass(cause)) {
      throw new ReportRefused(cause);
    }
    throw cause;
  }
}

/** A report as the server takes it: its lists copied, and the ones it may lack left out. */
function bodyOf(report: PlayReport): Schemas["ReportInputBody"] {
  const { stalls, standstills, pathMoves, ...rest } = report;
  return {
    ...rest,
    events: [...report.events],
    spans: [...report.spans],
    ...(stalls === undefined ? {} : { stalls: [...stalls] }),
    ...(standstills === undefined || standstills === null ? {} : { standstills: [...standstills] }),
    ...(pathMoves === undefined ? {} : { pathMoves: [...pathMoves] }),
  };
}

/** A report's answer as a player reads it: what the server said, and nothing it did not. */
function answerOf(data: Schemas["ReportOutputBody"] | undefined): ReportAnswer {
  const stop = data?.stop ?? undefined;
  const lowerQuality = data?.lowerQuality ?? undefined;
  return {
    ...(stop === undefined ? {} : { stop }),
    ...(lowerQuality === undefined ? {} : { lowerQuality }),
  };
}

/** The last report number of each playback, by media token, kept across the player's remounts. */
const lastSeqByToken = new Map<string, number>();

/** Numbers one playback's reports on from its last, however many reporters it has had. */
export function reportSeqCounter(mediaToken: string): () => number {
  return () => {
    const next = (lastSeqByToken.get(mediaToken) ?? 0) + 1;
    lastSeqByToken.set(mediaToken, next);
    return next;
  };
}

/**
 * The codes of refusals that pass: a server busy, updating, or not answering its gateway while it
 * restarts. A report refused with one goes again with the next; a lost playback's new one is asked
 * for again.
 */
const passingRefusalCodes: ReadonlySet<string> = new Set([
  "internal",
  "migrating",
  "notAnswering",
  "rateLimited",
]);

/**
 * Whether a failure to reach the server may pass: no answer at all, a refusal that passes, or the
 * machine holding the film away, as it is for the seconds after the server restarts, until it is
 * heard again (the owner's test, 2026-10-18: a reopen asked 30 ms after the restart was told so, and
 * gave up). Judged by the server's code, never the status: a refusal of any other code is for good.
 */
export function mayPass(cause: unknown): boolean {
  if (cause instanceof ApiProblem) {
    const isNodeAway = cause.withCode("mediaUnreachable")?.detail?.reason === "nodeAway";
    return isNodeAway || passingRefusalCodes.has(cause.code);
  }
  return cause instanceof TypeError; // fetch's own failure: no answer at all
}
