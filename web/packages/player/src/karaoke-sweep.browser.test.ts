// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { sweepIn } from "./karaoke-sweep.ts";

/** Where the words of element's first text are drawn on the page. */
function wordsBoxOf(element: Element): DOMRect {
  const range = element.ownerDocument.createRange();
  const words = element.firstChild;
  if (words === null) {
    throw new Error("the element has no words");
  }
  range.selectNodeContents(words);
  return range.getBoundingClientRect();
}

describe("a karaoke syllable's sweep, in a real browser", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("draws the lit copy's words at the height of the syllable's own, in a line taller than its font", () => {
    const line = document.createElement("div");
    line.style.font = "40px sans-serif";
    line.style.lineHeight = "2";
    const piece = document.createElement("span");
    piece.textContent = "syllable";
    line.append(piece);
    document.body.append(line);
    const own = wordsBoxOf(piece);

    const { copy } = sweepIn(piece, 1, "rgb(255, 0, 0)");

    const lit = wordsBoxOf(copy);
    expect(lit.top).toBeCloseTo(own.top, 0);
    expect(lit.left).toBeCloseTo(own.left, 0);
    expect(lit.height).toBeCloseTo(own.height, 0);
  });
});
