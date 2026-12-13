// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { degreesAt, isTurning, turningsOf, turnTimesOf } from "./line-turn.ts";

describe("a line's turns over its time, read from its transforms (D699 §5)", () => {
  it("turns over the line's whole time where the transform names no times, or times of 0", () => {
    const whole = { degrees: 90, from: 0, until: 4, acceleration: 1 };
    expect(turningsOf("{\\t(\\frz90)}Words", 4)).toStrictEqual([whole]);
    expect(turningsOf("{\\t(0,0,\\frz90)}Words", 4)).toStrictEqual([whole]);
  });

  it("reads a transform's times, and its acceleration with or without them", () => {
    expect(turningsOf("{\\t(500,1500,\\fr45)}Words", 4)).toStrictEqual([
      { degrees: 45, from: 0.5, until: 1.5, acceleration: 1 },
    ]);
    expect(turningsOf("{\\t(500,1500,2,\\frz45)}Words", 4)).toStrictEqual([
      { degrees: 45, from: 0.5, until: 1.5, acceleration: 2 },
    ]);
    expect(turningsOf("{\\t(0.5,\\frz45)}Words", 4)).toStrictEqual([
      { degrees: 45, from: 0, until: 4, acceleration: 0.5 },
    ]);
  });

  it("reads each transform before the words, in order, and none that turns nothing or comes after", () => {
    const text =
      "{\\t(0,1000,\\frz90)\\t(0,500,\\frx30\\c&H0000FF&)}{\\t(2000,3000,\\frz0)}Wo{\\t(\\frz9)}rds";
    expect(turningsOf(text, 4)).toStrictEqual([
      { degrees: 90, from: 0, until: 1, acceleration: 1 },
      { degrees: 0, from: 2, until: 3, acceleration: 1 },
    ]);
    expect(turningsOf("{\\frz30}Words", 4)).toStrictEqual([]);
  });
});

describe("where a turning line stands (D699 §5)", () => {
  const turningTwice = {
    degrees: 10,
    pivot: undefined,
    turnings: [
      { degrees: 90, from: 1, until: 3, acceleration: 1 },
      { degrees: 0, from: 3, until: 4, acceleration: 1 },
    ],
  };

  it("stands at its start's degrees before, part way during each turning, each from the last", () => {
    expect(degreesAt(turningTwice, 0.5)).toBe(10);
    expect(degreesAt(turningTwice, 2)).toBeCloseTo(50, 6);
    expect(degreesAt(turningTwice, 3.5)).toBeCloseTo(45, 6);
    expect(degreesAt(turningTwice, 5)).toBe(0);
  });

  it("goes by its acceleration's power of the time gone", () => {
    const slowFirst = {
      degrees: 0,
      pivot: undefined,
      turnings: [{ degrees: 80, from: 0, until: 2, acceleration: 2 }],
    };
    expect(degreesAt(slowFirst, 1)).toBeCloseTo(20, 6);
  });

  it("is given to the browser at each turning's ends, and at eight points along an uneven one", () => {
    expect(turnTimesOf(turningTwice)).toStrictEqual([1, 3, 3, 4]);
    const uneven = {
      degrees: 0,
      pivot: undefined,
      turnings: [{ degrees: 80, from: 0, until: 2, acceleration: 2 }],
    };
    expect(turnTimesOf(uneven)).toStrictEqual([0, 2, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75]);
  });

  it("turns over its time only with a turning", () => {
    expect(isTurning(turningTwice)).toBe(true);
    expect(isTurning({ degrees: 30, pivot: undefined })).toBe(false);
    expect(isTurning(undefined)).toBe(false);
  });
});
