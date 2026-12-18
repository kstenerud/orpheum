// SPDX-License-Identifier: MPL-2.0

/**
 * The app's focus engine (controller-input-2026-10-25.md §6.1 item 2), proven by the device lab's
 * button test (plans/tv-device-tests.md): which element an arrow moves real DOM focus to, behind a
 * narrow interface, so another engine (@bbc/tv-lrud-spatial, should the owner take it) drops in
 * beside ours and is measured the same way.
 * Ours is a minimal geometric search: the nearest element whose box lies in the arrow's direction,
 * nearness along the arrow counting less than the step across it.
 */

import type { Direction } from "./input-buttons.ts";

/** An element's box on the screen, as getBoundingClientRect gives it. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** A candidate for focus: the thing itself and its box. */
export interface Placed<T> {
  readonly item: T;
  readonly box: Box;
}

/**
 * How much a step across the arrow's direction counts against a candidate, beside one along it: a
 * tile straight below is chosen over a nearer one below and to the side. A justified constant, the
 * usual weighting of geometric searches (Jellyfin's, the W3C spatial-navigation draft's); the probe
 * measures it, nothing depends on it.
 */
const acrossWeight = 2;

/** The gap between from and to along direction, negative where to is not past from that way. */
export function gapAlong(from: Box, to: Box, direction: Direction): number {
  switch (direction) {
    case "up":
      return from.top - to.bottom;
    case "down":
      return to.top - from.bottom;
    case "left":
      return from.left - to.right;
    case "right":
      return to.left - from.right;
  }
}

/** How far to lies across direction from from: 0 where they overlap, else the gap between them. */
function gapAcross(from: Box, to: Box, direction: Direction): number {
  const isVertical = direction === "up" || direction === "down";
  const [fromStart, fromEnd, toStart, toEnd] = isVertical
    ? [from.left, from.right, to.left, to.right]
    : [from.top, from.bottom, to.top, to.bottom];
  if (toEnd < fromStart) {
    return fromStart - toEnd;
  }
  return toStart > fromEnd ? toStart - fromEnd : 0;
}

/**
 * The candidate an arrow in direction moves to from the box from: the nearest whose box lies wholly
 * past from's edge that way (a box may touch it), by the gap along plus acrossWeight times the gap
 * across; undefined where none lies that way. Left and Right move along from's line alone, to a box
 * beside it: Right at the end of a grid's short last row goes nowhere rather than up a row (a walk
 * at Silk's 960 × 480, 2026-10-25; kept by the owner, ui-audit-2026-11-04.md Q3).
 */
export function nearestInDirection<T>(
  from: Box,
  candidates: readonly Placed<T>[],
  direction: Direction,
): T | undefined {
  const isAlongALine = direction === "left" || direction === "right";
  return nearestBy({ from, direction }, candidates, (along, across) =>
    isAlongALine && across > 0 ? undefined : along + acrossWeight * across,
  );
}

/**
 * How much a step across counts beside one along where nothing lies in line Left or Right and the
 * search falls back to what lies off it (nearestOffTheLine): a control on the next line a little to
 * the side is chosen over one far along it on another. The W3C CSS Spatial Navigation draft's
 * orthogonalWeight for Left and Right ("find the shortest distance", https://www.w3.org/TR/css-nav-1/),
 * whose 2 for Up and Down is acrossWeight's. A justified constant, the draft's.
 */
const offTheLineWeight = 30;

/** An arrow from one row to the next: Down or Up. */
export type RowDirection = Extract<Direction, "down" | "up">;

/**
 * The candidate Down or Up from the box from lands on in the row under or over it (D714 §2, D719): of
 * those wholly past from that way, the line nearest along (each level with the nearest, its box
 * reaching past the nearest's far edge back towards from), and in that line the nearest across,
 * however far across it lies, the first of equals; undefined where none lies that way. So a row
 * shorter than from's line, its posters all to one side, is still the row the arrow lands in, never
 * passed over for a longer one further on.
 */
