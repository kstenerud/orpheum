// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyMagnificationHere,
  automaticMagnification,
  chooseMagnification,
  postersKindHere,
  magnificationChoice,
  magnificationInEffect,
  postersARowKey,
  postersARowHere,
  postersARowOf,
  posterWidth,
  televisionPageGap,
} from "./magnification.ts";

/** A Fire TV's Silk, a television's browser. */
const fireTvAgent =
  "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36";

/** The four properties a television sets for the text under a poster (tokens.css). */
const captionProperties = [
  "--poster-caption-least",
  "--poster-caption-own",
  "--poster-caption-most",
  "--poster-caption-share",
];

/**
 * A device: its screen width by height in CSS px, its main pointer a finger's or not, and its page
 * as wide as pageWidth (a television's reference). Undone by the afterEach.
 */
function device(options: {
  readonly screen: readonly [number, number];
  readonly isCoarse?: boolean;
  readonly isTelevision?: boolean;
  readonly pageWidth?: number;
}): void {
  const [width, height] = options.screen;
  vi.stubGlobal("screen", { width, height });
  const isCoarse = options.isCoarse === true;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: isCoarse && query === "(pointer: coarse)",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  if (options.isTelevision === true) {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(fireTvAgent);
  }
  if (options.pageWidth !== undefined) {
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: options.pageWidth,
    });
  }
}

/** The poster width the root is drawn at. */
function rootPosterWidth(): string {
  return document.documentElement.style.getPropertyValue("--poster-width");
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  Reflect.deleteProperty(document.documentElement, "clientWidth");
  document.documentElement.removeAttribute("style");
});

