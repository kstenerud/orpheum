// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { resumes } from "./router.ts";
import type { Membership } from "./together-storage.ts";
import { sourcesHere, writtenBeside } from "./test-sources.ts";
import { isSignedInOrMemberOf, whoIsHereOf } from "./who-is-here.ts";

/**
 * The sources that still ask of the session's token, or of a guest by link to play for, whether
 * anyone is there, each with how many and why it does not read who-is-here.ts: they run outside
 * React, before or around the page, or use the token's value itself, not who it says is here. One
 * more in any file, or one in a file not here, fails.
 */
const ownChecks: Readonly<Record<string, number>> = {
  // The one place.
  "who-is-here.ts": 1,
  // The token's change itself, a new session or none, which the tab's held reads are forgotten at.
  "app-hooks.ts": 1,
  // A request's Authorization header, made only with a token to put in it.
  "core-start.ts": 1,
  "kept-path.ts": 1,
  "signed-out-watch.ts": 2,
  "loader-core-log.ts": 1,
  // The page's live connection, opened with the token as its session's.
  "page-live.ts": 1,
  // Started outside React, around the page: the discovery's loader, the report of failures, the
  // transport, and the failure boundary, a class over the whole app.
  "discovery-start.ts": 3,
  "client-origin-run.ts": 1,
  "failure-reports.ts": 2,
  "transport-choice.ts": 1,
  "client-failed.tsx": 2,
  // The tests' services, signed in with the token a test gives.
  "test-services.tsx": 1,
};

const handWritten =
  /\b(?:useToken\(\)|token(?:\(\))?)\s*[!=]==?\s*undefined\b|\bundefined\s*[!=]==?\s*(?:useToken\(\)|\w*token\b)|useLinkGuest\(\)\s*[!=]==?/giu;

function sources(): readonly (readonly [string, string])[] {
  return [...sourcesHere(".ts"), ...sourcesHere(".tsx")];
}

const membership: Membership = { sessionId: 7, credential: "c" };

describe("who is here is decided in one place", () => {
  it("says a token is someone signed in, wherever they are and whatever this browser keeps", () => {
    expect(whoIsHereOf("t", { screen: "together" }, membership)).toBe("signedIn");
    expect(whoIsHereOf("t", { screen: "home" }, undefined)).toBe("signedIn");
  });

  it("says no token is a guest by link on their page, or anywhere while this browser keeps them a member", () => {
    expect(whoIsHereOf(undefined, { screen: "together" }, undefined)).toBe("linkGuest");
    expect(whoIsHereOf(undefined, { screen: "play", fileId: 3, start: resumes }, membership)).toBe(
      "linkGuest",
    );
  });

  it("says no token and no membership elsewhere is no one, signed out", () => {
    expect(whoIsHereOf(undefined, { screen: "home" }, undefined)).toBe("signedOut");
    expect(whoIsHereOf(undefined, { screen: "privacy" }, undefined)).toBe("signedOut");
  });

  it("says a page holds a sign-in or a membership by either alone, and a guest by link's page with neither holds nothing (D818 §2)", () => {
    expect(isSignedInOrMemberOf("t", undefined)).toBe(true);
    expect(isSignedInOrMemberOf(undefined, membership)).toBe(true);
    expect(isSignedInOrMemberOf(undefined, undefined)).toBe(false);
    expect(whoIsHereOf(undefined, { screen: "together" }, undefined)).toBe("linkGuest");
  });

  it("leaves the check to who-is-here.ts but where listed with its reason", () => {
    const here = sources();
    expect(here.length).toBeGreaterThan(100);
    expect(writtenBeside(here, handWritten, ownChecks)).toEqual([]);
  });

  it("finds the check written by hand, so the check above can fail", () => {
    const written: readonly (readonly [string, string])[] = [
      ["a.tsx", "const isSignedIn = useToken() !== undefined;"],
      ["b.tsx", "const isLinkGuest = token === undefined;"],
      ["c.ts", "if (session.token() !== undefined) {}"],
      ["d.tsx", "const isByLink = useLinkGuest() !== undefined;"],
      ["e.tsx", "return undefined === token;"],
    ];
    expect(writtenBeside(written, handWritten, {})).toEqual([
      "a.tsx: 1",
      "b.tsx: 1",
      "c.ts: 1",
      "d.tsx: 1",
      "e.tsx: 1",
    ]);
  });
});
