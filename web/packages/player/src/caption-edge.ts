// SPDX-License-Identifier: MPL-2.0

import type { LineEdge } from "./subtitle-colours.ts";

/** The width of the pages' stylesheets' own edge round a caption's letters, in em: a 16th of a letter. */
const ownEdgeWidth = 0.06;

/** A length of so many em as CSS writes it, to a thousandth. */
function em(length: number): string {
  const rounded = Math.round(length * 1000) / 1000;
  return rounded === 0 ? "0" : `${String(rounded)}em`;
}

/**
 * The points round a letter an edge width em wide is drawn at, each a shadow's offset: four, and
 * four more between them for an edge wider than the caption's own, which four would leave notched
 * at its corners; none for no width.
 */
function pointsRound(width: number): readonly (readonly [number, number])[] {
  if (width <= 0) {
    return [];
  }
  const across = width * Math.SQRT1_2;
  const corners: readonly (readonly [number, number])[] =
    width > ownEdgeWidth
      ? [
          [across, across],
          [-across, across],
          [across, -across],
          [-across, -across],
        ]
      : [];
  return [[width, 0], [-width, 0], [0, width], [0, -width], ...corners];
}

/**
 * The edge round letters as a `text-shadow` (D656 §1, D703, D705): the pages' stylesheets' own
 * edge, a shadow at each point width out and one soft one of twice it, in the edge's colour; then,
 * under them, the file's shadow, the letters and their edge again shadow down and to the right in
 * its colour; `none` for neither.
 */
function edgeAsShadows(edge: LineEdge, width: number): string {
  const round = pointsRound(width);
  const hard = round.map(([x, y]) => `${em(x)} ${em(y)} 0 ${edge.colour}`);
  const soft = width > 0 ? [`0 0 ${em(width * 2)} ${edge.colour}`] : [];
  const { shadow } = edge;
  const fallen =
    shadow > 0
      ? [[0, 0] as const, ...round].map(
          ([x, y]) => `${em(x + shadow)} ${em(y + shadow)} 0 ${edge.shadowColour}`,
        )
      : [];
  const shadows = [...hard, ...soft, ...fallen];
  return shadows.length === 0 ? "none" : shadows.join(", ");
}

/**
 * The caption's own edge in colour, a line's outline colour (D656 §1), for a line whose file's width
 * cannot be read.
 */
export function ownEdgeIn(colour: string): string {
  return edgeAsShadows(
    { colour, width: ownEdgeWidth, shadow: 0, shadowColour: colour, isBox: false },
    ownEdgeWidth,
  );
}

/**
 * Draws edge on element, a line or a part of one (D703, D705). Round its letters, as wide as its
 * file says where the line stands at the point its file gives it (isAtItsPoint), nothing where the
 * file says none; elsewhere never under the caption's own, so that what is read from across a room
 * stays readable. With the file's shadow, as deep as it says, wherever the line stands. A box
 * (BorderStyle 3) is drawn as one behind the words in the edge's colour, the width its padding and
 * the shadow the box's, with no edge round the letters and no floor: the box keeps them readable.
 */
export function drawEdge(element: HTMLElement, edge: LineEdge, isAtItsPoint: boolean): void {
  const { style } = element;
  if (edge.isBox) {
    style.textShadow = "none";
    style.backgroundColor = edge.colour;
    style.padding = em(edge.width);
    style.boxShadow =
      edge.shadow > 0 ? `${em(edge.shadow)} ${em(edge.shadow)} 0 ${edge.shadowColour}` : "none";
    return;
  }
  style.textShadow = edgeShadowsIn(edge, isAtItsPoint, edge.colour) ?? "none";
}

/**
 * The text-shadows a line's edge is drawn by in colour (D707 §2), as `drawEdge` draws it, its file's
 * edge, or the caption's own where none is read; undefined for a box, which is no text-shadow.
 */
export function edgeShadowsIn(
  edge: LineEdge | undefined,
  isAtItsPoint: boolean,
  colour: string,
): string | undefined {
  if (edge === undefined) {
    return ownEdgeIn(colour);
  }
  if (edge.isBox) {
    return undefined;
  }
  const width = isAtItsPoint ? edge.width : Math.max(edge.width, ownEdgeWidth);
  return edgeAsShadows({ ...edge, colour }, width);
}