export function nearestInNextRow<T>(
  from: Box,
  candidates: readonly Placed<T>[],
  direction: RowDirection,
): T | undefined {
  const nearestLine = nearestBy({ from, direction }, candidates, (along) => along);
  const lineBox = candidates.find((candidate) => candidate.item === nearestLine)?.box;
  if (lineBox === undefined) {
    return undefined;
  }
  return nearestBy({ from, direction }, candidates, (_along, across, to) =>
    isLevelWith(to, lineBox, direction) ? across : undefined,
  );
}

/** Whether box to is in the line of the box line, the nearest one direction: it reaches past line's far edge back. */
function isLevelWith(to: Box, line: Box, direction: RowDirection): boolean {
  return direction === "down" ? to.top < line.bottom : to.bottom > line.top;
}

/**
 * The candidate an arrow in direction falls back to where nothing lies in line that way (R6 of
 * ui-audit-2026-11-04.md): the nearest whose box lies wholly past from's edge that way, at any step
 * across, which weighs offTheLineWeight steps along for Left and Right and acrossWeight for Up and
 * Down. The usual TV engines' way: Android's FocusFinder prefers a candidate in the arrow's beam and
 * else takes the nearest in the half-plane (`beamBeats`, then `getWeightedDistanceFor`); the W3C
 * draft searches the half-plane by a distance weighted off the axis. Without it a control with no
 * other on its line was left by no Left or Right (Your account's code field, the name field under it
 * reached by no arrow, the audit's walk).
 */
export function nearestOffTheLine<T>(
  from: Box,
  candidates: readonly Placed<T>[],
  direction: Direction,
): T | undefined {
  const weight = direction === "left" || direction === "right" ? offTheLineWeight : acrossWeight;
  return nearestBy({ from, direction }, candidates, (along, across) => along + weight * across);
}

/**
 * The candidate wholly past from's edge in direction (a box may touch it) that scoreOf scores least
 * by its gap along, its gap across and its box, the first of equals; one scored undefined is none.
 */
function nearestBy<T>(
  { from, direction }: { readonly from: Box; readonly direction: Direction },
  candidates: readonly Placed<T>[],
  scoreOf: (along: number, across: number, to: Box) => number | undefined,
): T | undefined {
  let best: { readonly item: T; readonly score: number } | undefined;
  for (const candidate of candidates) {
    const along = gapAlong(from, candidate.box, direction);
    const score =
      along < 0
        ? undefined
        : scoreOf(along, gapAcross(from, candidate.box, direction), candidate.box);
    if (score !== undefined && (best === undefined || score < best.score)) {
      best = { item: candidate.item, score };
    }
  }
  return best?.item;
}

/**
 * Where an arrow searches: the region it moves within, and searched, inside region, a scope already
 * searched from the focused element that way and found empty, which an engine may leave out.
 */
interface FocusSearch {
  readonly region: Element;
  readonly searched?: Element | undefined;
}

/**
 * A focus engine: given the focused element, an arrow and where it searches, the element focus moves
 * to, or undefined to leave it where it is.
 */
export interface FocusEngine {
  readonly name: string;
  readonly next: (
    from: Element,
    direction: Direction,
    search: FocusSearch,
  ) => HTMLElement | undefined;
}

/**
 * What may take focus: links, buttons, form fields, a details' summary, a video with its own
 * controls and anything with a tabindex, each as long as it is not switched off.
 */
export const focusableSelector: string = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  "video[controls]",
  "[tabindex]",
].join(", ");

/** Whether element is inside a closed details, but for its summary, which stays shown. */
function isInClosedDetails(element: HTMLElement): boolean {
  const details = element.closest("details");
  return details !== null && !details.open && element.closest("summary")?.parentElement !== details;
}

/**
 * Whether element is drawn: laid out (one inside a closed menu or a closed details has no box, and
 * would otherwise be found at the screen's corner), and, where the browser can say, neither hidden
 * nor skipped as a closed details' content is in Chromium, which still gives it a box.
 */
function isDrawn(element: HTMLElement): boolean {
  if (element.getClientRects().length === 0 || isInClosedDetails(element)) {
    return false;
  }
  return (
    typeof element.checkVisibility !== "function" ||
    element.checkVisibility({ visibilityProperty: true })
  );
}

