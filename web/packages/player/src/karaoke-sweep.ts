// SPDX-License-Identifier: MPL-2.0

import { changeAlong, type LineChange } from "./line-animation.ts";

/**
 * A karaoke syllable's sweep on the page (D707 §3): a copy of its words in its lit colour, in a window
 * that hides what is outside it, laid over the syllable, which stays unlit under it. As the sweep
 * goes the window moves in from the left and the copy, inside it, the other way, so the copy stands
 * still over the syllable and is shown from its left edge to the sweep's: each a `transform`, which
 * the browser moves without laying the page out again or painting the words afresh.
 */
export interface KaraokeSweep {
  readonly window: HTMLElement;
  readonly copy: HTMLElement;
  /** How long it takes, in seconds of the video's time, from its syllable's time. */
  readonly seconds: number;
}

/**
 * Lays a sweep seconds long in colour lit over piece, a karaoke syllable's words or a part of them:
 * the window, hidden from whoever reads the page, which reads the words once, in piece.
 */
export function sweepIn(piece: HTMLElement, seconds: number, lit: string): KaraokeSweep {
  const page = piece.ownerDocument;
  const shown = page.createElement("span");
  const copy = page.createElement("span");
  copy.textContent = piece.textContent;
  // As wide as the window whatever its words measure: the two move by shares of their own widths,
  // and a copy wider than its window (a space at a line's end, which the syllable does not keep)
  // would start out to the right and slide into place as it is shown.
  copy.style.flex = "none";
  copy.style.width = "100%";
  copy.style.whiteSpace = "pre";
  copy.style.color = lit;
  shown.setAttribute("aria-hidden", "true");
  const { style } = shown;
  style.position = "absolute";
  style.inset = "0";
  style.overflow = "hidden";
  // The window is as tall as the syllable's font, the copy as its line: centred, the copy's words
  // stand at the height of the syllable's own, not lower by half of what the line is taller.
  style.display = "flex";
  style.alignItems = "center";
  shown.append(copy);
  const own = piece.style;
  own.position = "relative";
  piece.append(shown);
  return { window: shown, copy, seconds };
}

/** How far a sweep so long has gone, 0 to 1, seconds from its syllable's time: evenly, as libass's. */
function shareSwept(sweep: KaraokeSweep, seconds: number): number {
  return Math.min(Math.max(seconds / sweep.seconds, 0), 1);
}

/** The window's and the copy's transforms a sweep share of the way along is drawn by. */
function transformsAt(share: number): { readonly window: string; readonly copy: string } {
  const percent = Math.round((1 - share) * 1000) / 10;
  return {
    window: percent === 0 ? "translateX(0%)" : `translateX(-${String(percent)}%)`,
    copy: `translateX(${String(percent)}%)`,
  };
}

/**
 * A sweep as the browser animates it (D707 §3), from its line's start, its syllable's time
 * waitSeconds after: held until then, then its window's `transform` from `translateX(-100%)` to
 * none, and its copy's from `translateX(100%)` to none. A change runs from its line's start because
 * one started at a time still to come would run at once.
 */
export function sweepChangesOf(
  sweep: KaraokeSweep,
  waitSeconds: number,
): { readonly window: LineChange; readonly copy: LineChange } | undefined {
  const along = (part: "window" | "copy"): LineChange | undefined =>
    changeAlong("transform", [waitSeconds, waitSeconds + sweep.seconds], {
      at: (seconds) => [shareSwept(sweep, seconds - waitSeconds)],
      valueOf: ([share = 0]) => transformsAt(share)[part],
    });
  const shown = along("window");
  const copy = along("copy");
  return shown === undefined || copy === undefined ? undefined : { window: shown, copy };
}

/**
 * Draws sweep as it stands seconds from its syllable's time: what its animation is drawn over, and
 * all a browser that animates nothing draws (D707 §4).
 */
export function drawSweepAt(sweep: KaraokeSweep, seconds: number): void {
  const transforms = transformsAt(shareSwept(sweep, seconds));
  const { window: shown, copy } = sweep;
  shown.style.transform = transforms.window;
  copy.style.transform = transforms.copy;
}
