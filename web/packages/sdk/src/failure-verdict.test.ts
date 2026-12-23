// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { DiscoveryUnanswered, KeyRefused, NotFound, TooMany } from "./discovery.ts";
import {
  isPathLost,
  NotTheServersOwn,
  Refusal,
  verdictOf,
  type FailureVerdict,
  type LostBy,
} from "./failure-verdict.ts";
import { ApiProblem } from "./problem.ts";
import { RtcUnconnected } from "./rtc-connect.ts";
import { BackOnline, RefusedForGood, TriesNoMoreHidden, Unreached } from "./rtc-reopen.ts";
import { ChannelClosedError, SilentRequestError } from "./rtc-request.ts";

const noPath = new RtcUnconnected({ ice: "failed", connection: "failed" }, "failed");
const channelClosed = new ChannelClosedError("/api/v1/titles", "closed");

/** A failure of the sdk's named kind made by another copy of the sdk: its class not this one's. */
function ofAnotherCopy(name: string): Error {
  const made = new Error("made by the loader's copy of the sdk");
  made.name = name;
  return made;
}

const lost = (by: LostBy): FailureVerdict => ({ kind: "lost", by });
const other: FailureVerdict = { kind: "other" };

describe("the one verdict on a failure (D805)", () => {
  it("reads each kind of failure one way, whoever asks", () => {
    const cases: readonly (readonly [string, unknown, FailureVerdict])[] = [
      // The path's loss.
      ["fetch's own failure", new TypeError("Failed to fetch"), lost("unreached")],
      ["a network error", new DOMException("failed", "NetworkError"), lost("unreached")],
      ["a timeout", new DOMException("timed out", "TimeoutError"), lost("timeout")],
      [
        "an answer's body cut off",
        new DOMException("Failed to read response body.", "EncodingError"),
        lost("unanswered"),
      ],
      ["the discovery unanswered", new DiscoveryUnanswered(), lost("timeout")],
      ["a channel closed", channelClosed, lost("unanswered")],
      ["a request silent", new SilentRequestError("/api/v1/titles"), lost("unanswered")],
      ["no WebRTC connection", noPath, lost("unconnected")],
      [
        "an offer reaching nothing",
        new Unreached(new TypeError("Failed to fetch")),
        lost("unconnected"),
      ],
      ["tries none while hidden", new TriesNoMoreHidden(), lost("unconnected")],
      ["given up, back online", new BackOnline(), lost("unconnected")],
      ["a channel closed in another copy", ofAnotherCopy("ChannelClosedError"), lost("unanswered")],
      [
        "a lost path behind a wrapper",
        new Error("reaching the core", { cause: noPath }),
        lost("unconnected"),
      ],
      [
        "every alternative lost",
        new AggregateError([new TypeError("Failed to fetch"), channelClosed]),
        lost("unreached"),
      ],
      // The server's refusal.
      ["a refusal", new ApiProblem({ code: "forbidden", message: "no" }), { kind: "refused" }],
      [
        "a direct path answering 502",
        new Refusal("https://v4.core.example answered 502", 502),
        { kind: "refused", status: 502 },
      ],
      ["a key refused", new KeyRefused("spent"), { kind: "refused" }],
      ["refused for good", new RefusedForGood("no"), { kind: "refused" }],
      ["no server found", new NotFound(), { kind: "refused" }],
      ["one too many", new TooMany("slowDown"), { kind: "refused" }],
      [
        "a refusal whose cause was a lost channel",
        new Refusal("refused", undefined, { cause: channelClosed }),
        { kind: "refused" },
      ],
      // An answer not the server's own.
      [
        "an answer not the server's own",
        new NotTheServersOwn("its tag does not hold"),
        { kind: "notItsOwn" },
      ],
      // The page's own abort.
      ["an abort", new DOMException("aborted", "AbortError"), { kind: "aborted" }],
      // Anything else, never the network's.
      ["a bug", new ReferenceError("RTCPeerConnection is not defined"), other],
      ["an error of no known kind", new Error("the answer is not the server's own"), other],
      ["nothing", undefined, other],
      ["no alternatives", new AggregateError([]), other],
      [
        "an alternative of no known kind beside a lost one",
        new AggregateError([new Error("refused"), new TypeError("Failed to fetch")]),
        other,
      ],
      [
        "every alternative of no known kind",
        new AggregateError([new Error("no path connected")]),
        other,
      ],
      [
        "a refusal beside a lost alternative and one of no known kind",
        new AggregateError([
          new Error("x"),
          noPath,
          new Refusal("https://lan.example answered 403", 403),
        ]),
        { kind: "refused", status: 403 },
      ],
    ];
    for (const [name, problem, verdict] of cases) {
      expect(verdictOf(problem), name).toEqual(verdict);
      expect(isPathLost(problem), name).toBe(verdict.kind === "lost");
    }
  });

  it("knows each of the sdk's lost kinds by the name its class gives it", () => {
    for (const each of [
      channelClosed,
      new SilentRequestError("/"),
      noPath,
      new Unreached(undefined),
      new TriesNoMoreHidden(),
      new BackOnline(),
      new DiscoveryUnanswered(),
    ]) {
      expect(verdictOf(ofAnotherCopy(each.name)), each.name).toEqual(verdictOf(each));
    }
  });

  it("ends on a failure that is its own cause", () => {
    const looped = new Error("looped");
    looped.cause = looped;
    expect(verdictOf(looped)).toEqual(other);
  });
});