/**
 * The attribute on a control a roving tab stop took out of Tab's order (roving-tab-stop.ts): one of
 * a poster grid's or row's cards, which Tab passes over but an arrow still moves to.
 */
export const rovingAttribute = "data-focus-roving";

/**
 * The attribute on a row of controls in a pop-up's column, a menu's stepper's (stepper.tsx):
 * Left and Right move along it, as they do in any row, and close the pop-up only past its ends
 * (popover-closing.ts's isAlongARow), so a remote reaches each of its controls (the owner, 2026-11-22).
 */
export const rowAttribute = "data-focus-row";

/**
 * The attribute on the control an arrow entering its container from outside goes to, before what last
 * had focus there: the alphabet rail's letter of the poster beside it (the owner, 2026-11-11), set
 * by standTabStopAt (roving-tab-stop.ts) and gone once focus moves in the container.
 */
export const entryAttribute = "data-focus-entry";

/**
 * The attribute on a place whose controls Tab, a pointer and a screen reader reach but no arrow
 * stops on: a card's "…" drawn as a badge over its poster, which a held select or the Menu key
 * opens (D597 §1–3).
 */
export const tabOnlyAttribute = "data-focus-tab-only";

/**
 * Whether an arrow may move focus to element by the tab order: it is in it, or out of it only by a
 * roving tab stop. One out of it any other way, a pointer's alone (IconButton), is not, nor is one
 * in a place Tab alone reaches (tabOnlyAttribute).
 */
export function isInArrowsOrder(element: HTMLElement): boolean {
  // The place's own controls alone: a list it opens is inside it too, and is the arrows'.
  if (element.parentElement?.hasAttribute(tabOnlyAttribute) === true) {
    return false;
  }
  return element.tabIndex >= 0 || element.hasAttribute(rovingAttribute);
}

/** Whether element can take focus by an arrow now: in the arrows' order, drawn, and not inert. */
export function isFocusTarget(element: HTMLElement): boolean {
  return isInArrowsOrder(element) && element.closest("[inert]") === null && isDrawn(element);
}

/** The elements in region an arrow can move focus to, in the document's order. */
export function focusTargetsIn(region: ParentNode): HTMLElement[] {
  return [...region.querySelectorAll<HTMLElement>(focusableSelector)].filter((element) =>
    isFocusTarget(element),
  );
}

/**
 * The first element in region, in the document's order, that an arrow can move focus to and that
 * is, where given; undefined where none. Asks no further: whether an element is drawn makes the
 * browser lay out one skipped off the screen alone, about 15 ms each on the Fire TV, and a grid of a
 * list's 332 cards asked whole held the screen 4.4 s as Films opened (the stick's trace, 2026-11-11).
 */
export function firstFocusTargetIn(
  region: ParentNode,
  is: (element: HTMLElement) => boolean = () => true,
): HTMLElement | undefined {
  for (const element of region.querySelectorAll<HTMLElement>(focusableSelector)) {
    if (is(element) && isFocusTarget(element)) {
      return element;
    }
  }
  return undefined;
}

/**
 * The attribute that marks an element fixed over the page's top, as the shell's sticky banner: an
 * element focused beneath it is scrolled clear of it (focus-navigation.ts), and the search reads it
 * where it stands at the page's top, not where it sticks.
 */
export const coversTopAttribute = "data-focus-covers-top";

/**
 * The attribute that marks an element fixed over the page's bottom, a phone's bar of tabs
 * (navigation-tabs.tsx): an element focused beneath it is scrolled clear of it (scroll-into-view.ts).
 */
export const coversBottomAttribute = "data-focus-covers-bottom";

/**
 * The attribute on a row of posters naming, by its id, the heading over the row: a scroll up to an
 * element in the row goes on until the heading too is clear of the banner (scroll-into-view.ts; the
 * owner, 2026-12-14). PosterRow sets it from its headingId.
 */
export const rowHeadingAttribute = "data-focus-row-heading";

