// SPDX-License-Identifier: MPL-2.0

import {
  candidatesFor,
  firstFocusTargetIn,
  gapAlong,
  isFocusTarget,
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
 * And into the rail from anywhere else: "If you move right from the top controls (sort and filter)
 * to the rail, it goes to the first alphabet rail entry. If you then go directly back left without
 * selecting or moving down the alphabet rail, it goes back the way it came ... Otherwise it goes to
 * a poster."
 */

/**
 * The attribute on what stands alongside a list, its value the direction the list lies from it: the
 * alphabet rail, "left". An arrow that way out of it goes to the list's control nearest across the
 * arrow, whatever else lies that way and whatever the list last held.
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

/** The nearest across from from (nearestAcross) of the controls in others that can take focus. */
function nearestIn(
  others: Iterable<Element>,
  from: HTMLElement,
  direction: Direction,
): HTMLElement | undefined {
  const candidates = [...others].flatMap((other) => candidatesFor(from, other, undefined));
  const box = searchBoxOf(from);
  return nearestThatCanTakeFocus(candidates, (pool) => nearestAcross(box, pool, direction));
}

/**
 * Where an arrow in direction from from crosses between a list and what stands alongside it, inside
 * region: out of what stands alongside, the list's nearest across; out of the list, where engine
 * finds nothing more of it that way, the nearest across of what stands alongside. Undefined where
 * the arrow is no such crossing.
 */
function crossing(
  from: HTMLElement,
  direction: Direction,
  { region, engine }: { readonly region: Element; readonly engine: FocusEngine },
): HTMLElement | undefined {
  if (from.closest(`[${alongsideAttribute}="${direction}"]`) !== null) {
    return nearestIn(region.querySelectorAll(`[${listAttribute}]`), from, direction);
  }
  const list = from.closest(`[${listAttribute}]`);
  const beside = region.querySelectorAll(`[${alongsideAttribute}="${opposite[direction]}"]`);
  if (list === null || beside.length === 0 || engine.next(from, direction, { region: list })) {
    return undefined;
  }
  return nearestIn(beside, from, direction);
}

/**
 * An arrow that came into what stands alongside a list from elsewhere than the list, the alphabet
 * rail entered from the list's tools: where it landed, what it left and its direction, kept while
 * focus stays there unpressed. The arrow straight back returns the way it came.
 */
let came:
  | { readonly at: HTMLElement; readonly from: HTMLElement; readonly direction: Direction }
  | undefined;

/** What an arrow in direction from from goes back to, the way it came (came). */
function wayBack(from: HTMLElement, direction: Direction): HTMLElement | undefined {
  const isBack = came?.at === from && opposite[came.direction] === direction;
  return isBack && came !== undefined && isFocusTarget(came.from) ? came.from : undefined;
}

/**
 * Where an arrow in direction from from goes by what stands alongside a list, inside region: back
 * the way it came in, else across between the two (crossing); undefined for any other arrow.
 */
export function alongsideWay(
  from: HTMLElement,
  direction: Direction,
  search: { readonly region: Element; readonly engine: FocusEngine },
): HTMLElement | undefined {
  return wayBack(from, direction) ?? crossing(from, direction, search);
}

/**
 * The first control of what stands alongside a list, where an arrow from from that the engine sent
 * to next enters it from elsewhere than its list; undefined where next is not in one, or from is.
 */
export function firstAlongside(from: Element, next: Element): HTMLElement | undefined {
  const alongside = next.closest(`[${alongsideAttribute}]`);
  return alongside === null || alongside.contains(from) ? undefined : firstFocusTargetIn(alongside);
}

/**
 * Notes an arrow in direction that moved focus from from to to, where it entered what stands
 * alongside a list from elsewhere than the list: until focus leaves to or to is pressed, the arrow
 * back returns to from (wayBack).
 */
export function noteCameAlongside(
  from: Element | null,
  to: HTMLElement,
  direction: Direction,
): void {
  const alongside = to.closest(`[${alongsideAttribute}]`);
  const isFromElsewhere =
    from instanceof HTMLElement &&
    alongside !== null &&
    !alongside.contains(from) &&
    from.closest(`[${listAttribute}]`) === null;
  if (!isFromElsewhere) {
    return;
  }
  const noted = { at: to, from, direction };
  const forget = (): void => {
    if (came === noted) {
      came = undefined;
    }
    to.removeEventListener("blur", forget);
    to.removeEventListener("click", forget);
  };
  came = noted;
  to.addEventListener("blur", forget);
  to.addEventListener("click", forget);
}
