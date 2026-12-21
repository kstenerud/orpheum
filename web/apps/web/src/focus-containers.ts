// SPDX-License-Identifier: MPL-2.0

/**
 * Where an arrow goes among the focus containers (focusContainerAttribute): the search from the
 * container around the focused control outwards (nextInContainers), and the rows an arrow Down or Up
 * leaves for the next whatever its length (a page's top line, a row of posters). The geometric search
 * inside each is the engine's (focus-engine.ts).
 */

import {
  type Box,
  candidatesFor,
  containerAround,
  firstFocusTargetIn,
  focusableSelector,
  focusContainerAttribute,
  type FocusEngine,
  growsAttribute,
  isFocusTarget,
  nearestInNextRow,
  nearestThatCanTakeFocus,
  type Placed,
  type RowDirection,
  searchBoxOf,
  sideAttribute,
  sides,
} from "./focus-engine.ts";
import type { Direction } from "./input-buttons.ts";

/**
 * The attribute on a page's top line, its heading and its tools (Home's gear, a listing's Sort and
 * filter): Down from a control in it lands in the row under it, whatever the row's length, on its
 * nearest control across (D714 §2), not in a longer row further down where the one under it is
 * short or lies to one side. The row under it is the focus container (or the page's content) holding
 * the first control after the line in the document's order, so the alphabet rail beside a list,
 * which follows the list, is not it.
 */
export const topLineAttribute = "data-focus-top-line";

/** Whether element is one of line's own controls: in no focus container inside line. */
function isLooseIn(element: Element, line: Element): boolean {
  const container = element.parentElement?.closest(`[${focusContainerAttribute}]`);
  return container === null || container === undefined || container.contains(line);
}

/**
 * The attribute on a row of posters (PosterRow): Down or Up from a poster in it lands in the row of
 * posters under or over it, whatever that row's length, on its nearest poster across (D719), never in
 * a longer row further on. The row under or over it is the focus container holding the first control
 * after it, or the last before it, in the document's order, and only where that is a row of posters
 * too: Up from the first row goes on to the page's top line, as for any arrow. A control standing
 * between two rows, in a row's section and in no row itself (a See all), is passed, and takes the
 * arrow only from a poster it stands over or under (D720).
 */
export const posterRowAttribute = "data-focus-poster-row";

/**
 * The line around from that an arrow in direction leaves for the next row (inNextRow), inside root:
 * a row of posters Down or Up (posterRowAttribute), a page's top line Down (topLineAttribute); from
 * one of its own controls alone (isLooseIn). Undefined where from is in none.
 */
function lineLeftFrom(
  from: HTMLElement,
  direction: RowDirection,
  root: Element,
): Element | undefined {
  const lines =
    direction === "down"
      ? `[${posterRowAttribute}], [${topLineAttribute}]`
      : `[${posterRowAttribute}]`;
  const line = from.closest(lines);
  return line !== null && root.contains(line) && isLooseIn(from, line) ? line : undefined;
}

/**
 * The scope in root holding the control nearest to line in the document's order, past it in
 * direction: the first after it Down, the last before it Up (containerAround); undefined where none
 * that can take focus lies that way.
 */
function rowPast(line: Element, direction: RowDirection, root: Element): Element | undefined {
  const way =
    direction === "down" ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING;
  const isPast = (element: Element): boolean =>
    !line.contains(element) &&
    !element.contains(line) &&
    (line.compareDocumentPosition(element) & way) !== 0;
  const nearest =
    direction === "down" ? firstFocusTargetIn(root, isPast) : lastFocusTargetIn(root, isPast);
  return nearest === undefined ? undefined : containerAround(nearest, root);
}

/** The last element in region, in the document's order, that is and can take focus by an arrow. */
function lastFocusTargetIn(
  region: ParentNode,
  is: (element: HTMLElement) => boolean,
): HTMLElement | undefined {
  const elements = region.querySelectorAll<HTMLElement>(focusableSelector);
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements.item(index);
    if (is(element) && isFocusTarget(element)) {
      return element;
    }
  }
  return undefined;
}

/** What lies past a row of posters one way: the row of posters next, and the controls before it. */
interface PastARow {
  /** The next row of posters; undefined where what comes next is something else, or nothing. */
  readonly row: Element | undefined;
  /** The controls standing between the two rows (isBetweenRows), nearest first. */
  readonly between: readonly HTMLElement[];
}

/** Whether control, in no row of posters itself, is of the section of one: a See all at its heading's line. */
function isBetweenRows(control: Element): boolean {
  const section = control.closest("section");
  return (
    control.closest(`[${posterRowAttribute}]`) === null &&
    section !== null &&
    section.querySelector(`[${posterRowAttribute}]`) !== null
  );
}

/**
 * The row of posters past the row line in direction, inside root, with the controls standing
 * between the two (D720 §1): what can take focus past line is read in the document's order, the
 * nearest first, until one is in a row of posters or is no control between rows.
 */
