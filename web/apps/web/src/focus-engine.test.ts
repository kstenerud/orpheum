// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  nearestInDirection,
  nearestInNextRow,
  nearestOffTheLine,
  type Box,
  type Placed,
} from "./focus-engine.ts";
import { isArrowTheFields, type Caret } from "./focus-own-arrows.ts";

/** A 100-pixel tile at a row and column of a grid with 20-pixel gaps. */
function tile(row: number, column: number): Placed<string> {
  const left = column * 120;
  const top = row * 120;
  return {
    item: `${String(row)},${String(column)}`,
    box: { left, top, right: left + 100, bottom: top + 100 },
  };
}

const grid = [0, 1, 2].flatMap((row) => [0, 1, 2, 3].map((column) => tile(row, column)));

/** The box of the tile at row and column. */
function at(row: number, column: number): Box {
  return tile(row, column).box;
}

describe("the geometric focus search", () => {
  it("moves to the next tile each way, and nowhere past the grid's edge", () => {
    expect(nearestInDirection(at(1, 1), grid, "right")).toBe("1,2");
    expect(nearestInDirection(at(1, 1), grid, "left")).toBe("1,0");
    expect(nearestInDirection(at(1, 1), grid, "up")).toBe("0,1");
    expect(nearestInDirection(at(1, 1), grid, "down")).toBe("2,1");
    expect(nearestInDirection(at(0, 3), grid, "right")).toBeUndefined();
    expect(nearestInDirection(at(0, 0), grid, "up")).toBeUndefined();
  });

  it("goes straight on over a nearer tile off to the side", () => {
    const below: Placed<string> = {
      item: "below",
      box: { left: 0, top: 300, right: 100, bottom: 400 },
    };
    const nearerAside: Placed<string> = {
      item: "aside",
      box: { left: 250, top: 150, right: 350, bottom: 250 },
    };
    expect(nearestInDirection(at(0, 0), [nearerAside, below], "down")).toBe("below");
  });

  it("moves sideways only along its line, never up or down a row at a short row's end", () => {
    const shortRow = grid.filter((each) => each.item !== "2,2" && each.item !== "2,3");
    expect(nearestInDirection(at(2, 1), shortRow, "right")).toBeUndefined();
    expect(nearestInDirection(at(1, 3), grid, "right")).toBeUndefined();
    expect(nearestInDirection(at(2, 1), shortRow, "left")).toBe("2,0");
  });

  it("falls back off the line to the nearest that way, a step across weighing more Left and Right", () => {
    // A field at the right of a heading's line, the next line's field and button under it at the left.
    const codeField: Box = { left: 600, top: 0, right: 800, bottom: 40 };
    const nameField: Placed<string> = {
      item: "name",
      box: { left: 0, top: 60, right: 200, bottom: 100 },
    };
    const activate: Placed<string> = {
      item: "activate",
      box: { left: 220, top: 60, right: 320, bottom: 100 },
    };
    const farDown: Placed<string> = {
      item: "far down",
      box: { left: 400, top: 600, right: 500, bottom: 640 },
    };
    const lines = [nameField, activate, farDown];
    expect(nearestInDirection(codeField, lines, "left")).toBeUndefined();
    expect(nearestOffTheLine(codeField, lines, "left")).toBe("activate");
    expect(nearestOffTheLine(activate.box, lines, "left")).toBe("name");
    expect(nearestOffTheLine(codeField, lines, "right")).toBeUndefined();
    expect(nearestOffTheLine(at(0, 0), grid, "down")).toBe("1,0");
  });

  it("from a header tile goes down to the tile beneath it, not the first of the row", () => {
    const header: Box = { left: 360, top: -200, right: 460, bottom: -120 };
    expect(nearestInDirection(header, grid, "down")).toBe("0,3");
  });
});

