// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { footTurnChangeOf, placedChangeOf } from "./line-animation.ts";

/** A line placed with its top left at a tenth of the picture across and a fifth down. */
const place = { x: 0.1, y: 0.2, alignment: 7 };

/** A move to half and three fifths of the picture, from 1 s to 3 s of its line. */
const move = { x: 0.5, y: 0.6, from: 1, until: 3 };

/** How a line is drawn: at its start, on a picture 1000 by 500, its alignment's point its corner. */
const drawnAtStart = {
  seconds: 0,
  picture: { width: 1000, height: 500 },
  anchor: "translate(0%, 0%)",
};

describe("a placed line's move as the browser animates it (D699 §1)", () => {
  it("holds still before its move, goes evenly by its times to its end, and holds after", () => {
    expect(placedChangeOf({ at: { ...place, move }, turn: undefined }, drawnAtStart)).toEqual({
      property: "transform",
      keyframes: [
        { offset: 0, transform: "translate(0px, 0px) rotate(0deg) translate(0%, 0%)" },
        { offset: 1 / 3, transform: "translate(0px, 0px) rotate(0deg) translate(0%, 0%)" },
        { offset: 1, transform: "translate(400px, 200px) rotate(0deg) translate(0%, 0%)" },
      ],
      durationMs: 3000,
    });
  });

  it("goes from where the line stands as it is drawn, part way through its move", () => {
    const change = placedChangeOf(
      { at: { ...place, move }, turn: undefined },
      { ...drawnAtStart, seconds: 2 },
    );
    expect(change?.keyframes.map((keyframe) => keyframe["transform"])).toEqual([
      "translate(-200px, -100px) rotate(0deg) translate(0%, 0%)",
      "translate(-200px, -100px) rotate(0deg) translate(0%, 0%)",
      "translate(200px, 100px) rotate(0deg) translate(0%, 0%)",
    ]);
  });

  it("gives no animation for a line that neither moves nor turns over its time", () => {
    const turned = { degrees: 30, pivot: undefined };
    expect(placedChangeOf({ at: place, turn: turned }, drawnAtStart)).toBeUndefined();
  });
});

describe("a line's turn over its time as the browser animates it (D699 §1, §5)", () => {
  it("turns evenly between its transform's times, about its own point", () => {
    const turn = {
      degrees: 0,
      pivot: undefined,
      turnings: [{ degrees: 90, from: 0.5, until: 1.5, acceleration: 1 }],
    };
    expect(placedChangeOf({ at: place, turn }, drawnAtStart)).toEqual({
      property: "transform",
      keyframes: [
        { offset: 0, transform: "translate(0px, 0px) rotate(0deg) translate(0%, 0%)" },
        { offset: 1 / 3, transform: "translate(0px, 0px) rotate(0deg) translate(0%, 0%)" },
        { offset: 1, transform: "translate(0px, 0px) rotate(-90deg) translate(0%, 0%)" },
      ],
      durationMs: 1500,
    });
  });

  it("gives an uneven turn as eight even pieces along its curve", () => {
    const turn = {
      degrees: 0,
      pivot: undefined,
      turnings: [{ degrees: 80, from: 0, until: 2, acceleration: 2 }],
    };
    const keyframes = placedChangeOf({ at: place, turn }, drawnAtStart)?.keyframes ?? [];
    expect(keyframes.map((keyframe) => keyframe.offset)).toEqual([
      0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1,
    ]);
    // Half its time gone, a quarter of its way: slow first.
    expect(keyframes[4]?.["transform"]).toBe(
      "translate(0px, 0px) rotate(-20deg) translate(0%, 0%)",
    );
  });

  it("moves and turns a line about its \\org as one transform, the move inside the turn", () => {
    const turn = {
      degrees: 0,
      pivot: { x: 0.5, y: 0.5 },
      turnings: [{ degrees: 90, from: 0, until: 2, acceleration: 1 }],
    };
    const change = placedChangeOf({ at: { ...place, move }, turn }, drawnAtStart);
    expect(change?.keyframes).toEqual([
      { offset: 0, transform: "rotate(0deg) translate(0px, 0px) translate(0%, 0%)" },
      { offset: 1 / 3, transform: "rotate(-45deg) translate(0px, 0px) translate(0%, 0%)" },
      { offset: 2 / 3, transform: "rotate(-90deg) translate(200px, 100px) translate(0%, 0%)" },
      { offset: 1, transform: "rotate(-90deg) translate(400px, 200px) translate(0%, 0%)" },
    ]);
  });

  it("turns a line at the foot about its bottom's middle, from its own degrees", () => {
    const turn = {
      degrees: 10,
      pivot: undefined,
      turnings: [{ degrees: 90, from: 0, until: 1, acceleration: 1 }],
    };
    expect(footTurnChangeOf(turn)).toEqual({
      property: "transform",
      keyframes: [
        { offset: 0, transform: "rotate(-10deg)" },
        { offset: 1, transform: "rotate(-90deg)" },
      ],
      durationMs: 1000,
    });
    expect(footTurnChangeOf({ degrees: 10, pivot: undefined })).toBeUndefined();
  });
});
