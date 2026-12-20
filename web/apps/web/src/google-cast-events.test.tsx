// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { reportFailure, sendFailuresTo } from "@orpheum/sdk/problem";
import { afterEach, describe, expect, it, vi } from "vitest";

import { guestCastOf, openGuestReceiverBy, type GuestCastWays } from "./google-cast.ts";
import { chromeHints, givenCastSdk, givenHints, grant } from "./test-google-cast.ts";

afterEach(() => {
  Reflect.deleteProperty(navigator, "userAgentData");
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sendFailuresTo(() => undefined);
});

/** The ways of a page under a discovery's loader to cast to a Google Cast device, its grant grant. */
function waysUnderTheLoader(): GuestCastWays {
  const ways = guestCastOf(
    {
      castReceiverAppId: "ABCD1234",
      askGuestCastGrant: async () => {
        await Promise.resolve();
        return grant;
      },
      throughDiscovery: {
        clientApi: "https://discovery.example/api",
        coreId: "core-1",
        fingerprint: "fp-1",
      },
    },
    globalThis.location.origin,
  );
  if (ways === undefined) {
    throw new Error("no ways to cast");
  }
  return ways;
}

/** What the core's log is sent of each failure reported from now on: its line and what failed. */
function sentToTheLog(): (readonly [string, string | undefined])[] {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const sent: (readonly [string, string | undefined])[] = [];
  sendFailuresTo((text, _level, facts) => sent.push([text, facts?.whatFailed]));
  return sent;
}

describe("a cast to a Google Cast device that fails (VQ482)", () => {
  // The owner's Mac, 2026-12-12: the receiver signed in and connected for the Mac's grant, yet the
  // page heard no ready, and its log line said nothing of which session it listened on or heard.
  it("carries the attempt's Cast events to the core's log with its failure: the request, the session, its listening, the grant's sending, each message's type, and never the grant", async () => {
    givenHints(chromeHints);
    vi.useFakeTimers();
    givenCastSdk(vi.stubGlobal);
    const sent = sentToTheLog();
    const failure = openGuestReceiverBy(waysUnderTheLoader(), {
      locator: "locator-1",
      showsLog: false,
    }).catch((cause: unknown) => cause);
    await vi.advanceTimersByTimeAsync(60_000);
    reportFailure(await failure);
    // The page's finish with the session is noted at once, as it leaves without waiting (D686 §2),
    // and the failure after it.
    expect(sent).toHaveLength(2);
    expect(sent[0]?.[0]).toMatch(
      /^Cast: finished with session s\d+: its done went: the session left$/u,
    );
    const [line, whatFailed] = sent[1] ?? ["", undefined];
    expect(line).toContain("did not say it was ready in time");
    // The page's done is noted at once, its leave after it (D686 §2).
    expect(whatFailed).toMatch(
      /^cast events, ms from the ask: .*\+0 request; .*\+0 current s\d+; .*listen s\d+; .*sent guest s\d+; .*done s\d+/u,
    );
    expect(whatFailed).not.toContain(grant);
  });

  it("names the type of each message the receiver sent the page, and the session it came on", async () => {
    givenHints(chromeHints);
    const device = givenCastSdk(vi.stubGlobal);
    const sent = sentToTheLog();
    const failure = openGuestReceiverBy(waysUnderTheLoader(), {
      locator: "locator-1",
      showsLog: false,
    }).catch((cause: unknown) => cause);
    await vi.waitFor(() => {
      expect(device.sent).toHaveLength(1);
    });
    vi.useFakeTimers();
    device.say({ type: "failed", reason: "the core refused the device's live connection" });
    reportFailure(await failure);
    // The page's done is noted at once, its leave after it (D686 §2).
    expect(sent[0]?.[1]).toMatch(/heard failed s\d+; .*done s\d+/u);
    expect(sent[0]?.[1]).not.toContain("refused");
  });
});