describe("a device's posters a row (the owner, 2026-12-13)", () => {
  it("knows a television by its browser, a computer by its pointer, and a phone from a tablet by its screen's short side", () => {
    device({ screen: [1920, 1080], isTelevision: true });
    expect(postersKindHere()).toBe("television");
    vi.restoreAllMocks();
    device({ screen: [390, 844] });
    expect(postersKindHere()).toBe("desktop");
    device({ screen: [390, 844], isCoarse: true });
    expect(postersKindHere()).toBe("phone");
    device({ screen: [844, 390], isCoarse: true });
    expect(postersKindHere()).toBe("phone");
    device({ screen: [599, 900], isCoarse: true });
    expect(postersKindHere()).toBe("phone");
    device({ screen: [600, 900], isCoarse: true });
    expect(postersKindHere()).toBe("tablet");
    device({ screen: [1280, 800], isCoarse: true });
    expect(postersKindHere()).toBe("tablet");
  });

  it("offers each kind of device its own range, and its own count until its person chooses", () => {
    expect(postersARowOf).toEqual({
      phone: { fewest: 2, own: 3, most: 5 },
      tablet: { fewest: 3, own: 5, most: 8 },
      television: { fewest: 4, own: 7, most: 11 },
      desktop: { fewest: 5, own: 9, most: 14 },
    });
    device({ screen: [390, 844], isCoarse: true });
    expect(postersARowHere()).toBe(postersARowOf.phone);
    expect(magnificationChoice()).toBe("automatic");
    expect([automaticMagnification(), magnificationInEffect()]).toEqual([3, 3]);
    device({ screen: [1920, 1080] });
    expect([automaticMagnification(), magnificationInEffect()]).toEqual([9, 9]);
    device({ screen: [1920, 1080], isTelevision: true });
    expect([automaticMagnification(), magnificationInEffect()]).toEqual([7, 7]);
  });

  it("takes a kept count outside this device's range, or no whole number, as automatic", () => {
    device({ screen: [390, 844], isCoarse: true });
    for (const kept of ["1", "6", "14", "2.5", "small", ""]) {
      localStorage.setItem(postersARowKey, kept);
      expect(magnificationChoice()).toBe("automatic");
    }
    for (const count of [2, 5]) {
      localStorage.setItem(postersARowKey, String(count));
      expect(magnificationChoice()).toBe(count);
    }
    device({ screen: [1920, 1080] });
    for (const [kept, choice] of [
      ["4", "automatic"],
      ["5", 5],
      ["14", 14],
      ["15", "automatic"],
    ] as const) {
      localStorage.setItem(postersARowKey, kept);
      expect(magnificationChoice()).toBe(choice);
    }
  });

  it("draws a poster as wide as the count across the desktop's screen gives, whatever its window's width", () => {
    device({ screen: [1920, 1080] });
    vi.stubGlobal("innerWidth", 700);
    applyMagnificationHere();
    // 1920 less a 2rem margin, the navigation's 4.75rem rail, a 4rem gutter and eight 0.75rem
    // gaps, over nine.
    expect(rootPosterWidth()).toBe("183px");
    expect(posterWidth(9, "desktop", 16)).toBe(183);
    expect(posterWidth(14, "desktop", 16)).toBe(113);
  });

  it("draws a phone's posters by its short side, so a phone turned keeps their size", () => {
    device({ screen: [390, 844], isCoarse: true });
    applyMagnificationHere();
    expect(rootPosterWidth()).toBe("100px");
    device({ screen: [844, 390], isCoarse: true });
    applyMagnificationHere();
    expect(rootPosterWidth()).toBe("100px");
    device({ screen: [800, 1280], isCoarse: true });
    applyMagnificationHere();
    expect(rootPosterWidth()).toBe("117px");
  });

  it("draws a television's posters by its page's width, less a margin and the navigation's rail, each a share of it", () => {
    device({ screen: [1920, 1080], isTelevision: true, pageWidth: 960 });
    applyMagnificationHere();
    expect(rootPosterWidth()).toBe("101px");
    expect([posterWidth(8, "television", 16), posterWidth(11, "television", 16)]).toEqual([87, 60]);
    expect(posterWidth(4, "television", 16)).toBe(187);
  });

  it("draws the posters again as the window is resized", () => {
    device({ screen: [1920, 1080] });
    applyMagnificationHere();
    expect(rootPosterWidth()).toBe("183px");
    device({ screen: [1280, 1024] });
    globalThis.dispatchEvent(new Event("resize"));
    expect(rootPosterWidth()).toBe("112px");
  });

  it("gives a television's page a side margin of a share of its width and its caption's sizes, and takes them back elsewhere (D692)", () => {
    const root = document.createElement("div");
    device({ screen: [1920, 1080], isTelevision: true, pageWidth: 960 });
    applyMagnificationHere(root);
    expect(root.style.getPropertyValue("--space-page")).toBe("2.5vw");
    expect(televisionPageGap).toBe("2.5vw");
    expect(captionProperties.map((name) => root.style.getPropertyValue(name))).toEqual([
      "0.6875rem",
      "1.125rem",
      "1.5rem",
      "0.1783",
    ]);
    vi.restoreAllMocks();
    device({ screen: [1920, 1080] });
    applyMagnificationHere(root);
    expect(root.style.getPropertyValue("--space-page")).toBe("");
    expect(captionProperties.map((name) => root.style.getPropertyValue(name))).toEqual([
      "",
      "",
      "",
      "",
    ]);
  });

  it("keeps a choice in the browser, which the page's start draws at", () => {
    device({ screen: [1920, 1080] });
    chooseMagnification(14);
    expect(localStorage.getItem(postersARowKey)).toBe("14");
    expect(localStorage.getItem("orpheum.magnification.postersARow")).toBe("14");
    // A new page, its root as yet undrawn, reads the choice at its start.
    document.documentElement.style.removeProperty("--poster-width");
    applyMagnificationHere();
    expect(rootPosterWidth()).toBe("113px");
  });

  it("draws the page at a choice at once, and goes back to the device's own as automatic is chosen", () => {
    device({ screen: [1920, 1080] });
    chooseMagnification(5);
    expect(rootPosterWidth()).toBe("340px");
    chooseMagnification("automatic");
    expect(localStorage.getItem(postersARowKey)).toBeNull();
    expect(magnificationChoice()).toBe("automatic");
    expect(rootPosterWidth()).toBe("183px");
  });
});
