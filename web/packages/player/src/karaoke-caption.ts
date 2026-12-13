// SPDX-License-Identifier: MPL-2.0

import { splitIntoRuns } from "./caption-runs.ts";
import { drawSweepAt, sweepIn, type KaraokeSweep } from "./karaoke-sweep.ts";
import type { Karaoke } from "./subtitle-colours.ts";

/**
 * A piece of a karaoke line's words on the page, and the video's time at which it lights, or, for a
 * syllable of `\kf` or `\K`, its lit colour starts to sweep across it (D707 §3).
 */
export interface LitPiece {
  readonly element: HTMLElement;
  readonly at: number;
  readonly sweep?: KaraokeSweep;
}

/**
 * A karaoke line drawn on the page (D656 §2): its words split into pieces, one or more for each
 * syllable (more where emphasis splits one), each drawn unlit until its syllable's time, then lit; a
 * sweeping syllable's lit over its sweep's time (D707 §3), each of its pieces over all of it.
 */
export interface KaraokeLine {
  readonly pieces: readonly LitPiece[];
  readonly lit: string;
  readonly unlit: string;
  /** The video's time its line starts at. */
  readonly startTime: number;
}

/**
 * line, a cue's words starting at the video's time startTime, split into karaoke's syllables (D656
 * §2) by `splitIntoRuns`; undefined, line left whole in its text's colour, when its words' length is
 * not karaoke's (D656 §3). Emphasis stays: only its text is split.
 */
export function karaokeLineOf(
  line: HTMLElement,
  karaoke: Karaoke,
  startTime: number,
): KaraokeLine | undefined {
  const { syllables } = karaoke;
  const pieces = splitIntoRuns(
    line,
    syllables.map((syllable) => syllable.start),
    karaoke.length,
  );
  if (pieces === undefined) {
    return undefined;
  }
  return {
    pieces: pieces.map(({ element, run }) => {
      const syllable = syllables[run];
      const seconds = syllable?.sweepSeconds;
      return {
        element,
        at: startTime + (syllable?.at ?? 0),
        ...(seconds === undefined ? {} : { sweep: sweepIn(element, seconds, karaoke.lit) }),
      };
    }),
    lit: karaoke.lit,
    unlit: karaoke.unlit,
    startTime,
  };
}

/**
 * Draws each piece of lines lit whose time has come by the video's time now, every other unlit, so
 * a seek lights the right ones at once (D656 §2), a sweeping one lit once its sweep is done and its
 * sweep drawn as it stands (D707 §3, §4); the video's time the next lights or starts or ends its
 * sweep, undefined when none is still to.
 */
export function lightKaraokeAt(lines: readonly KaraokeLine[], now: number): number | undefined {
  let next: number | undefined;
  for (const line of lines) {
    for (const piece of line.pieces) {
      const sweepEnd = piece.at + (piece.sweep?.seconds ?? 0);
      const isLit = sweepEnd <= now;
      piece.element.style.color = isLit ? line.lit : line.unlit;
      if (piece.sweep !== undefined) {
        drawSweepAt(piece.sweep, now - piece.at);
      }
      if (!isLit) {
        const wake = piece.at > now ? piece.at : sweepEnd;
        next = Math.min(next ?? wake, wake);
      }
    }
  }
  return next;
}
