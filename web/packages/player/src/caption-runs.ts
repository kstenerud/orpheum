// SPDX-License-Identifier: MPL-2.0

import { drawEdge } from "./caption-edge.ts";
import { normalisedIndexes, type LineParts } from "./subtitle-colours.ts";

/** A piece of a line's words on the page, and which of the line's runs it is in. */
interface RunPiece {
  readonly element: HTMLElement;
  readonly run: number;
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

/** Which of runs, each by where it starts, the character at a normalised index is in: the last starting at or before it. */
function runAt(starts: readonly number[], index: number): number {
  let found = 0;
  starts.forEach((start, run) => {
    if (start <= index) {
      found = run;
    }
  });
  return found;
}

/**
 * Replaces node by a piece for each stretch of its characters in one of runs, each run by where it
 * starts, indexes each character's normalised index.
 */
function splitNode(node: Text, starts: readonly number[], indexes: readonly number[]): RunPiece[] {
  const stretches: { text: string; readonly run: number }[] = [];
  for (let index = 0; index < node.data.length; index++) {
    const run = runAt(starts, indexes[index] ?? 0);
    const stretch = stretches.at(-1);
    if (stretch?.run === run) {
      stretch.text += node.data.charAt(index);
    } else {
      stretches.push({ text: node.data.charAt(index), run });
    }
  }
  const pieces = stretches.map(({ text, run }) => {
    const element = node.ownerDocument.createElement("span");
    element.textContent = text;
    return { element, run };
  });
  node.replaceWith(...pieces.map((piece) => piece.element));
  return pieces;
}

/**
 * line, a cue's words, split into runs, each by where it starts in the words, counted as
 * `normalisedIndexes` counts, length the count of the words the runs were read from: the one way a
 * line's words are matched to what its tags say of them, a karaoke line's syllables (D656 §3) and a
 * line's parts (D702). Undefined, line left whole, where its words' length is not length. Emphasis
 * stays: only its text is split.
 */
export function splitIntoRuns(
  line: HTMLElement,
  starts: readonly number[],
  length: number,
): RunPiece[] | undefined {
  const nodes = textNodesOf(line);
  const { indexes, length: own } = normalisedIndexes(nodes.map((node) => node.data).join(""));
  if (own !== length) {
    return undefined;
  }
  const pieces: RunPiece[] = [];
  let offset = 0;
  for (const node of nodes) {
    const ownIndexes = indexes.slice(offset, offset + node.data.length);
    offset += node.data.length;
    pieces.push(...splitNode(node, starts, ownIndexes));
  }
  return pieces;
}

/** Draws element, a piece of a line, as its part says. */
function drawPart(
  element: HTMLElement,
  part: LineParts["parts"][number],
  isAtItsPoint: boolean,
): void {
  const { style } = element;
  if (part.colour !== undefined) {
    style.color = part.colour;
  }
  if (part.size !== undefined) {
    style.fontSize = `${String(part.size)}em`;
  }
  if (part.edge !== undefined) {
    drawEdge(element, part.edge, isAtItsPoint);
  }
  if (part.isStruck === true) {
    style.textDecorationLine = "line-through";
  }
}

/**
 * Draws each of line's parts (D702, D705, D709) struck through where it is, in its colour, its size, a share of the line's own, as em,
 * so it scales with the line as the picture does, and its edge (`drawEdge`), isAtItsPoint whether
 * the line stands at the point its file gives it; line left whole where its words do not match the
 * parts.
 */
export function drawLineParts(line: HTMLElement, parts: LineParts, isAtItsPoint: boolean): void {
  const pieces = splitIntoRuns(
    line,
    parts.parts.map((part) => part.start),
    parts.length,
  );
  for (const piece of pieces ?? []) {
    const part = parts.parts[piece.run];
    if (part !== undefined) {
      drawPart(piece.element, part, isAtItsPoint);
    }
  }
}
