// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { sessionUnderLoader, type LoaderSession } from "./loader-interface.ts";
import { createSession } from "./session.ts";

describe("sessionUnderLoader", () => {
  it("answers what a loader older than minor 8 lacks: no admin known, and nothing thrown", () => {
    // v0.8.17's loader under v0.8.18's client: a black page (the owner's production, 2026-11-29).
    const older: LoaderSession = { ...createSession(undefined) };
    Reflect.deleteProperty(older, "isKnownAdmin");
    const session = sessionUnderLoader({ session: older });
    expect(session.isKnownAdmin()).toBe(false);
    expect(session.token()).toBeUndefined();
  });

  it("keeps what a loader of minor 8 knows", () => {
    const kept = createSession(undefined);
    kept.noteKnownAs("person", true);
    expect(sessionUnderLoader({ session: kept }).isKnownAdmin()).toBe(true);
  });
});
