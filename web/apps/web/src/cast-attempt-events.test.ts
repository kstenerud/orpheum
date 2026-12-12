// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  beginCastAttempt,
  castAttemptEventsKept,
  castAttemptEventsText,
  castSessionMark,
  noteCastEvent,
} from "./cast-attempt-events.ts";

afterEach(() => {
  vi.useRealTimers();
});

describe("a cast attempt's events (VQ482)", () => {
  it("are the attempt's own, each at its time from the ask, those of the attempt before let go", () => {
    vi.useFakeTimers();
    noteCastEvent("of the attempt before");
    beginCastAttempt();
    noteCastEvent("request");
    vi.advanceTimersByTime(3120);
    noteCastEvent("STARTED s1");
    expect(castAttemptEventsText()).toBe(
      "cast events, ms from the ask: +0 request; +3120 STARTED s1",
    );
  });

  it("keep their last within the core's bound, after an ellipsis where earlier ones are left out", () => {
    beginCastAttempt();
    for (let count = 0; count < castAttemptEventsKept + 60; count += 1) {
      noteCastEvent(`event ${String(count)} of a long attempt`);
    }
    const text = castAttemptEventsText();
    expect(text).toHaveLength(500);
    expect(text).toMatch(/^cast events, ms from the ask: …/u);
    expect(text).toMatch(
      new RegExp(`event ${String(castAttemptEventsKept + 59)} of a long attempt$`, "u"),
    );
  });

  it("name a session by a mark of its object alone, never its id, so two objects are told apart", () => {
    const first = { id: "7f3a9c0e-11aa-4bd2-9e0f-123456789abc" };
    const second = { id: "7f3a9c0e-11aa-4bd2-9e0f-123456789abc" };
    const firstMark = castSessionMark(first);
    expect(firstMark).toMatch(/^s\d+$/u);
    expect(castSessionMark(second)).toMatch(/^s\d+$/u);
    expect(castSessionMark(second)).not.toBe(firstMark);
    expect(castSessionMark(first)).toBe(firstMark);
    expect(castSessionMark(null)).toBe("none");
  });
});
