// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  backdropOpacityProperty,
  contrastOf,
  dimToReadable,
  luminanceOf,
  readableContrast,
  readableOpacity,
  rgbOfHex,
  type Rgb,
} from "./backdrop-dimming.ts";

const ground: Rgb = [14 / 255, 15 / 255, 20 / 255];
const words: Rgb = [163 / 255, 163 / 255, 173 / 255];
const white: Rgb = [1, 1, 1];
const dusk: Rgb = [0.2, 0.18, 0.25];

/** The contrast the words keep on cell drawn at opacity over the ground. */
function contrastOn(cell: Rgb, opacity: number): number {
  const drawn: Rgb = [
    cell[0] * opacity + ground[0] * (1 - opacity),
    cell[1] * opacity + ground[1] * (1 - opacity),
    cell[2] * opacity + ground[2] * (1 - opacity),
  ];
  return contrastOf(luminanceOf(words), luminanceOf(drawn));
}

describe("a backdrop's dimming", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.removeAttribute("style");
    document.body.replaceChildren();
  });

  it("leaves a dark picture at the sheet's opacity", () => {
    expect(readableOpacity([dusk, dusk], { ground, words }, 0.4)).toBe(0.4);
  });

  it("draws a light picture only as strongly as leaves the quiet words readable on it", () => {
    expect(contrastOn(white, 0.4)).toBeLessThan(readableContrast); // unreadable as the sheet draws it
    const opacity = readableOpacity([dusk, white], { ground, words }, 0.4);
    expect(opacity).toBeLessThan(0.4);
    expect(opacity).toBeGreaterThan(0.1); // the picture is still there
    expect(contrastOn(white, opacity)).toBeGreaterThanOrEqual(readableContrast);
    expect(contrastOn(white, opacity + 0.01)).toBeLessThan(readableContrast); // and no darker than needed
  });

  it("reads a colour as the stylesheet writes it", () => {
    expect(rgbOfHex(" #0e0f14 ")).toEqual(ground);
    expect(rgbOfHex("rgb(0 0 0)")).toBeUndefined();
  });

  /** A loaded picture whose every measured cell is colour, on a page of the app's colours. */
  function loadedPictureOf(colour: Rgb): HTMLImageElement {
    document.documentElement.style.setProperty("--color-background", "#0e0f14");
    document.documentElement.style.setProperty("--color-muted", "#a3a3ad");
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: () => undefined,
      getImageData: () => ({
        data: Uint8ClampedArray.from(
          Array.from({ length: 16 * 7 }).flatMap(() => [
            colour[0] * 255,
            colour[1] * 255,
            colour[2] * 255,
            255,
          ]),
        ),
      }),
    } as unknown as CanvasRenderingContext2D);
    const image = document.createElement("img");
    image.style.opacity = "0.4";
    document.body.append(image);
    return image;
  }

  it("dims a light picture as it loads, and takes the dimming off for a dark one after it", () => {
    const light = loadedPictureOf(white);
    dimToReadable(light);
    const given = Number.parseFloat(light.style.getPropertyValue(backdropOpacityProperty));
    expect(given).toBeLessThan(0.4);
    expect(contrastOn(white, given)).toBeGreaterThanOrEqual(readableContrast);

    vi.restoreAllMocks();
    const dark = loadedPictureOf(dusk);
    dark.style.setProperty(backdropOpacityProperty, "0.2"); // the picture before it was light
    dimToReadable(dark);
    expect(dark.style.getPropertyValue(backdropOpacityProperty)).toBe("");
  });
});
