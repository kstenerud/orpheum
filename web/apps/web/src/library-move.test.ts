// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  favoriteToggledOrder,
  hasMoved,
  isFavorite,
  orderOfReached,
  placeMove,
  stepMove,
  steppedOrder,
  takeLibrary,
  type LibraryMove,
  type MoveStep,
} from "./library-move.ts";
import type { LibraryOrder } from "./navigation-places.ts";

/** Five libraries, the first three the person's favorites. */
const order: LibraryOrder = { libraryIds: [1, 2, 3, 4, 5], favoriteCount: 3 };

/** An order as a person reads the list: its ids, a "|" where the line is. */
function drawn(shown: LibraryOrder): string {
  const ids = shown.libraryIds.map(String);
  return [...ids.slice(0, shown.favoriteCount), "|", ...ids.slice(shown.favoriteCount)].join(" ");
}

/** Library libraryId taken out of order. */
function taken(libraryId: number, from: LibraryOrder = order): LibraryMove {
  const move = takeLibrary(from, libraryId);
  if (move === undefined) {
    throw new Error(`the order does not name library ${String(libraryId)}`);
  }
  return move;
}

/** The move after each of steps, in turn. */
function stepped(move: LibraryMove, steps: readonly MoveStep[]): LibraryMove {
  return steps.reduce(stepMove, move);
}

describe("a move of a library in the person's order (D722 §5)", () => {
  it("takes a library the order names, and none it does not", () => {
    expect(taken(2).order).toBe(order);
    expect(takeLibrary(order, 9)).toBeUndefined();
  });

  it("steps a library past its neighbour, and leaves the first at the top and the last at the foot", () => {
    expect(drawn(stepMove(taken(2), "up").order)).toBe("2 1 3 | 4 5");
    expect(drawn(stepMove(taken(1), "down").order)).toBe("2 1 3 | 4 5");
    expect(drawn(stepMove(taken(1), "up").order)).toBe("1 2 3 | 4 5");
    expect(drawn(stepMove(taken(5), "down").order)).toBe("1 2 3 | 4 5");
    expect(drawn(stepMove(taken(5), "up").order)).toBe("1 2 3 | 5 4");
  });

  it("crosses the line in a step of its own, which adds or removes a favorite and moves no other library", () => {
    const down = stepMove(taken(3), "down");
    expect(drawn(down.order)).toBe("1 2 | 3 4 5");
    expect(drawn(stepMove(down, "down").order)).toBe("1 2 | 4 3 5");
    const up = stepMove(taken(4), "up");
    expect(drawn(up.order)).toBe("1 2 3 4 | 5");
    expect(drawn(stepMove(up, "up").order)).toBe("1 2 4 3 | 5");
  });

  it("carries a library from one end to the other and back to where it was taken", () => {
    const toFoot = stepped(taken(1), ["down", "down", "down", "down", "down"]);
    expect(drawn(toFoot.order)).toBe("2 3 | 4 5 1");
    expect(hasMoved(toFoot)).toBe(true);
    const back = stepped(toFoot, ["up", "up", "up", "up", "up"]);
    expect(drawn(back.order)).toBe("1 2 3 | 4 5");
    expect(hasMoved(back)).toBe(false);
  });

  it("makes the last library a favorite of none, and the only favorite none", () => {
    const none: LibraryOrder = { libraryIds: [1, 2], favoriteCount: 0 };
    expect(drawn(stepMove(taken(1, none), "up").order)).toBe("1 | 2");
    expect(drawn(stepMove(taken(2, none), "up").order)).toBe("| 2 1");
    const one: LibraryOrder = { libraryIds: [1, 2], favoriteCount: 1 };
    expect(drawn(stepMove(taken(1, one), "down").order)).toBe("| 1 2");
  });

  it("places a library where a pointer names: after that many of the others, on the line's side it is over", () => {
    expect(drawn(placeMove(taken(5), 0, true).order)).toBe("5 1 2 3 | 4");
    expect(drawn(placeMove(taken(1), 4, false).order)).toBe("2 3 | 4 5 1");
    // Just where the line is, the side is the pointer's.
    expect(drawn(placeMove(taken(5), 3, true).order)).toBe("1 2 3 5 | 4");
    expect(drawn(placeMove(taken(5), 3, false).order)).toBe("1 2 3 | 5 4");
    expect(drawn(placeMove(taken(2), 2, true).order)).toBe("1 3 2 | 4 5");
    expect(drawn(placeMove(taken(2), 2, false).order)).toBe("1 3 | 2 4 5");
    // Away from the line the side follows the place, whatever the pointer says of the line.
    expect(drawn(placeMove(taken(5), 1, false).order)).toBe("1 5 2 3 | 4");
    expect(drawn(placeMove(taken(1), 3, true).order)).toBe("2 3 | 4 1 5");
  });

  it("takes a place past either end as the end, and places from where the move stands, not where it began", () => {
    expect(drawn(placeMove(taken(3), -2, true).order)).toBe("3 1 2 | 4 5");
    expect(drawn(placeMove(taken(3), 99, false).order)).toBe("1 2 | 4 5 3");
    const twice = placeMove(placeMove(taken(3), 4, false), 0, true);
    expect(drawn(twice.order)).toBe("3 1 2 | 4 5");
    expect(twice.takenFrom).toBe(order);
  });

  it("keeps the order it was taken from, which a cancel goes back to", () => {
    const moved = stepped(taken(4), ["up", "up"]);
    expect(drawn(moved.takenFrom)).toBe("1 2 3 | 4 5");
    expect(hasMoved(moved)).toBe(true);
    expect(hasMoved(taken(4))).toBe(false);
  });
});

describe("the named actions on a library (D722 §5)", () => {
  it("move it up and down a step, across the line as a step", () => {
    expect(drawn(steppedOrder(order, 4, "up"))).toBe("1 2 3 4 | 5");
    expect(drawn(steppedOrder(order, 3, "down"))).toBe("1 2 | 3 4 5");
    expect(drawn(steppedOrder(order, 2, "down"))).toBe("1 3 2 | 4 5");
    expect(steppedOrder(order, 9, "up")).toBe(order);
  });

  it("add it to the favorites at their foot, and remove it to the first place below the line", () => {
    expect(isFavorite(order, 3)).toBe(true);
    expect(isFavorite(order, 4)).toBe(false);
    expect(isFavorite(order, 9)).toBe(false);
    expect(drawn(favoriteToggledOrder(order, 5))).toBe("1 2 3 5 | 4");
    expect(drawn(favoriteToggledOrder(order, 1))).toBe("2 3 | 1 4 5");
    expect(drawn(favoriteToggledOrder(order, 3))).toBe("1 2 | 3 4 5");
    expect(favoriteToggledOrder(order, 9)).toBe(order);
  });
});

describe("the order the list draws (D722 §4)", () => {
  it("is the person's, of the libraries they reach, one the order does not name below the line", () => {
    expect(drawn(orderOfReached(order, [5, 4, 3, 2, 1]))).toBe("1 2 3 | 4 5");
    // Library 2 is no longer reached, and library 7 is new to this read.
    expect(drawn(orderOfReached(order, [1, 3, 4, 5, 7]))).toBe("1 3 | 4 5 7");
  });

  it("has no favorites for a person whose answer carries no order", () => {
    expect(drawn(orderOfReached(undefined, [1, 2]))).toBe("| 1 2");
  });
});
