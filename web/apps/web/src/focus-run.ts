// SPDX-License-Identifier: MPL-2.0

/**
 * A straight run of arrows (D775 §2): while arrows go on in one axis, the place across it is the one
 * the run started from, not that of a control passed through. Up from a row's fifth poster to a wide
 * bar of tools and Down again comes back to the fifth poster; Left from a letter to a poster and Right
 * again comes back to the letter. An arrow of the other axis starts a new run from where focus is, as
 * does any focus no arrow moved: a press, a pointer, a page opened, focus given by the page itself.
 * The one record of a run; the arrow's search reads it as the box it measures from.
 */

import { searchBoxOf, type Box } from "./focus-engine.ts";
import type { Direction } from "./input-buttons.ts";

/** The axis an arrow moves along. */
type Axis = "vertical" | "horizontal";

/** The run of arrows going on: its axis, the box it started from, and where its last arrow went. */
interface Run {
  readonly axis: Axis;
  readonly start: Box;
  at: Element;
}

let run: Run | undefined;

/** The axis of an arrow in direction. */
function axisOf(direction: Direction): Axis {
  return direction === "up" || direction === "down" ? "vertical" : "horizontal";
}

/** Ends the run where focus goes anywhere but where its last arrow sent it. */
function endWhereFocusMoved(event: Event): void {
  if (run !== undefined && event.target !== run.at) {
    endRun();
  }
}

/** Ends the run: a press, a pointer's or a key's, is no arrow. */
function endAtPress(): void {
  endRun();
}

/** Forgets the run, and stops listening for what ends it. */
function endRun(): void {
  run = undefined;
  document.removeEventListener("focusin", endWhereFocusMoved, true);
  document.removeEventListener("click", endAtPress, true);
  document.removeEventListener("pointerdown", endAtPress, true);
}

/**
 * The box an arrow in direction from from, which has focus, is measured from: from's own along the
 * arrow, and across it the box the run started from, where this arrow goes on a run that left focus
 * on from; else from's own, a new run starting there.
 */
export function measuredFrom(from: Element, direction: Direction): Box {
  const own = searchBoxOf(from);
  const axis = axisOf(direction);
  if (run?.at !== from || run.axis !== axis) {
    endRun();
    run = { axis, start: own, at: from };
    document.addEventListener("focusin", endWhereFocusMoved, true);
    document.addEventListener("click", endAtPress, true);
    document.addEventListener("pointerdown", endAtPress, true);
    return own;
  }
  const { start } = run;
  return axis === "vertical"
    ? { left: start.left, right: start.right, top: own.top, bottom: own.bottom }
    : { left: own.left, right: own.right, top: start.top, bottom: start.bottom };
}

/** Notes that the run's arrow is sending focus to next: told before focus moves there. */
export function runsOnTo(next: Element): void {
  if (run !== undefined) {
    run.at = next;
  }
}
