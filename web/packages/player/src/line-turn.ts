// SPDX-License-Identifier: MPL-2.0

import { blocksBeforeWordsOf, transformTag } from "./ass-text.ts";

/**
 * How Simple turns a line about the screen's axis: by its degrees as it starts, counter-clockwise as
 * ASS has them, about its pivot, and then by each of its turnings over its time (`\t`, D699) in
 * order. The pivot is `\org`'s point, as a share of the picture's width from its left and of its
 * height from its top; undefined, the line's own anchor, the point its alignment names, which `\pos`
 * or its alignment puts at its place. A line at the foot turns about its bottom's middle and takes no
 * `\org`.
 */
export interface LineTurn {
  readonly degrees: number;
  readonly pivot: { readonly x: number; readonly y: number } | undefined;
  /** Its turnings over its time, in its file's order; undefined or none for a turn that stays. */
  readonly turnings?: readonly TurnOverTime[];
}

/**
 * When a `\t` changes a line: from `from` until `until`, in seconds from the line's start, the share
 * of the way it has gone at a time the share of that time gone raised to acceleration, as libass paces
 * it: 1 even, above 1 slow first, below 1 fast first.
 */
export interface TransformTiming {
  readonly from: number;
  readonly until: number;
  readonly acceleration: number;
}

/** A `\t` that turns a line (D699): to degrees, over its timing. */
export interface TurnOverTime extends TransformTiming {
  readonly degrees: number;
}

/**
 * The turnings of a line durationSeconds long by the `\t` transforms in the override blocks before
 * its first words, where its turn is read too, in their order: each whose tags carry a `\frz` or
 * `\fr`, to its last. `\t(tags)` and `\t(accel,tags)` run the whole line; `\t(t1,t2,tags)` and
 * `\t(t1,t2,accel,tags)` from t1 to t2, in ms, times both 0 the whole line, as libass takes them.
 * Every other tag in a transform is not drawn.
 */
export function turningsOf(text: string, durationSeconds: number): TurnOverTime[] {
  return transformsBeforeWordsOf(text, durationSeconds).flatMap(({ timing, tags }) => {
    const degrees = tags.map(rotationOf).findLast((rotation) => rotation !== undefined);
    return degrees === undefined ? [] : [{ degrees, ...timing }];
  });
}

/**
 * The `\t` transforms in the override blocks before a line's first words, in their order, the line
 * durationSeconds long: each one's timing (`timingOf`) and its tags, each trimmed; one with no tags
 * is none.
 */
export function transformsBeforeWordsOf(
  text: string,
  durationSeconds: number,
): { readonly timing: TransformTiming; readonly tags: readonly string[] }[] {
  return [...blocksBeforeWordsOf(text).matchAll(transformTag)].flatMap((transform) => {
    const body = transform[1] ?? "";
    const tagsFrom = body.indexOf("\\");
    if (tagsFrom < 0) {
      return [];
    }
    const tags = body
      .slice(tagsFrom + 1)
      .split("\\")
      .map((tag) => tag.trim());
    return [{ timing: timingOf(body.slice(0, tagsFrom), durationSeconds), tags }];
  });
}

/** When and how a `\t` whose numbers before its tags are leading goes, in a line durationSeconds long. */
function timingOf(leading: string, durationSeconds: number): TransformTiming {
  const numbers = leading
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map(Number);
  const hasTimes = numbers.length >= 2;
  const [first = 0, second = 0] = numbers;
  const named = hasTimes ? numbers[2] : numbers[0];
  const acceleration = named === undefined || !(named > 0) ? 1 : named;
  return !hasTimes || (first === 0 && second === 0)
    ? { from: 0, until: durationSeconds, acceleration }
    : { from: first / 1000, until: second / 1000, acceleration };
}

/** How far along its way a transform is, 0 to 1, seconds from its line's start, as libass paces it. */
export function shareGoneOf(turning: TransformTiming, seconds: number): number {
  if (seconds < turning.from) {
    return 0;
  }
  if (seconds >= turning.until) {
    return 1;
  }
  return ((seconds - turning.from) / (turning.until - turning.from)) ** turning.acceleration;
}

