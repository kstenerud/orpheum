// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { movedAt, movedPlaceOf, nextMoveOf } from "./line-move.ts";

describe("a line's move, read from its tag (D690)", () => {
  it("moves over the line's whole time where the tag names no times, or times of 0", () => {
    const wholeTime = { x: 10, y: 20, move: { x: 110, y: 220, from: 0, until: 4 } };
    expect(movedPlaceOf("move(10,20,110,220)", 4)).toStrictEqual(wholeTime);
    expect(movedPlaceOf("move(10,20,110,220,0,0)", 4)).toStrictEqual(wholeTime);
  });

  it("moves between the tag's times, swapped where they are the wrong way round", () => {
    const between = { x: 10, y: 20, move: { x: 110, y: 220, from: 0.5, until: 1.5 } };
    expect(movedPlaceOf("move(10,20,110,220,500,1500)", 4)).toStrictEqual(between);
    expect(movedPlaceOf("move(10,20,110,220,1500,500)", 4)).toStrictEqual(between);
  });

  it("reads no other tag", () => {
    expect(movedPlaceOf("pos(10,20)", 4)).toBeUndefined();
  });
});

describe("where a moving line stands (D690)", () => {
  const place = { x: 0.1, y: 0.2, alignment: 7 };
  const move = { x: 0.5, y: 0.6, from: 1, until: 3 };

  it("stands at its place before its move, part way during it, at its end after", () => {
    expect(movedAt(place, move, 0.5)).toStrictEqual(place);
    const halfway = movedAt(place, move, 2);
    expect(halfway.x).toBeCloseTo(0.3, 6);
    expect(halfway.y).toBeCloseTo(0.4, 6);
    expect(halfway.alignment).toBe(7);
    expect(movedAt(place, move, 5)).toStrictEqual({ x: 0.5, y: 0.6, alignment: 7 });
  });

  it("waits for its move's start, steps on the clock's tenths while it moves, and for nothing after", () => {
    expect(nextMoveOf(move, 10, 10.4)).toBe(11);
    expect(nextMoveOf(move, 10, 11.23)).toBeCloseTo(11.3, 6);
    expect(nextMoveOf(move, 10, 13)).toBeUndefined();
  });
});
