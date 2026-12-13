// SPDX-License-Identifier: MPL-2.0

/**
 * A drawing Simple draws (D706 §3): one figure of straight sides, its box's width and height as
 * shares of the track's frame, and its corners as shares of that box, across and down.
 */
export interface LineShape {
  readonly width: number;
  readonly height: number;
  readonly corners: readonly (readonly [number, number])[];
}

/** `\p<n>` in an override block: what follows is a drawing, its numbers 2^(n-1) to a frame's pixel. */
const drawingTag = /\{[^}]*\\p\s*([1-9])[^}]*\}/;

/** Whether a Dialogue's text holds a drawing. */
export function hasDrawing(text: string): boolean {
  return drawingTag.test(text);
}

/** The last `\fscx` or `\fscy` (axis x or y) of text's override blocks, as a share; 1 with none. */
function scaleOf(text: string, axis: "x" | "y"): number {
  const tags = [...text.matchAll(new RegExp(`\\\\fsc${axis}\\s*([\\d.]+)`, "g"))];
  const percent = Number(tags.at(-1)?.[1] ?? "100");
  return Number.isNaN(percent) ? 1 : percent / 100;
}

/**
 * The corners a drawing's commands give, in the drawing's own numbers: one figure, begun by `m` and
 * drawn by `l`; undefined for a drawing with a curve (`b`, `s`), a second figure, or fewer than
 * three corners.
 */
function cornersOf(commands: string): [number, number][] | undefined {
  const numbers: number[] = [];
  let figures = 0;
  for (const word of commands.trim().split(/\s+/)) {
    if (word === "m") {
      figures += 1;
    } else if (word !== "l" && word !== "n") {
      const number = Number(word);
      if (Number.isNaN(number)) {
        return undefined;
      }
      numbers.push(number);
    }
  }
  if (figures !== 1 || numbers.length < 6 || numbers.length % 2 === 1) {
    return undefined;
  }
  return Array.from({ length: numbers.length / 2 }, (_, index) => [
    numbers[index * 2] ?? 0,
    numbers[index * 2 + 1] ?? 0,
  ]);
}

/**
 * The drawing of a Dialogue's text as Simple draws one, in a track of frame: undefined for text with
 * no drawing, and for a drawing that is not one figure of straight sides down and right of its own
 * zero point, which is left out. Its size is the drawing's, by its `\p` scale and the line's `\fscx`
 * and `\fscy`.
 */
export function lineShapeOf(
  text: string,
  frame: { readonly width: number; readonly height: number },
): LineShape | undefined {
  const drawing = drawingTag.exec(text);
  if (drawing === null) {
    return undefined;
  }
  const corners = cornersOf(text.replace(/\{[^}]*\}/g, " "));
  if (corners === undefined || corners.some(([x, y]) => x < 0 || y < 0)) {
    return undefined;
  }
  const across = Math.max(...corners.map(([x]) => x));
  const down = Math.max(...corners.map(([, y]) => y));
  if (across <= 0 || down <= 0) {
    return undefined;
  }
  const perPixel = 2 ** (Number(drawing[1]) - 1);
  return {
    width: ((across / perPixel) * scaleOf(text, "x")) / frame.width,
    height: ((down / perPixel) * scaleOf(text, "y")) / frame.height,
    corners: corners.map(([x, y]) => [x / across, y / down]),
  };
}

/** A share as a CSS percentage, to a hundredth. */
function percent(share: number): string {
  return `${String(Math.round(share * 10000) / 100)}%`;
}

/**
 * Makes element the drawing shape, filled with drawn's colour: a block with no words, cut to the
 * figure; or, with an outline of some width (D710), a block holding the figure over eight copies of
 * it in the outline's colour, each moved out by the outline's width. Its size is the picture's to
 * give (`sizeShape`).
 */
export function drawShape(
  element: HTMLElement,
  shape: LineShape,
  drawn: { readonly colour: string; readonly outline?: ShapeOutline | undefined },
): void {
  element.replaceChildren();
  const { style } = element;
  style.display = "block";
  style.textShadow = "none";
  const corners = shape.corners.map(([x, y]) => `${percent(x)} ${percent(y)}`);
  const figure = `polygon(${corners.join(", ")})`;
  const { outline } = drawn;
  if (outline === undefined || outline.width <= 0) {
    style.backgroundColor = drawn.colour;
    style.clipPath = figure;
    return;
  }
  // A cut clips what stands outside it, an outline too: so the line itself is left whole and holds
  // the figure's copies, each cut to the figure, the outline's moved out from under the fill's.
  style.position = "relative";
  const copies = outlineSteps.map(([x, y]) => {
    const copy = copyOf(element, figure, outline.colour);
    copy.style.transform = `translate(${em(x * outline.width)}, ${em(y * outline.width)})`;
    return copy;
  });
  element.append(...copies, copyOf(element, figure, drawn.colour));
}

/** The outline of a drawing: its colour, a CSS colour, and its width as a share of the line's size. */
export interface ShapeOutline {
  readonly colour: string;
  readonly width: number;
}

const diagonal = Math.SQRT1_2;

/** Where the outline's copies of a figure stand from it, in widths of the outline: eight ways round. */
const outlineSteps: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-diagonal, -diagonal],
  [diagonal, -diagonal],
  [-diagonal, diagonal],
  [diagonal, diagonal],
];

/** A copy of a drawing's figure in colour, filling the line it is made for. */
function copyOf(line: HTMLElement, figure: string, colour: string): HTMLElement {
  const copy = line.ownerDocument.createElement("span");
  copy.style.position = "absolute";
  copy.style.inset = "0";
  copy.style.backgroundColor = colour;
  copy.style.clipPath = figure;
  return copy;
}

/** A length in em, to the thousandth. */
function em(share: number): string {
  return `${String(Math.round(share * 1000) / 1000)}em`;
}

/** Sizes a drawing's element in a picture shown so many px wide and high. */
export function sizeShape(
  element: HTMLElement,
  shape: LineShape,
  picture: { readonly width: number; readonly height: number },
): void {
  const { style } = element;
  style.width = `${String(Math.round(shape.width * picture.width * 100) / 100)}px`;
  style.height = `${String(Math.round(shape.height * picture.height * 100) / 100)}px`;
}