/**
 * The attribute on a row of controls the search reads as one line: each control by its own left and
 * right and the row's top and bottom, so one taller than the rest, the overlay's larger play and
 * pause (D555 §8), is no nearer to an arrow from above or below it, which keeps to the row's first
 * control (D407 §3).
 */
export const levelRowAttribute = "data-focus-level-row";

/**
 * Where element is for the search: its box on the screen, or, inside the banner over the page's
 * top, its box at the page's top, where it stands unscrolled. A page scrolled down holds what is
 * above the screen between its content and the banner, and Up from the screen's top row goes there
 * before the banner (a walk at Silk's 960 × 480, 2026-10-25: Up from the films skipped Continue
 * Watching, scrolled out above, for the banner over it).
 */
export function searchBoxOf(element: Element): Box {
  return searchBoxIn(element, element.closest(`[${coversTopAttribute}]`) !== null);
}

/** searchBoxOf, told whether element is in the banner over the page's top. */
function searchBoxIn(element: Element, isCoveringTop: boolean): Box {
  const box = element.getBoundingClientRect();
  if (!isCoveringTop) {
    return box;
  }
  const scrolled = window.scrollY;
  return {
    left: box.left,
    right: box.right,
    top: box.top - scrolled,
    bottom: box.bottom - scrolled,
  };
}

/**
 * Our geometric engine over the region's elements that can take focus, but from and those in it, and
 * those in searched (the scope an arrow already searched in vain, nextInContainers): the nearest in
 * line (nearestInDirection); where none is, and from is in no focus container in the region, the
 * nearest off the line (nearestOffTheLine). A row's or a grid's control keeps to its line, so Right
 * at the end of a grid's short last row stays (Q3) and at a row's end goes nowhere; a page's loose
 * controls, as a form's fields set in no grid, reach each other.
 *
 * An arrow press runs it over every control in a grid, a thousand once a long library is scrolled, on
 * a TV's slow CPU, so the boxes alone are read for each: whether a control can take focus now
 * (isFocusTarget, several walks up the tree and a style check) is asked only of the one that would
 * win, and one that cannot is set aside and the search run again. The nearest is the least score,
 * the first of equals, each control's score its own: the choice is the one a search of the
 * focusable controls alone makes. Those in searched are left out for the same reason: none was in
 * line, and none off it where that was searched, so none can be here.
 */
export const geometricFocus: FocusEngine = {
  name: "geometric",
  next: (from, direction, { region, searched }) => {
    const candidates = candidatesFor(from, region, searched).filter(
      ({ item }) => !isAcrossASide(item, from, direction),
    );
    const box = searchBoxOf(from);
    const inLine = nearestThatCanTakeFocus(candidates, (pool) =>
      nearestInDirection(box, pool, direction),
    );
    return inLine !== undefined || isInAContainer(from, region)
      ? inLine
      : nearestThatCanTakeFocus(candidates, (pool) => nearestOffTheLine(box, pool, direction));
  },
};

/**
 * The controls in region an arrow from from may reach, each with the box it is searched by: those in
 * the arrows' order (isInArrowsOrder), but from, those inside it and those in searched; whether each
 * can take focus now is not asked (geometricFocus).
 */
export function candidatesFor(
  from: Element,
  region: Element,
  searched: Element | undefined,
): Placed<HTMLElement>[] {
  const skipped = new Set<Element>(searched?.querySelectorAll(focusableSelector) ?? []);
  const coveringTop = coveringTopIn(region.ownerDocument);
  const levelled = levelRowsIn(region);
  const candidates: Placed<HTMLElement>[] = [];
  for (const element of region.querySelectorAll<HTMLElement>(focusableSelector)) {
    if (
      element !== from &&
      isInArrowsOrder(element) &&
      !skipped.has(element) &&
      !from.contains(element)
    ) {
      const box = searchBoxIn(laidOutAround(element), coveringTop.has(element));
      const row = levelled.get(element);
      candidates.push({ item: element, box: row === undefined ? box : { ...row, ...sides(box) } });
    }
  }
  return candidates;
}

