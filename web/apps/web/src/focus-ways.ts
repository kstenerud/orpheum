// SPDX-License-Identifier: MPL-2.0

/**
 * Ways marked by hand: a control that names, for an arrow, where that arrow goes from it, in place of
 * the engine's nearest in line (focus-engine.ts). For a page whose few controls stand where the
 * engine's measure gives no path a person can follow, as Calibrate display's buttons round the middle
 * of the screen (the owner, Fire TV, 2026-12-24: "Navigation from the top or bottom buttons goes to the
 * center button").
 */

import type { Direction } from "./input-buttons.ts";

/** The attribute naming a control, for a way marked from another to find it. */
const focusNameAttribute = "data-focus-name";

/** The attribute on a control naming where each arrow goes from it, one per direction. */
const wayAttributes: Readonly<Record<Direction, string>> = {
  up: "data-focus-way-up",
  down: "data-focus-way-down",
  left: "data-focus-way-left",
  right: "data-focus-way-right",
};

/**
 * A control's marks: its name, and for each arrow the names of where it goes, the first drawn of them
 * taken; none, the arrow stays on it. Spread into its JSX.
 */
export function focusWaysMark(
  name: string,
  ways: Readonly<Record<Direction, readonly string[]>>,
): Readonly<Record<string, string>> {
  return {
    [focusNameAttribute]: name,
    [wayAttributes.up]: ways.up.join(" "),
    [wayAttributes.down]: ways.down.join(" "),
    [wayAttributes.left]: ways.left.join(" "),
    [wayAttributes.right]: ways.right.join(" "),
  };
}

/**
 * Where an arrow in direction goes from from by its marked way, within region: the first of the names
 * it lists that region draws; "stays" where it lists none drawn; undefined where from marks no way
 * that direction, the engine finding where it goes.
 */
export function markedWayFrom(
  from: Element,
  direction: Direction,
  region: ParentNode,
): HTMLElement | "stays" | undefined {
  const names = from.getAttribute(wayAttributes[direction]);
  if (names === null) {
    return undefined;
  }
  for (const name of names.split(" ").filter((each) => each !== "")) {
    const to = region.querySelector<HTMLElement>(`[${focusNameAttribute}="${name}"]`);
    if (to !== null) {
      return to;
    }
  }
  return "stays";
}
