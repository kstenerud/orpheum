// SPDX-License-Identifier: MPL-2.0

import { nextStepAfter } from "./animation-clock.ts";

/** A point, in the script's frame or as shares of the picture, as its holder says. */
interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * How a line moves (D690): in a straight line from its place to the point x, y, in its place's own
 * measure, starting `from` and arriving `until`, in seconds from the line's start; it stands at its
 * place before and at the point after.
 */
export interface LineMove extends Point {
  readonly from: number;
  readonly until: number;
}

/**
 * `\move(x1,y1,x2,y2)` or `\move(x1,y1,x2,y2,t1,t2)`: a line goes from its first point to its second,
 * over its whole time or from t1 to t2, in ms from its start.
 */
const moveTag =
  /^move\s*\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*(?:,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*)?\)/;

/**
 * The place a `\move` tag starts a line durationSeconds long at, and how it moves from there, in the
 * script's frame; undefined for another tag. Times that are both 0, or missing, are the line's whole
 * time, and times the wrong way round are swapped, as libass takes them.
 */
export function movedPlaceOf(
  tag: string,
  durationSeconds: number,
): (Point & { readonly move: LineMove }) | undefined {
  const moved = moveTag.exec(tag);
  if (moved === null) {
    return undefined;
  }
  const number = (group: number): number => Number(moved[group] ?? 0);
  const times = [number(5) / 1000, number(6) / 1000];
  const window = { from: Math.min(...times), until: Math.max(...times) };
  const wholeTime = { from: 0, until: durationSeconds };
  return {
    x: number(1),
    y: number(2),
    move: { x: number(3), y: number(4), ...(window.until <= 0 ? wholeTime : window) },
  };
}

/** Where a line placed at `at`, moving so, stands seconds from its start. */
export function movedAt<Place extends Point>(place: Place, move: LineMove, seconds: number): Place {
  if (seconds <= move.from) {
    return place;
  }
  const share = seconds >= move.until ? 1 : (seconds - move.from) / (move.until - move.from);
  return {
    ...place,
    x: place.x + (move.x - place.x) * share,
    y: place.y + (move.y - place.y) * share,
  };
}

/**
 * The video's time a line started at startTime, moving so, next stands elsewhere after now: the
 * clock's next step while it moves, else its move's start, undefined once it has arrived.
 */
export function nextMoveOf(move: LineMove, startTime: number, now: number): number | undefined {
  const seconds = now - startTime;
  if (seconds < move.from) {
    return startTime + move.from;
  }
  return seconds < move.until ? nextStepAfter(now) : undefined;
}
