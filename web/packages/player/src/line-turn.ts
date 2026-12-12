// SPDX-License-Identifier: MPL-2.0

/**
 * How Simple turns a line about the screen's axis: by its degrees, counter-clockwise as ASS
 * has them, never a whole turn, about its pivot. The pivot is `\org`'s point, as a share of the
 * picture's width from its left and of its height from its top; undefined, the line's own anchor, the
 * point its alignment names, which `\pos` or its alignment puts at its place. A line at the foot
 * turns about its bottom's middle and takes no `\org`.
 */
export interface LineTurn {
  readonly degrees: number;
  readonly pivot: { readonly x: number; readonly y: number } | undefined;
}

/**
 * `\frz<degrees>` or its alias `\fr<degrees>`: a line's rotation about the screen's axis. `\frx` and
 * `\fry`, which tilt it out of the screen, are neither, so a line carrying them is drawn as without.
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
 * what a turned placed line is kept on the picture and clear of others by (D660).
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
