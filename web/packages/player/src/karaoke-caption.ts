// SPDX-License-Identifier: MPL-2.0

import { normalisedIndexes, type Karaoke } from "./subtitle-colours.ts";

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

/** The text nodes in line, in the order its words read. */
function textNodesOf(line: HTMLElement): Text[] {
  const walker = line.ownerDocument.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Text) {
      nodes.push(node);
    }
  }
  return nodes;
}

/** Which of karaoke's syllables the character at a normalised index is in: the last starting at or before it. */
function syllableAt(karaoke: Karaoke, index: number): number {
  let found = 0;
  karaoke.syllables.forEach((syllable, at) => {
    if (syllable.start <= index) {
      found = at;
    }
  });
  return found;
}

/**
 * Replaces node by a piece for each run of its characters in one syllable of karaoke, indexes each
 * character's normalised index, startTime the video's time the line starts.
 */
function splitBySyllable(
  node: Text,
  karaoke: Karaoke,
  of: { readonly indexes: readonly number[]; readonly startTime: number },
): LitPiece[] {
  const runs: { text: string; readonly syllable: number }[] = [];
  for (let index = 0; index < node.data.length; index++) {
    const syllable = syllableAt(karaoke, of.indexes[index] ?? 0);
    const run = runs.at(-1);
    if (run?.syllable === syllable) {
      run.text += node.data.charAt(index);
    } else {
      runs.push({ text: node.data.charAt(index), syllable });
    }
  }
  const pieces = runs.map((run) => {
    const element = node.ownerDocument.createElement("span");
    element.textContent = run.text;
    return { element, at: of.startTime + (karaoke.syllables[run.syllable]?.at ?? 0) };
  });
  node.replaceWith(...pieces.map((piece) => piece.element));
  return pieces;
}

/**
 * line, a cue's words starting at the video's time startTime, split into karaoke's syllables (D656
 * §2); undefined, line left whole in its text's colour, when its words' length is not karaoke's,
 * counted as `normalisedIndexes` counts (D656 §3). Emphasis stays: only its text is split.
 */
export function karaokeLineOf(
  line: HTMLElement,
  karaoke: Karaoke,
  startTime: number,
): KaraokeLine | undefined {
  const nodes = textNodesOf(line);
  const { indexes, length } = normalisedIndexes(nodes.map((node) => node.data).join(""));
  if (length !== karaoke.length) {
    return undefined;
  }
  const pieces: LitPiece[] = [];
  let offset = 0;
  for (const node of nodes) {
    const ownIndexes = indexes.slice(offset, offset + node.data.length);
    offset += node.data.length;
    pieces.push(...splitBySyllable(node, karaoke, { indexes: ownIndexes, startTime }));
  }
  return { pieces, lit: karaoke.lit, unlit: karaoke.unlit };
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
