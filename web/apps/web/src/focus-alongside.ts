// SPDX-License-Identifier: MPL-2.0

import {
  candidatesFor,
  gapAlong,
  nearestThatCanTakeFocus,
  searchBoxOf,
  type Box,
  type FocusEngine,
  type Placed,
} from "./focus-engine.ts";
import type { Direction } from "./input-buttons.ts";

/*
 * An arrow between a list and what stands alongside it, the alphabet rail beside a grid of posters
 * (the owner, 2026-12-16): "Moving left from the alphabet rail should always go to a poster (the
 * closest one in Y direction to where the focus was in the rail at the time). Similarly in the other
 * direction, the focus should go to the letter closest to the center of the poster you moved off."
 * Into the rail from anywhere else an arrow goes by the engine's measure, to the letter level with
 * it, and Left out of the rail to the poster nearest in height or a nearer control in its line, the
 * tools level with the first letter: the owner's first letter, "back the way it came" and "always go
 * to a poster" of the same day are amended by D775 §3 (the owner: "I know that this will override a
 * previous decision about moving off the alphabet rail"). A straight run keeps its place across (focus-run.ts, D775 §2), so Left
 * from a letter to a poster and Right again comes back to the letter.
 */

/**
 * The attribute on what stands alongside a list, its value the direction the list lies from it: the
 * alphabet rail, "left". An arrow that way out of it goes to the list's control nearest across the
 * arrow, unless a control in its line lies nearer (outOfTheSide).
 */
export const alongsideAttribute = "data-focus-alongside";

/**
 * The attribute on a list something stands alongside (alongsideAttribute): a grid of posters. An
 * arrow out of it towards what stands alongside goes to that one's control nearest across.
 */
export const listAttribute = "data-focus-list";

/** The direction opposite each. */
const opposite: Readonly<Record<Direction, Direction>> = {
  left: "right",
  right: "left",
  up: "down",
  down: "up",
};

/** A box's two edges across direction, and the middle between them. */
interface Across {
  readonly start: number;
  readonly end: number;
  readonly middle: number;
}

/** box across direction. */
function acrossOf(box: Box, direction: Direction): Across {
  const [start, end] =
    direction === "up" || direction === "down" ? [box.left, box.right] : [box.top, box.bottom];
  return { start, end, middle: (start + end) / 2 };
}

/** The candidate's box across direction whose middle is nearest from's. */
function levelNearest(
  from: Box,
  candidates: readonly Placed<HTMLElement>[],
  direction: Direction,
): Across | undefined {
  const { middle } = acrossOf(from, direction);
  let nearest: { readonly across: Across; readonly away: number } | undefined;
  for (const { box } of candidates) {
    const across = acrossOf(box, direction);
    const away = Math.abs(across.middle - middle);
    if (nearest === undefined || away < nearest.away) {
      nearest = { across, away };
    }
  }
  return nearest?.across;
}

/**
 * The candidate whose middle is nearest from's across direction; of those level with it (a row of
 * posters), the nearest along direction.
 */
function nearestAcross(
  from: Box,
  candidates: readonly Placed<HTMLElement>[],
  direction: Direction,
): HTMLElement | undefined {
  const level = levelNearest(from, candidates, direction);
  if (level === undefined) {
    return undefined;
  }
  let best: { readonly item: HTMLElement; readonly along: number } | undefined;
  for (const { item, box } of candidates) {
    const across = acrossOf(box, direction);
    const along = Math.abs(gapAlong(from, box, direction));
    const isLevel = across.start < level.end && level.start < across.end;
    if (isLevel && (best === undefined || along < best.along)) {
      best = { item, along };
    }
  }
  return best?.item;
}

/**
 * The nearest across from the box measured, from's (nearestAcross), of the controls in others that
 * can take focus.
 */
function nearestIn(
  others: Iterable<Element>,
  { from, measured }: { readonly from: HTMLElement; readonly measured: Box },
  direction: Direction,
): HTMLElement | undefined {
  const candidates = [...others].flatMap((other) => candidatesFor(from, other, undefined));
  return nearestThatCanTakeFocus(candidates, (pool) => nearestAcross(measured, pool, direction));
}

/** Where an arrow searches and what it measures by. */
interface AlongsideSearch {
  readonly region: Element;
  readonly engine: FocusEngine;
  readonly measured: Box;
}

/**
 * Where an arrow in direction goes out of side, what stands alongside a list, from from: the list's
 * nearest across, unless a control outside every list lies in the arrow's line nearer (the engine's
 * in-line search), the list's tools level with the rail's first letter (D775 §3).
 */
function outOfTheSide(
  from: HTMLElement,
  direction: Direction,
  { side, region, engine, measured }: AlongsideSearch & { readonly side: Element },
): HTMLElement | undefined {
  const lists = region.querySelectorAll(`[${listAttribute}]`);
  const inList = nearestIn(lists, { from, measured }, direction);
  const inLine = engine.next(from, direction, { region, searched: side, measuredBy: measured });
  if (inLine?.closest(`[${listAttribute}]`) !== null) {
    return inList;
  }
  if (inList === undefined) {
    return inLine;
  }
  const along = (to: Element): number => gapAlong(measured, searchBoxOf(to), direction);
  return along(inLine) < along(inList) ? inLine : inList;
}

/**
 * Where an arrow in direction from from crosses between a list and what stands alongside it, inside
 * region, measured from the box measured (from's own, or a straight run's: focus-run.ts): out of what
 * stands alongside, the list's nearest across, or a nearer control in line (outOfTheSide); out of
 * the list, where engine finds nothing more of it that way, the nearest across of what stands
 * alongside. Undefined where the arrow is no such crossing.
 */
export function alongsideWay(
  from: HTMLElement,
  direction: Direction,
  { region, engine, measured }: AlongsideSearch,
): HTMLElement | undefined {
  const side = from.closest(`[${alongsideAttribute}="${direction}"]`);
  if (side !== null) {
    return outOfTheSide(from, direction, { side, region, engine, measured });
  }
  const list = from.closest(`[${listAttribute}]`);
  const beside = region.querySelectorAll(`[${alongsideAttribute}="${opposite[direction]}"]`);
  if (
    list === null ||
    beside.length === 0 ||
    engine.next(from, direction, { region: list, measuredBy: measured })
  ) {
    return undefined;
  }
  return nearestIn(beside, { from, measured }, direction);
}
