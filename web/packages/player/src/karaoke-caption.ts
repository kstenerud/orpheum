// SPDX-License-Identifier: MPL-2.0

import { splitIntoRuns } from "./caption-runs.ts";
import type { Karaoke } from "./subtitle-colours.ts";

/** A piece of a karaoke line's words on the page, and the video's time at which it lights. */
interface LitPiece {
  readonly element: HTMLElement;
  readonly at: number;
}

/**
 * A karaoke line drawn on the page (D656 §2): its words split into pieces, one or more for each
 * syllable (more where emphasis splits one), each drawn unlit until its syllable's time, then lit.
 */
export interface KaraokeLine {
  readonly pieces: readonly LitPiece[];
  readonly lit: string;
  readonly unlit: string;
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
    pieces: pieces.map(({ element, run }) => ({
      element,
      at: startTime + (syllables[run]?.at ?? 0),
    })),
    lit: karaoke.lit,
    unlit: karaoke.unlit,
  };
}

/**
 * Draws each piece of lines lit whose time has come by the video's time now, every other unlit, so
 * a seek lights the right ones at once (D656 §2); the video's time the next lights, undefined when
 * none is still to.
 */
export function lightKaraokeAt(lines: readonly KaraokeLine[], now: number): number | undefined {
  let next: number | undefined;
  for (const line of lines) {
    for (const piece of line.pieces) {
      const isLit = piece.at <= now;
      piece.element.style.color = isLit ? line.lit : line.unlit;
      if (!isLit) {
        next = Math.min(next ?? piece.at, piece.at);
      }
    }
  }
  return next;
}
