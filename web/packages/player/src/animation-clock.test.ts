// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { nextStepAfter, stepAtOrAfter } from "./animation-clock.ts";

describe("the clock every change in Simple's lines is drawn on (D689, D691)", () => {
  it("steps to its next step, a twentieth of a second on, after a time", () => {
    expect(nextStepAfter(737.4)).toBeCloseTo(737.45, 6);
    expect(nextStepAfter(737.42)).toBeCloseTo(737.45, 6);
  });

  it("takes a time a little short of a step, where a timer set for it wakes, as on it", () => {
    expect(nextStepAfter(737.399)).toBeCloseTo(737.45, 6);
    expect(nextStepAfter(737.392)).toBeCloseTo(737.45, 6);
    expect(nextStepAfter(737.38)).toBeCloseTo(737.4, 6);
  });

  it("draws a change due between two steps at the later, and one due on a step at it", () => {
    expect(stepAtOrAfter(739.462)).toBeCloseTo(739.5, 6);
    expect(stepAtOrAfter(739.5)).toBeCloseTo(739.5, 6);
  });
});
