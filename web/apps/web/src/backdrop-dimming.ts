// SPDX-License-Identifier: MPL-2.0

/**
 * How far a title's backdrop is dimmed so the words over it stay readable (the owner, 2026-11-28: a
 * light picture left the page's grey words unreadable): the picture is drawn at the stylesheet's
 * opacity where even its lightest part leaves them readable, and lower by as much as it takes where
 * not. Measured in the browser from the picture itself, as it loads, before it is first painted.
 */

/** A colour's red, green and blue, each 0 to 1 as sRGB codes them. */
export type Rgb = readonly [number, number, number];

/**
 * The contrast the page's quietest words keep with what is behind them: WCAG 2.2's 1.4.3 for text
 * of the body's size. A justified constant.
 */
export const readableContrast = 4.5;

/**
 * The cells a picture is measured in, across and down: each the average of a part of it a line of
 * words crosses, so one bright lamp does not dim a dark picture and a bright sky does. A justified
 * constant.
 */
const cellsAcross = 16;
const cellsDown = 9;

/**
 * How many of the rows, from the top, the words lie over: below them the backdrop fades into the
 * page (title-head.css's mask) and nothing is read on it. A justified constant.
 */
const rowsUnderWords = 7;

/** How finely the opacity is found: closer than an eye tells. A justified constant. */
const opacitySteps = 12;

/** A colour's relative luminance (WCAG 2.2's definition). */
export function luminanceOf(colour: Rgb): number {
  const linear = (channel: number): number =>
    channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(colour[0]) + 0.7152 * linear(colour[1]) + 0.0722 * linear(colour[2]);
}

/** The contrast of words of wordsLuminance on a ground of groundLuminance, 1 to 21. */
export function contrastOf(wordsLuminance: number, groundLuminance: number): number {
  const lighter = Math.max(wordsLuminance, groundLuminance);
  const darker = Math.min(wordsLuminance, groundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

/** What cell looks like drawn at opacity over ground. */
function drawnOver(cell: Rgb, opacity: number, ground: Rgb): Rgb {
  const mixed = (over: number, under: number): number => over * opacity + under * (1 - opacity);
  return [mixed(cell[0], ground[0]), mixed(cell[1], ground[1]), mixed(cell[2], ground[2])];
}

/**
 * The opacity, atMost at most, at which a picture of cells drawn over ground leaves words readable
 * on every one of them: atMost where they are so already, else the highest that does.
 */
export function readableOpacity(
  cells: readonly Rgb[],
  colours: { readonly ground: Rgb; readonly words: Rgb },
  atMost: number,
): number {
  const wordsLuminance = luminanceOf(colours.words);
  const isReadableAt = (opacity: number): boolean =>
    cells.every(
      (cell) =>
        contrastOf(wordsLuminance, luminanceOf(drawnOver(cell, opacity, colours.ground))) >=
        readableContrast,
    );
  if (isReadableAt(atMost)) {
    return atMost;
  }
  let [low, high] = [0, atMost];
  for (let step = 0; step < opacitySteps; step += 1) {
    const middle = (low + high) / 2;
    if (isReadableAt(middle)) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return low;
}

/** A #rrggbb colour's parts; undefined where text is none. */
export function rgbOfHex(text: string): Rgb | undefined {
  const found = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text.trim());
  if (found === null) {
    return undefined;
  }
  const part = (at: number): number => Number.parseInt(found[at] ?? "0", 16) / 255;
  return [part(1), part(2), part(3)];
}

/** The cells of image under the words, each its part's average; undefined where it cannot be read. */
function cellsUnderWords(image: HTMLImageElement): Rgb[] | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = cellsAcross;
  canvas.height = cellsDown;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (context === null) {
    return undefined;
  }
  try {
    context.drawImage(image, 0, 0, cellsAcross, cellsDown);
    const { data } = context.getImageData(0, 0, cellsAcross, rowsUnderWords);
    const cells: Rgb[] = [];
    for (let at = 0; at + 3 < data.length; at += 4) {
      cells.push([(data[at] ?? 0) / 255, (data[at + 1] ?? 0) / 255, (data[at + 2] ?? 0) / 255]);
    }
    return cells;
  } catch {
    return undefined; // a picture of another origin is not to be read; it stays as the sheet draws it
  }
}

/** The custom property a backdrop's own opacity is given by, where its picture needs less. */
export const backdropOpacityProperty = "--title-head-backdrop-opacity";

/**
 * Dims image, a backdrop that has just loaded, as far as the page's quiet words over it need: its
 * opacity is the stylesheet's, read with the last picture's dimming taken off, or less.
 */
export function dimToReadable(image: HTMLImageElement): void {
  image.style.removeProperty(backdropOpacityProperty);
  const page = getComputedStyle(document.documentElement);
  const ground = rgbOfHex(page.getPropertyValue("--color-background"));
  const words = rgbOfHex(page.getPropertyValue("--color-muted"));
  const atMost = Number.parseFloat(getComputedStyle(image).opacity);
  const cells = cellsUnderWords(image);
  if (ground === undefined || words === undefined || cells === undefined || !(atMost > 0)) {
    return;
  }
  const opacity = readableOpacity(cells, { ground, words }, atMost);
  if (opacity < atMost) {
    // Rounded down: up would leave the words a hair short of readable.
    image.style.setProperty(backdropOpacityProperty, String(Math.floor(opacity * 1000) / 1000));
  }
}
