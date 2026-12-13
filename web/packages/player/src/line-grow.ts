// SPDX-License-Identifier: MPL-2.0

import { blocksBeforeWordsOf, transformTag } from "./ass-text.ts";
import { changeAlong, movedFromPoint, type LineChange } from "./line-animation.ts";
import {
  shareGoneOf,
  timesAlongOf,
  transformsBeforeWordsOf,
  type TransformTiming,
} from "./line-turn.ts";
import { sizeAfter } from "./subtitle-colours.ts";

/**
 * How a line's size changes over its time (D707 §1): to scale times the size it starts at, over its
 * timing, drawn as a `transform`'s scale about the line's own point, never its `font-size`, so it
 * does not wrap again and its edge grows with it.
 */
export interface LineGrow extends TransformTiming {
  readonly scale: number;
}

/**
 * How a Dialogue of text durationSeconds long grows or shrinks over its time (D707 §1), its style's
 * Fontsize fontSize: by the one transform before its first words that sets its size (`\fs`), from the
 * size the tags before its words give it to the one the transform names. Undefined for a line with
 * no such transform or more than one, whose size the transform leaves as it is, or whose size cannot
 * be read: drawn at its first size throughout, as before.
 */
export function lineGrowOf(
  text: string,
  fontSize: number | undefined,
  durationSeconds: number,
): LineGrow | undefined {
  const sizing = transformsBeforeWordsOf(text, durationSeconds).filter(({ tags }) =>
    tags.some((tag) => sizeAfter(tag, { soFar: undefined, own: undefined }) !== undefined),
  );
  const [only] = sizing;
  if (only === undefined || sizing.length > 1) {
    return undefined;
  }
  const start = blocksBeforeWordsOf(text)
    .replace(transformTag, "")
    .split(/[\\{}]/)
    .reduce<number | undefined>(
      (soFar, tag) => sizeAfter(tag.trim(), { soFar, own: fontSize })?.size ?? soFar,
      fontSize,
    );
  const to = only.tags.reduce<number | undefined>(
    (soFar, tag) => sizeAfter(tag, { soFar, own: fontSize })?.size ?? soFar,
    start,
  );
  if (start === undefined || to === undefined || to === start) {
    return undefined;
  }
  return { ...only.timing, scale: to / start };
}

/** The scale a line that grows so is drawn at, seconds from its start. */
function scaleAt(grow: LineGrow, seconds: number): number {
  return 1 + (grow.scale - 1) * shareGoneOf(grow, seconds);
}

/** A scale as CSS writes it, to a thousandth. */
function cssScaleOf(scale: number): string {
  return `scale(${String(Math.round(scale * 1000) / 1000)})`;
}

/**
 * A line's growth as the browser animates it (D707 §1): its words' `transform`'s scale from its
 * start, evenly between the times its transform goes evenly between; undefined for one that changes
 * at no time after its start.
 */
export function growChangeOf(grow: LineGrow): LineChange | undefined {
  return changeAlong("transform", timesAlongOf(grow), {
    at: (seconds) => [scaleAt(grow, seconds)],
    valueOf: ([scale = 1]) => cssScaleOf(scale),
  });
}

/** A line of the page's caption that grows: the element it is scaled by, and its start in the video's time. */
export interface GrowingLine {
  readonly element: HTMLElement;
  readonly grow: LineGrow;
  readonly startTime: number;
}

/**
 * words, a line growing so standing by its alignment's point (D659), its words moved into an element
 * of their own scaled about that point, which stays still as it grows (D707 §1): words itself may be
 * turned at the foot, and a placed line's own element is moved and turned, each by a `transform` of
 * its own, so the scale is given an element of its own.
 */
export function growingLineOf(
  words: HTMLElement,
  line: { readonly grow: LineGrow; readonly alignment: number; readonly startTime: number },
): GrowingLine {
  const element = words.ownerDocument.createElement("span");
  element.append(...words.childNodes);
  words.append(element);
  const point = movedFromPoint(line.alignment);
  const { style } = element;
  style.display = "inline-block";
  style.transformOrigin = `${String(-point.across * 100)}% ${String(-point.down * 100)}%`;
  return { element, grow: line.grow, startTime: line.startTime };
}

/**
 * Draws each of lines as large as its growth says at the video's time now, as it stands: what its
 * animation is drawn over, and all a browser that animates nothing draws (D707 §4).
 */
export function drawGrowsAt(lines: readonly GrowingLine[], now: number): void {
  for (const { element, grow, startTime } of lines) {
    element.style.transform = cssScaleOf(scaleAt(grow, now - startTime));
  }
}
