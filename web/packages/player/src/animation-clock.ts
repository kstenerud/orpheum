// SPDX-License-Identifier: MPL-2.0

/**
 * How often Simple works out what changes in a line as it shows, in seconds of the video (D689): the
 * one clock every line's fading and moving steps on, ten times a second, the owner's (2026-12-13): a
 * line jumps to where it would be at each step and is left alone between, never drawn each frame, so
 * a weak device is not overloaded; a browser's every frame cost a Fire TV stick frames of the film
 * (idiosyncrasies.md).
 */
const animationStepSeconds = 0.1;

/** The clock's next step after the video's time now: the next whole multiple of its step. */
export function nextStepAfter(now: number): number {
  // A time a hair short of a step, as a timer leaves it, is taken as on it.
  return (Math.floor(now / animationStepSeconds + 0.001) + 1) * animationStepSeconds;
}

/**
 * The clock's step at or after a time of the video: when a change due at that time is drawn. Every
 * change in the lines as they show waits for the clock (D691), so the caption is drawn as a whole at
 * most ten times a second however many lines change and whenever each starts.
 */
export function stepAtOrAfter(time: number): number {
  return Math.ceil(time / animationStepSeconds - 0.001) * animationStepSeconds;
}