/**
 * element, or where the browser skips laying out what holds it (content-visibility: auto, the grid's
 * items off screen), the nearest around it that is laid out: its box is read with no layout forced.
 * Read inside a skipped item, a box makes the browser lay the whole page out for that item alone, a
 * tile's few objects among the page's 750: about 5 ms each on the Fire TV, 66 of them (350 ms) on
 * the press after a page of 60 films came, and 6 on every other press down a grid (the stick's
 * trace, 2026-11-11). What is skipped lies past the screen by the browser's margin, never the nearest
 * to a control on it, so the choice stands; where one wins, isFocusTarget then lays it out alone. A
 * browser that cannot say what it skips (checkVisibility's contentVisibilityAuto, Chromium 121) reads
 * element itself, as before.
 */
function laidOutAround(element: Element): Element {
  if (typeof element.checkVisibility !== "function") {
    return element;
  }
  let at: Element | null = element;
  while (at !== null && !at.checkVisibility({ contentVisibilityAuto: true })) {
    at = at.parentElement;
  }
  return at ?? element;
}

/** The controls inside what covers the page's top (coversTopAttribute). */
function coveringTopIn(document: Document): Set<Element> {
  const coveringTop = new Set<Element>();
  for (const cover of document.querySelectorAll(`[${coversTopAttribute}]`)) {
    for (const element of cover.querySelectorAll(focusableSelector)) {
      coveringTop.add(element);
    }
  }
  return coveringTop;
}

/**
 * The controls in region inside a row read as one line (levelRowAttribute), each with its row's top
 * and bottom. One the row holds but draws elsewhere keeps its own place: a phone's overlay stands
 * the steps and play in the picture's middle, far above their row, and read as in the row, Down from
 * the scrub bar went up to them and Left from the menus leapt to the middle (the owner, 2026-11-28).
 */
function levelRowsIn(region: Element): Map<Element, Pick<Box, "top" | "bottom">> {
  const levelled = new Map<Element, Pick<Box, "top" | "bottom">>();
  for (const row of region.querySelectorAll(`[${levelRowAttribute}]`)) {
    const { top, bottom } = row.getBoundingClientRect();
    for (const element of row.querySelectorAll(focusableSelector)) {
      const own = element.getBoundingClientRect();
      if (own.bottom > top && own.top < bottom) {
        levelled.set(element, { top, bottom });
      }
    }
  }
  return levelled;
}

/** A box's left and right. */
function sides(box: Box): Pick<Box, "left" | "right"> {
  return { left: box.left, right: box.right };
}

/**
 * The element nearestOf chooses among candidates that can take focus now (isFocusTarget), asking it
 * only of each choice in turn: one that cannot is set aside and the choice made again without it.
 */
export function nearestThatCanTakeFocus(
  candidates: readonly Placed<HTMLElement>[],
  nearestOf: (pool: readonly Placed<HTMLElement>[]) => HTMLElement | undefined,
): HTMLElement | undefined {
  let pool = candidates;
  for (;;) {
    const nearest = nearestOf(pool);
    if (nearest === undefined || isFocusTarget(nearest)) {
      return nearest;
    }
    pool = pool.filter((candidate) => candidate.item !== nearest);
  }
}

/** Whether element is inside a focus container in region, region itself counting. */
function isInAContainer(element: Element, region: Element): boolean {
  const container = element.parentElement?.closest(`[${focusContainerAttribute}]`);
  return container !== null && container !== undefined && region.contains(container);
}

/**
 * The attribute that marks a focus container in the markup (controller-input-2026-10-25.md §6.1
 * item 2): the shell's banner, a page's main content, a row or grid of tiles, a menu, the player.
 * An arrow looks first inside the container that holds focus, and only where nothing lies that way
 * there, in the one around it, out to the whole region; so Right at a row's end does not leap to
 * whatever is to the right on the page while the row has more. Each container remembers what last
 * had focus in it (focus-memory.ts).
 */
export const focusContainerAttribute = "data-focus-container";

/**
 * What holds a page's own content, apart from the shell's banner around it: an arrow searches it whole
 * before the banner, as it does a container, though it is none (a loose control in it still falls back
 * off the line, nearestOffTheLine). So Up from a list shorter than a row, with nothing in the page
 * straight above it, goes to the list's tools beside its heading before the banner over them, whose
 * place straight above would otherwise win (the owner, 2026-11-04: the tools of Films, Series and
 * Libraries were reached by no arrow).
 */