/**
 * The degrees a line turned so stands at, seconds from its start: its start's, taken by each turning
 * in order its share of the way to its own, as libass applies a line's `\t`s.
 */
export function degreesAt(turn: LineTurn, seconds: number): number {
  return (turn.turnings ?? []).reduce(
    (degrees, turning) => degrees + (turning.degrees - degrees) * shareGoneOf(turning, seconds),
    turn.degrees,
  );
}

/**
 * The points an uneven turning (an acceleration other than 1) is given to the browser at, evenly
 * between each two (D699 §5): eight, the lead's, so a curve of a second or more reads as one. A
 * justified constant.
 */
const unevenTurningPoints = 8;

/**
 * The times, in seconds from its line's start, between which a turn goes evenly: each turning's
 * start and end, and points along an uneven one.
 */
export function turnTimesOf(turn: LineTurn): number[] {
  return (turn.turnings ?? []).flatMap(timesAlongOf);
}

/**
 * The times, in seconds from its line's start, between which a transform so timed goes evenly: its
 * start and end, and points along an uneven one.
 */
export function timesAlongOf({ from, until, acceleration }: TransformTiming): number[] {
  const times = [from, until];
  if (acceleration !== 1 && until > from) {
    for (let point = 1; point < unevenTurningPoints; point += 1) {
      times.push(from + ((until - from) * point) / unevenTurningPoints);
    }
  }
  return times;
}

/** Whether a turn changes over its line's time (D699). */
export function isTurning(turn: LineTurn | undefined): boolean {
  return (turn?.turnings?.length ?? 0) > 0;
}

/**
 * `\frz<degrees>` or its alias `\fr<degrees>`: a line's rotation about the screen's axis. `\frx` and
 * `\fry`, which tilt it out of the screen, are neither, so a line carrying them is drawn as without,
 * still or turning over its time (D699 §5).
 */
const rotationTag = /^frz?\s*(-?[\d.]+)/;

/** `\org(x,y)`: the point a line turns about, in the script's frame. */
const pivotTag = /^org\s*\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/;

/** The degrees a `\frz` or `\fr` tag turns a line by, or undefined for another tag. */
export function rotationOf(tag: string): number | undefined {
  const rotation = rotationTag.exec(tag);
  return rotation === null ? undefined : Number(rotation[1]);
}

/** The point an `\org` tag turns a line about, in the script's frame, or undefined for another tag. */
export function pivotOf(tag: string): { readonly x: number; readonly y: number } | undefined {
  const pivot = pivotTag.exec(tag);
  return pivot === null ? undefined : { x: Number(pivot[1]), y: Number(pivot[2]) };
}

/** Whether degrees leave a line as it is: none, or whole turns. */
export function isLevel(degrees: number): boolean {
  return !Number.isFinite(degrees) || degrees % 360 === 0;
}

/**
 * The CSS rotation of a line turned by degrees, counter-clockwise as ASS has them: CSS's `rotate()`
 * turns clockwise, so they are negated.
 */
export function cssRotationOf(degrees: number): string {
  return `rotate(${String(-degrees)}deg)`;
}

/** A box, in CSS px. */
interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The upright box a box takes once turned by degrees about pivot, counter-clockwise as ASS has them:
 * what a turned placed line is kept on the picture by (D616 §3).
 */
export function turnedBoxOf(
  box: Box,
  pivot: { readonly left: number; readonly top: number },
  degrees: number,
): Box {
  // On a page, whose y runs down, a counter-clockwise turn is CSS's clockwise by -degrees.
  const radians = (-degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const corners = [
    [box.left, box.top],
    [box.left + box.width, box.top],
    [box.left, box.top + box.height],
    [box.left + box.width, box.top + box.height],
  ].map(([x = 0, y = 0]) => ({
    x: pivot.left + (x - pivot.left) * cos - (y - pivot.top) * sin,
    y: pivot.top + (x - pivot.left) * sin + (y - pivot.top) * cos,
  }));
  const left = Math.min(...corners.map((corner) => corner.x));
  const top = Math.min(...corners.map((corner) => corner.y));
  return {
    left,
    top,
    width: Math.max(...corners.map((corner) => corner.x)) - left,
    height: Math.max(...corners.map((corner) => corner.y)) - top,
  };
}