describe("Down from a page's top line (D714 §2)", () => {
  /** A tool at the far right of the top line, over the grid's columns. */
  const farRight: Box = { left: 1000, top: -200, right: 1060, bottom: -160 };
  /** A row of two at the left, over the grid. */
  const shortRow: Placed<string>[] = [0, 1].map((column) => ({
    item: `short ${String(column)}`,
    box: { left: column * 120, top: -120, right: column * 120 + 100, bottom: -20 },
  }));

  it("lands in the short row under it, on its nearest across, not a longer row further down", () => {
    const page = [...shortRow, ...grid];
    // The search for any arrow skips the short row for the grid's tile straight below.
    expect(nearestInDirection(farRight, page, "down")).toBe("0,3");
    expect(nearestInNextRow(farRight, page, "down")).toBe("short 1");
  });

  it("lands in a full row on the tile beneath it, and finds nothing where nothing lies below", () => {
    expect(nearestInNextRow({ ...farRight, left: 360, right: 460 }, grid, "down")).toBe("0,3");
    expect(nearestInNextRow({ ...farRight, top: 400, bottom: 440 }, grid, "down")).toBeUndefined();
  });

  it("takes for the row each tile level with the nearest below, a tile a little lower among them", () => {
    const lower: Placed<string> = {
      item: "lower",
      box: { left: 900, top: -110, right: 1000, bottom: -10 },
    };
    expect(nearestInNextRow(farRight, [...shortRow, lower], "down")).toBe("lower");
  });
});

describe("Down and Up between rows of posters (D719)", () => {
  /** A long row of eight, a row of one at the left under it, and a long row of eight under that. */
  const longRow = (row: number): Placed<string>[] =>
    [0, 1, 2, 3, 4, 5, 6, 7].map((column) => tile(row, column));
  const rows = [...longRow(0), tile(1, 0), ...longRow(2)];

  it("goes Down from a far poster of a long row to the row of one under it, not the longer row past it", () => {
    // The search for any arrow passes the row of one for the poster straight below, two rows down.
    expect(nearestInDirection(at(0, 6), rows, "down")).toBe("2,6");
    expect(nearestInNextRow(at(0, 6), rows, "down")).toBe("1,0");
    expect(nearestInNextRow(at(1, 0), rows, "down")).toBe("2,0");
  });

  it("goes Up from a far poster of a long row to the row of one over it, the mirror of Down", () => {
    expect(nearestInDirection(at(2, 6), rows, "up")).toBe("0,6");
    expect(nearestInNextRow(at(2, 6), rows, "up")).toBe("1,0");
    expect(nearestInNextRow(at(1, 0), rows, "up")).toBe("0,0");
    expect(nearestInNextRow(at(0, 6), rows, "up")).toBeUndefined();
  });

  it("leaves a grid as it was: Down and Up land on the tile straight below and above", () => {
    expect(nearestInNextRow(at(0, 2), grid, "down")).toBe(
      nearestInDirection(at(0, 2), grid, "down"),
    );
    expect(nearestInNextRow(at(2, 3), grid, "up")).toBe(nearestInDirection(at(2, 3), grid, "up"));
    expect(nearestInNextRow(at(2, 3), grid, "up")).toBe("1,3");
  });
});

/** A one-line field holding three characters, its caret at. */
function caretAt(at: number, end = at): Caret {
  return { isSingleLine: true, selectionStart: at, selectionEnd: end, valueLength: 3 };
}

describe("an arrow in a text field", () => {
  it("is the field's inside the value, and ours at the end it points to", () => {
    expect(isArrowTheFields("left", caretAt(1))).toBe(true);
    expect(isArrowTheFields("right", caretAt(1))).toBe(true);
    expect(isArrowTheFields("left", caretAt(0))).toBe(false);
    expect(isArrowTheFields("right", caretAt(3))).toBe(false);
    expect(isArrowTheFields("right", caretAt(0))).toBe(true);
  });

  it("is the field's while a selection is made, and where the field has no caret", () => {
    expect(isArrowTheFields("left", caretAt(0, 3))).toBe(true);
    const noCaret: Caret = {
      isSingleLine: true,
      selectionStart: undefined,
      selectionEnd: undefined,
      valueLength: 2,
    };
    expect(isArrowTheFields("left", noCaret)).toBe(true);
  });

  it("is always ours up and down from one line, and at the ends from several", () => {
    expect(isArrowTheFields("up", caretAt(1))).toBe(false);
    expect(isArrowTheFields("down", caretAt(1))).toBe(false);
    const lines: Caret = { ...caretAt(1), isSingleLine: false };
    expect(isArrowTheFields("up", lines)).toBe(true);
    expect(isArrowTheFields("down", { ...lines, selectionStart: 3, selectionEnd: 3 })).toBe(false);
    expect(isArrowTheFields("up", { ...lines, selectionStart: 0, selectionEnd: 0 })).toBe(false);
  });
});
