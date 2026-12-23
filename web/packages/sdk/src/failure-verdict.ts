// SPDX-License-Identifier: MPL-2.0

/**
 * What a failure says of the way to the server, the one reading of it (D805): whether the path to
 * the server is lost, the server refused, an answer came that is not the server's own, the page
 * stopped it itself, or none of these. Every question the client asks of a failure (whether the
 * network is to blame, whether a lost path is waited out, whether a request goes again on another
 * path or a new connection, whether a failure may pass, what a person is told) is answered from this
 * verdict, so no two of them can read the same failure two ways: four readings did, and disagreed
 * (the owner, 2026-12-23).
 */

/**
 * How a lost path was lost: a request that reached nothing, as fetch's TypeError (a refused
 * connection, a name that does not resolve, a blocked local-network request) says (unreached); a
 * WebRTC request whose answer never came or never ended, its channel silent, closed or failed
 * (unanswered); no WebRTC connection to carry it, never made, given up or not tried for while the
 * page is hidden (unconnected); or no answer within a bound (timeout).
 */
export type LostBy = "unreached" | "unanswered" | "unconnected" | "timeout";

/**
 * A failure's verdict (D805): the path is lost, and how; the server, or the page's check of what it
 * answered, refused, with the HTTP status where one was answered; an answer came that is not the
 * server's own; the page aborted it; or other, a failure of the page's own (a bug, a browser
 * lacking what the page needs) or of a kind none of these names, which is never taken for the
 * network's.
 */
export type FailureVerdict =
  | { readonly kind: "lost"; readonly by: LostBy }
  | { readonly kind: "refused"; readonly status?: number }
  | { readonly kind: "notItsOwn" }
  | { readonly kind: "aborted" }
  | { readonly kind: "other" };

/**
 * A refusal: the server answered, or the page's check of what it answered said no, so a new
 * connection would not change it. status is the HTTP status it answered with, where one was.
 */
export class Refusal extends Error {
  constructor(
    message: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** An answer that is not the server's own: its key, signature or tag does not hold. */
export class NotTheServersOwn extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotTheServersOwn";
  }
}

/**
 * The failures of the sdk's own ways to the server that are the path's loss, by the name each
 * carries, so a failure made by another copy of the sdk is known too: under a discovery's loader a
 * request is carried, and fails, in the loader's copy, whose classes are not the core's client's
 * where the two are of different builds. Each class sets its name; failure-verdict.test.ts holds
 * each to its entry here.
 */
const lostByName: ReadonlyMap<string, LostBy> = new Map<string, LostBy>([
  ["SilentRequestError", "unanswered"],
  ["ChannelClosedError", "unanswered"],
  ["RtcUnconnected", "unconnected"],
  ["Unreached", "unconnected"],
  ["TriesNoMoreHidden", "unconnected"],
  ["BackOnline", "unconnected"],
  ["DiscoveryUnanswered", "timeout"],
]);

/**
 * How a non-lost alternative of an AggregateError outranks another as the whole's verdict: what the
 * server said first, then an answer not its own, then anything else, and the page's own abort last.
 */
const notLostRank: Readonly<Record<Exclude<FailureVerdict["kind"], "lost">, number>> = {
  refused: 0,
  notItsOwn: 1,
  other: 2,
  aborted: 3,
};

/** How deep behind a failure its causes and alternatives are read. */
const depthMost = 16;

/**
 * The verdict on problem (D805). A failure of a kind this knows is what its kind says, whatever is
 * behind it, for it is the nearer word on what happened: a refusal whose cause was a lost channel
 * is a refusal. One of no known kind is what its cause is, as a wrapper naming where a failure
 * happened is; with none, it is other. An AggregateError, every alternative having failed, is lost
 * only when every alternative was lost, by how the first was; else it is the most telling of the
 * others (notLostRank). A TypeError is fetch's own failure: a bug that throws one cannot be told
 * from it.
 */
export function verdictOf(problem: unknown, depth = 0): FailureVerdict {
  const own = ownVerdictOf(problem, depth);
  if (own !== undefined) {
    return own;
  }
  return problem instanceof Error && problem.cause !== undefined && depth < depthMost
    ? verdictOf(problem.cause, depth + 1)
    : { kind: "other" };
}

/** Whether problem is the path's loss (verdictOf): the one test of whether the network is to blame. */
export function isPathLost(problem: unknown): boolean {
  return verdictOf(problem).kind === "lost";
}

/** The verdict problem's own kind gives, undefined for a kind this does not know. */
function ownVerdictOf(problem: unknown, depth: number): FailureVerdict | undefined {
  if (problem instanceof DOMException) {
    return domExceptionVerdictOf(problem.name);
  }
  if (problem instanceof AggregateError) {
    return aggregateVerdictOf(Array.from<unknown>(problem.errors), depth);
  }
  if (problem instanceof Refusal) {
    return problem.status === undefined
      ? { kind: "refused" }
      : { kind: "refused", status: problem.status };
  }
  if (problem instanceof NotTheServersOwn) {
    return { kind: "notItsOwn" };
  }
  if (problem instanceof TypeError) {
    return { kind: "lost", by: "unreached" };
  }
  const by = problem instanceof Error ? lostByName.get(problem.name) : undefined;
  return by === undefined ? undefined : { kind: "lost", by };
}

/**
 * A DOMException's verdict by its name: a timeout and a network error lost, an abort the page's. An
 * EncodingError is an answer whose body could not be read to its end, its stream failed under it, as
 * when its WebRTC channel closed mid-answer: the browsers reject such a read with the stream's own
 * failure or a TypeError, happy-dom with an EncodingError that drops the cause (idiosyncrasies.md).
 */
function domExceptionVerdictOf(name: string): FailureVerdict {
  switch (name) {
    case "TimeoutError":
      return { kind: "lost", by: "timeout" };
    case "NetworkError":
      return { kind: "lost", by: "unreached" };
    case "EncodingError":
      return { kind: "lost", by: "unanswered" };
    case "AbortError":
      return { kind: "aborted" };
    default:
      return { kind: "other" };
  }
}

/** The verdict on alternatives that all failed (verdictOf). */
function aggregateVerdictOf(alternatives: readonly unknown[], depth: number): FailureVerdict {
  if (depth >= depthMost || alternatives.length === 0) {
    return { kind: "other" };
  }
  const verdicts = alternatives.map((each) => verdictOf(each, depth + 1));
  let telling: Exclude<FailureVerdict, { kind: "lost" }> | undefined;
  for (const each of verdicts) {
    if (
      each.kind !== "lost" &&
      (telling === undefined || notLostRank[each.kind] < notLostRank[telling.kind])
    ) {
      telling = each;
    }
  }
  return telling ?? verdicts[0] ?? { kind: "other" };
}
