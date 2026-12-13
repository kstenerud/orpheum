// SPDX-License-Identifier: MPL-2.0

/**
 * How often Simple works out what changes in a line as it shows, in seconds of the video (D689): the
 * one clock every line's fading and moving steps on, twenty times a second (D693; ten at first), the owner's (2026-12-13): a
 * line jumps to where it would be at each step and is left alone between, never drawn each frame, so
 * a weak device is not overloaded; a browser's every frame cost a Fire TV stick frames of the film
 * (idiosyncrasies.md).
 */
const animationStepSeconds = 0.05;

/**
 * How far short of a step, as a share of one, a time still counts as on it: a timer set for a step
 * wakes with the video's time a millisecond or more short of it (seen in Chrome, 2026-12-13), and a
 * hair's allowance had the caption drawn again 40 ms later, some seventeen times a second for the
 * clock's ten. A fifth of a step is 10 ms, under the least wait of a timer. A justified constant.
 */
const countsAsOnStepShare = 0.2;

/**
 * The clock's next step after the video's time now: the next whole multiple of its step, a time just
 * short of a step taken as on it.
 */
export function nextStepAfter(now: number): number {
  return (Math.floor(now / animationStepSeconds + countsAsOnStepShare) + 1) * animationStepSeconds;
}

/**
 * The clock's step at or after a time of the video: when a change due at that time is drawn. Every
 * change in the lines as they show waits for the clock (D691), so the caption is drawn as a whole at
 * most twenty times a second however many lines change and whenever each starts.
 */
export function stepAtOrAfter(time: number): number {
  return Math.ceil(time / animationStepSeconds - 0.001) * animationStepSeconds;
}
