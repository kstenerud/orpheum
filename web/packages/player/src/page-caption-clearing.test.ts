// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { clearedOf } from "./page-caption-clearing.ts";

describe("a placed line moved clear of the lines put before it (D660)", () => {
  const picture = { left: 0, top: 0, width: 1000, height: 500 };
  const boxAt = (
    left: number,
    top: number,
  ): { left: number; top: number; width: number; height: number } => ({
    left,
    top,
    width: 200,
    height: 40,
  });

  it("moves a line overlapping one before it just clear, downward from the top row", () => {
    expect(clearedOf({ box: boxAt(100, 60), isUpward: false }, [boxAt(150, 50)], picture)).toBe(30);
  });

  it("moves nothing that overlaps nothing, nor a line that only touches another", () => {
    expect(clearedOf({ box: boxAt(400, 60), isUpward: false }, [boxAt(100, 50)], picture)).toBe(0);
    expect(clearedOf({ box: boxAt(100, 90), isUpward: false }, [boxAt(100, 50)], picture)).toBe(0);
  });

  it("moves a line past a chain of lines, each it meets in turn", () => {
    const chain = [boxAt(100, 50), boxAt(100, 90), boxAt(250, 130)];
    expect(clearedOf({ box: boxAt(150, 60), isUpward: false }, chain, picture)).toBe(110);
  });

  it("moves a bottom-row line upward", () => {
    expect(clearedOf({ box: boxAt(100, 420), isUpward: true }, [boxAt(100, 440)], picture)).toBe(
      -20,
    );
  });

  it("tries the other way when its own cannot clear on the picture", () => {
    expect(clearedOf({ box: boxAt(100, 440), isUpward: false }, [boxAt(100, 450)], picture)).toBe(
      -30,
    );
  });

  it("stays on the picture, at its own way's last place there, when neither way clears", () => {
    const tall = { left: 0, top: 0, width: 1000, height: 480 };
    expect(clearedOf({ box: boxAt(100, 440), isUpward: false }, [tall], picture)).toBe(0);
    // Down it passes two lines, then meets one reaching the picture's foot; up it would leave the top.
    const stack = [boxAt(100, 0), boxAt(100, 40), { left: 0, top: 80, width: 1000, height: 420 }];
    expect(clearedOf({ box: boxAt(100, 30), isUpward: false }, stack, picture)).toBe(50);
  });
});