function rowOfPostersPast(line: Element, direction: RowDirection, root: Element): PastARow {
  const way =
    direction === "down" ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING;
  const past = [...root.querySelectorAll<HTMLElement>(focusableSelector)].filter(
    (element) =>
      !line.contains(element) &&
      (line.compareDocumentPosition(element) & way) !== 0 &&
      isFocusTarget(element),
  );
  const between: HTMLElement[] = [];
  for (const control of direction === "down" ? past : past.reverse()) {
    const row = control.closest(`[${posterRowAttribute}]`);
    if (row !== null || !isBetweenRows(control)) {
      return { row: row ?? undefined, between };
    }
    between.push(control);
  }
  return { row: undefined, between };
}

/** Whether the boxes a and b overlap across: one stands over or under the other. */
function isOverOrUnder(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right;
}

/**
 * Where Down or Up from from, in the row of posters line, lands (D719, D720): on the control
 * between the rows that stands over or under from, else in the next row of posters on its nearest
 * across; undefined where no row of posters comes next.
 */
function fromARowOfPosters(
  from: HTMLElement,
  line: Element,
  {
    direction,
    root,
    box,
  }: { readonly direction: RowDirection; readonly root: Element; readonly box: Box },
): HTMLElement | undefined {
  const { row, between } = rowOfPostersPast(line, direction, root);
  const stop = between.find((control) => isOverOrUnder(box, searchBoxOf(control)));
  if (stop !== undefined || row === undefined) {
    return stop;
  }
  return nearestThatCanTakeFocus(placedAcross(candidatesFor(from, row, undefined)), (pool) =>
    nearestInNextRow(box, pool, direction),
  );
}

/**
 * candidates, each with its own left and right: a row of posters the browser skips, under the
 * screen or over it, gives candidatesFor one box for them all (laidOutAround), by which the first
 * of them is every poster's nearest. Reading them lays the one row out, which the arrow then
 * scrolls to.
 */
function placedAcross(candidates: readonly Placed<HTMLElement>[]): Placed<HTMLElement>[] {
  return candidates.map(({ item, box }) => ({
    item,
    box: { top: box.top, bottom: box.bottom, ...sides(item.getBoundingClientRect()) },
  }));
}

/**
 * Where an arrow in direction from from lands in the next row (D714 §2, D719), inside root: from a
 * page's top line, Down, the row under it, whatever it is; from a row of posters, Down or Up, the row
 * under or over it where that is a row of posters too (fromARowOfPosters); each on its nearest
 * control across (nearestInNextRow), measured from box. Undefined where from is in no such line or
 * no such row lies past it, the search then made as for any arrow.
 */
function inNextRow(
  from: HTMLElement,
  direction: Direction,
  { root, box }: { readonly root: Element; readonly box: Box },
): HTMLElement | undefined {
  if (direction !== "down" && direction !== "up") {
    return undefined;
  }
  const line = lineLeftFrom(from, direction, root);
  if (line?.hasAttribute(posterRowAttribute) === true) {
    return fromARowOfPosters(from, line, { direction, root, box });
  }
  const row = line === undefined ? undefined : rowPast(line, direction, root);
  if (row === undefined) {
    return undefined;
  }
  return nearestThatCanTakeFocus(candidatesFor(from, row, undefined), (pool) =>
    nearestInNextRow(box, pool, direction),
  );
}

/** The first control of what stands at the side direction points to in root, from outside it. */
function atTheSide(from: Element, direction: Direction, root: Element): HTMLElement | undefined {
  for (const side of root.querySelectorAll(`[${sideAttribute}="${direction}"]`)) {
    const first = side.contains(from) ? undefined : firstFocusTargetIn(side);
    if (first !== undefined) {
      return first;
    }
  }
  return undefined;
}

/**
 * The element an arrow in direction moves focus to from from, by engine, within root: the nearest
 * that way inside from's container, else inside the container around that, then the page's content,
 * out to root; undefined where none lies that way in root. from itself where a container it searched
 * empty is still growing that way (growsAttribute): focus stays. Down from a page's top line, and
 * Down or Up from a row of posters, lands in the next row first (inNextRow). Where nothing lies that way
 * in root, what stands at that side of the screen takes the arrow (sideAttribute). Every search is
 * measured from measuredBy where it is given, a straight run's box (focus-run.ts, D775 §2), else
 * from's own.
 */
export function nextInContainers(
  from: HTMLElement,
  direction: Direction,
  {
    root,
    engine,
    measuredBy,
  }: { readonly root: Element; readonly engine: FocusEngine; readonly measuredBy?: Box },
): HTMLElement | undefined {
  const inRow = inNextRow(from, direction, { root, box: measuredBy ?? searchBoxOf(from) });
  if (inRow !== undefined) {
    return inRow;
  }
  let scope = containerAround(from, root);
  let searched: Element | undefined;
  for (;;) {
    const next = engine.next(from, direction, { region: scope, searched, measuredBy });
    if (next !== undefined) {
      return next;
    }
    if (scope === root) {
      return atTheSide(from, direction, root);
    }
    if (scope.getAttribute(growsAttribute) === direction) {
      return from;
    }
    searched = scope;
    scope = containerAround(scope, root);
  }
}
