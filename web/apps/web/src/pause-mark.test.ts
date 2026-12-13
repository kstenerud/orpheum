// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { markAfter } from "./pause-mark.ts";

describe("the pause mark (D701 §2)", () => {
  const paused = { isPaused: true, hasEnded: false };
  const playing = { isPaused: false, hasEnded: false };

  // The owner, 2026-12-13: "The pause pill should show even with the overlay present": what the
  // overlay shows is no part of it.
  it("marks every pause, counting each afresh", () => {
    expect(markAfter(undefined, false, paused)).toEqual({ count: 1 });
    expect(markAfter({ count: 1 }, false, paused)).toEqual({ count: 2 });
  });

  it("marks no film's end", () => {
    expect(markAfter(undefined, false, { isPaused: true, hasEnded: true })).toBeUndefined();
  });

  it("takes the mark away at once as the film plays", () => {
    expect(markAfter({ count: 3 }, true, playing)).toBeUndefined();
  });
});
