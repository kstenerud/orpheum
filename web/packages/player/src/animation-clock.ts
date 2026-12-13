// SPDX-License-Identifier: MPL-2.0

/**
 * The step of the clock Simple draws its own timed changes at, in seconds of the video (D689, D691):
 * a line shown or hidden at an instant and a karaoke syllable's lighting, twenty a second (D693; ten
 * at first), the owner's (2026-12-13), so near changes are drawn together, the caption changing as a
 * whole. A line's fade, move and turn are not stepped: the browser animates each (D699).
 */
const animationStepSeconds = 0.05;

/**
 * The clock's step at or after a time of the video: when a change due at that time is drawn. Every
 * change Simple times itself waits for the clock (D691), so the caption is drawn as a whole at most
 * twenty times a second however many lines change and whenever each starts.
 */
export function stepAtOrAfter(time: number): number {
  return Math.ceil(time / animationStepSeconds - 0.001) * animationStepSeconds;
}
