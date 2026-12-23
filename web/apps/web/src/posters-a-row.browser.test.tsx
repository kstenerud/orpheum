// SPDX-License-Identifier: MPL-2.0

/**
 * A device's posters a row as a real browser lays them out (magnification.ts, tokens.css; the owner,
 * 2026-12-13): the count of the device's kind across its screen, a poster's width from it, and the
 * text under a poster sized by that width. Its own file: applying the count listens to the window's
 * resizing for the page's life, which would draw another file's posters again by this one's device.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { applyMagnificationHere, chooseMagnification } from "./magnification.ts";
import {
  filmsLibrary,
  isDrawn,
  letteredFilms,
  mountApp,
  viewer,
  walkServices,
  type Walking,
} from "./test-walk.tsx";

/** The browser's own media queries, which a test's pointer stands in front of. */
const realMatchMedia = window.matchMedia.bind(window);

/** A Fire TV's Silk, a television's browser. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36";

/** The films' page: 27 films, each under a letter of its own (D475 §2). */
const filmsOnly = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /libraries": { libraries: [filmsLibrary(1, "Films")] },
  "GET /items": { items: letteredFilms(27) },
};

/** The four properties a television sets for the text under a poster (magnification.ts). */
const televisionCaption = {
  "--poster-caption-least": "0.6875rem",
  "--poster-caption-own": "1.125rem",
  "--poster-caption-most": "1.5rem",
  "--poster-caption-share": "0.1783",
};

/** How many posters the grid's first row has. */
function postersAcross(): number {
  const items = [...document.querySelectorAll<HTMLElement>(".poster-grid > li")];
  const firstRowTop = items[0]?.getBoundingClientRect().top;
  return items.filter((item) => item.getBoundingClientRect().top === firstRowTop).length;
}

/** The font size of the element selector names, in px; 0 where there is none. */
function sizeOf(selector: string): number {
  const element = document.querySelector(selector);
  return element === null ? 0 : Number.parseFloat(getComputedStyle(element).fontSize);
}

/** The text under a poster's size, in px, where a poster is width px wide. */
function captionAt(width: number, probe: HTMLElement): number {
  document.documentElement.style.setProperty("--poster-width", `${String(width)}px`);
  return Number.parseFloat(getComputedStyle(probe).fontSize);
}

describe("the text under a poster (tokens.css; the owner, 2026-12-13)", () => {
  afterEach(() => {
    document.documentElement.removeAttribute("style");
    document.body.replaceChildren();
  });

  it("is a tenth of the poster's width, never under 12 px nor over 18", () => {
    const probe = document.createElement("p");
    probe.style.fontSize = "var(--font-size-poster-caption)";
    document.body.append(probe);
    expect([101, 150, 200].map((width) => captionAt(width, probe))).toEqual([12, 15, 18]);
  });

  it("is a television's 18 px at its seven a row, larger at fewer, and shrinks with the poster from eight a row down to 11", () => {
    for (const [name, value] of Object.entries(televisionCaption)) {
      document.documentElement.style.setProperty(name, value);
    }
    const probe = document.createElement("p");
    probe.style.fontSize = "var(--font-size-poster-caption)";
    document.body.append(probe);
    // A poster's widths at seven, eight, eleven and four a row of a 960-pixel page (magnification.ts).
    expect(captionAt(101, probe)).toBe(18);
    expect(captionAt(87, probe)).toBeCloseTo(15.51, 1);
    expect(captionAt(60, probe)).toBe(11);
    expect(captionAt(187, probe)).toBeCloseTo(18.7, 1);
    expect(captionAt(300, probe)).toBe(24);
  });
});

describe("a device's posters a row, drawn (the owner, 2026-12-13)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    chooseMagnification("automatic");
    document.documentElement.removeAttribute("style");
  });

  it("draws a television's own seven and the count its person chooses, the names under them sized with them, and nothing else of the page", async () => {
    await page.viewport(960, 480);
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    applyMagnificationHere();
    walking = await mountApp(walkServices(filmsOnly));
    await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
    const navigation = (): number =>
      document.querySelector(".navigation__rail")?.getBoundingClientRect().width ?? 0;
    const before = {
      root: sizeOf("html"),
      rail: sizeOf(".alphabet-rail"),
      navigation: navigation(),
    };
    expect(before.navigation).toBeGreaterThan(0);
    expect(postersAcross()).toBe(7);
    expect(sizeOf(".poster-card__name")).toBe(18);
    chooseMagnification(11);
    await expect.poll(postersAcross).toBe(11);
    expect(sizeOf(".poster-card__name")).toBe(11);
    chooseMagnification(4);
    await expect.poll(postersAcross).toBe(4);
    expect(sizeOf(".poster-card__name")).toBeGreaterThan(18);
    expect(sizeOf("html")).toBe(before.root);
    expect(sizeOf(".alphabet-rail")).toBe(before.rail);
    expect(navigation()).toBe(before.navigation);
  });

  it("fits a phone's own three posters a row, down to 360 pixels wide (the owner, 2026-10-27)", async () => {
    for (const [width, height] of [
      [412, 915],
      [393, 852],
      [360, 780],
    ] as const) {
      await page.viewport(width, height);
      // A phone's screen as wide as its page, and a finger's pointer, kept while the page is drawn:
      // the window's resizing draws the posters again by them.
      vi.stubGlobal("screen", { width, height });
      vi.stubGlobal("matchMedia", (query: string) => {
        const asked = realMatchMedia(query);
        return {
          matches: query === "(pointer: coarse)" || asked.matches,
          media: query,
          addEventListener: asked.addEventListener.bind(asked),
          removeEventListener: asked.removeEventListener.bind(asked),
        };
      });
      applyMagnificationHere();
      walking?.unmount();
      walking = await mountApp(walkServices(filmsOnly));
      await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
      expect(postersAcross(), `${String(width)} pixels wide`).toBe(3);
      vi.unstubAllGlobals();
    }
  });
});
