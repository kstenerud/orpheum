// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { markAfter, pauseMarkShownMs } from "./pause-mark.ts";

describe("the pause mark (D701 §2)", () => {
  const paused = { isPaused: true, hasEnded: false };
  const playing = { isPaused: false, hasEnded: false };

  it("marks a pause with the overlay hidden or partly shown, counting each afresh", () => {
    expect(markAfter(undefined, false, { ...paused, shown: "hidden" })).toEqual({
      count: 1,
      isShown: true,
    });
    expect(markAfter({ count: 1, isShown: false }, false, { ...paused, shown: "scrub" })).toEqual({
      count: 2,
      isShown: true,
    });
  });

  it("marks no pause while all of the overlay shows, nor the film's end", () => {
    expect(markAfter(undefined, false, { ...paused, shown: "full" })).toBeUndefined();
    expect(
      markAfter(undefined, false, { isPaused: true, hasEnded: true, shown: "hidden" }),
    ).toBeUndefined();
  });

  // The owner, 2026-12-13: "stays 0.5s".
  it("shows half a second before it fades", () => {
    expect(pauseMarkShownMs).toBe(500);
  });

  it("takes the mark away at once as the film plays", () => {
    const last = { count: 3, isShown: true };
    expect(markAfter(last, true, { ...playing, shown: "hidden" })).toBeUndefined();
  });
});
