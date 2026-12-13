// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { stepAtOrAfter } from "./animation-clock.ts";

describe("the clock Simple's own timed changes are drawn on (D691, D693)", () => {
  it("steps a twentieth of a second apart", () => {
    expect(stepAtOrAfter(737.42)).toBeCloseTo(737.45, 6);
    expect(stepAtOrAfter(737.46)).toBeCloseTo(737.5, 6);
  });

  it("draws a change due between two steps at the later, and one due on a step at it", () => {
    expect(stepAtOrAfter(739.462)).toBeCloseTo(739.5, 6);
    expect(stepAtOrAfter(739.5)).toBeCloseTo(739.5, 6);
  });
});