const pageContentSelector = "main";

/**
 * The scope nearest around element that an arrow searches, inside root: the focus container around
 * it, else the page's content (pageContentSelector); root itself where neither is.
 */
function containerAround(element: Element, root: Element): Element {
  const container = element.parentElement?.closest(
    `[${focusContainerAttribute}], ${pageContentSelector}`,
  );
  return container !== null && container !== undefined && root.contains(container)
    ? container
    : root;
}

/**
 * The attribute that marks a focus container still growing one way, its value the direction: a
 * list's grid while its next page loads, "down". An arrow that way from its end stays where it is,
 * rather than leaving for what lies beyond the container, which would take focus out of the list
 * just before its next tiles come (the owner, 2026-11-11, after a held Down on the Fire TV outran the
 * next page and reached the alphabet rail's last letter).
 */
export const growsAttribute = "data-focus-grows";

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
  { direction, root }: { readonly direction: RowDirection; readonly root: Element },
): HTMLElement | undefined {
  const box = searchBoxOf(from);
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
 * control across (nearestInNextRow). Undefined where from is in no such line or no such row lies past it, the search
 * then made as for any arrow.
 */
function inNextRow(
  from: HTMLElement,
  direction: Direction,
  root: Element,
): HTMLElement | undefined {
  if (direction !== "down" && direction !== "up") {
    return undefined;
  }
  const line = lineLeftFrom(from, direction, root);
  if (line?.hasAttribute(posterRowAttribute) === true) {
    return fromARowOfPosters(from, line, { direction, root });
  }
  const row = line === undefined ? undefined : rowPast(line, direction, root);
  if (row === undefined) {
    return undefined;
  }
  const box = searchBoxOf(from);
  return nearestThatCanTakeFocus(candidatesFor(from, row, undefined), (pool) =>
    nearestInNextRow(box, pool, direction),
  );
}

/**
 * The attribute on what stands down one side of the screen, its value the side: a television's rail
 * of navigation at the "left" (navigation-television.tsx, D722 §11). An arrow towards that side which
 * finds nothing that way anywhere in the region goes to it, whatever line the arrow left: Left from
 * the first poster of a row reaches the rail though none of its icons is level with the row, where
 * a row's control otherwise keeps to its line (nearestInDirection).
 */
export const sideAttribute = "data-focus-side";

/** The direction that leads away from each side of the screen, into the page. */
export const awayFrom: Readonly<Record<string, Direction>> = {
  left: "right",
  right: "left",
  up: "down",
  down: "up",
};

/**
 * Whether control lies across the edge of what stands at a side of the screen, from from, in a
 * direction that does not cross it: a rail at the left is entered by Left alone, never by Up from a
 * page's control under one of its icons (the owner, 2026-12-16: "Up from a control should not expand
 * the rail"), and left by Right alone, never by Down from its last row to the page's nearest control
 * below its foot (the owner, 2026-12-18: Down from Switch user "should go nowhere").
 */
function isAcrossASide(control: Element, from: Element, direction: Direction): boolean {
  const into = control.closest(`[${sideAttribute}]`);
  if (into !== null && !into.contains(from)) {
    return into.getAttribute(sideAttribute) !== direction;
  }
  const outOf = from.closest(`[${sideAttribute}]`);
  const away = awayFrom[outOf?.getAttribute(sideAttribute) ?? ""];
  return outOf !== null && !outOf.contains(control) && away !== direction;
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
 * in root, what stands at that side of the screen takes the arrow (sideAttribute).
 */
export function nextInContainers(
  from: HTMLElement,
  direction: Direction,
  { root, engine }: { readonly root: Element; readonly engine: FocusEngine },
): HTMLElement | undefined {
  const inRow = inNextRow(from, direction, root);
  if (inRow !== undefined) {
    return inRow;
  }
  let scope = containerAround(from, root);
  let searched: Element | undefined;
  for (;;) {
    const next = engine.next(from, direction, { region: scope, searched });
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
