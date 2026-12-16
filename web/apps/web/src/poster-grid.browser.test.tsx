// SPDX-License-Identifier: MPL-2.0

/**
 * The films' grid as a real browser lays it out in a window the size of a Fire TV's page in Silk
 * (960 × 480), the navigation's rail at its left (D722 §1): five posters across beside it, and room
 * around each card for the focus ring, which the grid's off-screen skipping (content-visibility)
 * would otherwise clip (the owner, Silk, 2026-10-25).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { railLetters } from "./rail-letters.ts";
import { rovingAttribute } from "./focus-engine.ts";

import {
  films,
  filmsLibrary,
  focusedTile,
  isDrawn,
  letteredFilms,
  mountApp,
  viewer,
  walkServices,
  type Walking,
} from "./test-walk.tsx";

/** Where the navigation's rail ends, the page's left edge where there is none. */
function navigationRight(): number {
  return document.querySelector(".navigation__rail")?.getBoundingClientRect().right ?? 0;
}

/** The rail's letter whose middle is nearest poster's in height. */
function nearestLetterTo(poster: HTMLElement | undefined): string | undefined {
  const middleOf = (element: Element): number => {
    const box = element.getBoundingClientRect();
    return (box.top + box.bottom) / 2;
  };
  if (poster === undefined) {
    return undefined;
  }
  const middle = middleOf(poster);
  const byNearness = [...document.querySelectorAll(".alphabet-rail__letter")].sort(
    (a, b) => Math.abs(middleOf(a) - middle) - Math.abs(middleOf(b) - middle),
  );
  return byNearness[0]?.textContent;
}

describe("the films' grid in a window the size of a Fire TV's page", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("shows five posters across between the navigation's rail and the alphabet rail, each with room for its focus ring", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(filmsOnly));
    await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
    const items = [...document.querySelectorAll<HTMLElement>(".poster-grid > li")];
    const firstRowTop = items[0]?.getBoundingClientRect().top;
    const across = items.filter((item) => item.getBoundingClientRect().top === firstRowTop).length;
    // Six stood here under the banner; the navigation's rail takes a poster's room (D722 §13).
    expect(across).toBe(5);
    expect(document.querySelector(".alphabet-rail")?.children).toHaveLength(27);
    const card = items[0]?.querySelector(".poster-grid .poster-card__link");
    const item = items[0];
    if (card === null || card === undefined || item === undefined) {
      throw new Error("the grid has no card");
    }
    // The ring reaches twice its width outside the card; the item's box must hold it.
    const ringRoom = 6;
    expect(
      card.getBoundingClientRect().left - item.getBoundingClientRect().left,
    ).toBeGreaterThanOrEqual(ringRoom);
  });

  it("draws each poster at the device's width whatever the grid's, the room to spare between them", async () => {
    document.documentElement.style.setProperty("--poster-width", "100px");
    try {
      // The Fire TV's page last, as the tests after this one lay it.
      for (const [width, height] of [
        [1100, 480],
        [960, 480],
      ] as const) {
        await page.viewport(width, height);
        walking?.unmount();
        walking = await mountApp(walkServices(filmsOnly));
        await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
        const tracks = gridTracks();
        expect(new Set(tracks), `${String(width)} pixels wide`).toEqual(new Set(["100px"]));
        // The first at the grid's start and the last at its end, the spare room shared between.
        const grid = boxOf(".poster-grid");
        const [first, second, last] = firstRowEnds();
        expect(Math.abs(first.left - grid.left - (grid.right - last.right))).toBeLessThanOrEqual(1);
        const step = second.left - first.left;
        expect(Math.abs(step - (grid.width - 100) / (tracks.length - 1))).toBeLessThanOrEqual(1);
      }
    } finally {
      document.documentElement.style.removeProperty("--poster-width");
    }
  });

  it("walks into the alphabet rail from the grid's right edge and back to the tile it left", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(filmsOnly));
    await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
    const rowsLast = document.querySelectorAll<HTMLElement>(".poster-grid .poster-card__link")[4];
    rowsLast?.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement?.classList.contains("alphabet-rail__letter")).toBe(true);
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.classList.contains("alphabet-rail__letter")).toBe(true);
    await userEvent.keyboard("{ArrowLeft}");
    expect(focusedTile()).toBe("Film 5");
  });

  it("is one Tab stop: Tab enters at the card last focused, and the next leaves (the owner, 2026-11-11)", async () => {
    await page.viewport(1440, 900);
    walking = await mountApp(walkServices(filmsOnly));
    await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
    const grid = document.querySelector(".poster-grid");
    document.querySelector<HTMLElement>(".poster-grid .poster-card__link")?.focus();
    // The arrows still move from card to card, all but one out of Tab's order.
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(focusedTile()).toBe("Film 3");
    await userEvent.keyboard("{Tab}");
    expect(grid?.contains(document.activeElement)).toBe(false);
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    expect(focusedTile()).toBe("Film 3");
    const inTabsOrder = [...(grid?.querySelectorAll<HTMLElement>("a, button") ?? [])].filter(
      (control) => control.tabIndex >= 0,
    );
    expect(inTabsOrder).toHaveLength(1);
  });

  it("enters the alphabet rail by an arrow at the letter nearest the poster just left, and by Tab at that poster's letter (the owner, 2026-12-16, 2026-11-11)", async () => {
    await page.viewport(960, 480);
    // Each film under a letter of its own, as a list by name says it: Film 1 under B, Film 2 under C.
    const lettered = films(12).map((film, index) => ({ ...film, letter: railLetters[index + 2] }));
    walking = await mountApp(
      walkServices({ ...filmsOnly, "GET /items": { items: lettered, nextCursor: "" } }),
    );
    await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
    // The rail's letters come with the list's entries, and are taken into its one Tab stop after
    // they are drawn: a letter not yet taken in cannot be stood at, and a loaded run met it so.
    const takenIn = (): string[] =>
      [...document.querySelectorAll(`.alphabet-rail__letter[${rovingAttribute}]`)].map(
        (letter) => letter.textContent,
      );
    await expect.poll(takenIn).toEqual(expect.arrayContaining(["C", "F"]));
    const links = document.querySelectorAll<HTMLElement>(".poster-grid .poster-card__link");
    // The first row's last poster, the fifth.
    links[4]?.focus();
    await userEvent.keyboard("{ArrowRight}");
    const nearest = nearestLetterTo(links[4]);
    expect(document.activeElement?.textContent).toBe(nearest);
    expect(nearest).not.toBe("F");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focusedTile()).toBe("Film 5");
    links[1]?.focus();
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement?.textContent).toBe("C");
  });

  it("fills in the posters a hundred below the view ahead, and none past them (the owner, 2026-11-11)", async () => {
    await page.viewport(960, 480);
    const withPosters = films(300).map((film, index) => ({
      ...film,
      posterSha256: index.toString(16).padStart(64, "0"),
    }));
    // Each image asked for, by its address: the page's own timing list is full of the test's modules.
    const asked = new Set<string>();
    const watcher = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        asked.add(entry.name);
      }
    });
    watcher.observe({ type: "resource" });
    walking = await mountApp(
      walkServices({ ...filmsOnly, "GET /items": { items: withPosters, nextCursor: "" } }),
    );
    await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
    window.scrollTo(0, 0);
    const askedFor = (place: number): boolean =>
      [...asked].some((name) =>
        name.includes(`/bytes/art/${place.toString(16).padStart(64, "0")}/`),
      );
    // Fifteen rows down, far past what the browser's own lazy loading reaches.
    await expect.poll(() => askedFor(95), { timeout: 10_000 }).toBe(true);
    expect(askedFor(150)).toBe(false);
    // Scrolled to the middle of the list, the window moves with it.
    document.querySelectorAll(".poster-grid > li")[150]?.scrollIntoView({ block: "center" });
    await expect.poll(() => askedFor(240), { timeout: 10_000 }).toBe(true);
    watcher.disconnect();
  });

  it("keeps the page's own margin between the navigation and the posters, the rail centred and whole in its gutter right of them", async () => {
    for (const [width, height] of [
      [960, 480],
      [1440, 1000],
    ] as const) {
      await page.viewport(width, height);
      walking?.unmount();
      walking = await mountApp(walkServices(filmsOnly));
      await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
      // The cards laid out: a row off screen is not (browse.css, content-visibility), and its cards
      // have no box to measure, their left read as 0.
      const cards = [...document.querySelectorAll(".poster-grid .poster-card__link")]
        .map((each) => each.getBoundingClientRect())
        .filter((card) => card.width > 0);
      // The page's margin alone on the left: the gutter that mirrored the rail's is gone (the owner,
      // 2026-10-27: with the rail there it is not missed, and a phone fitted two posters a row).
      const left = Math.min(...cards.map((card) => card.left));
      const pageMargin =
        Number.parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue("--space-page"),
        ) * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      expect(Math.abs(left - navigationRight() - pageMargin)).toBeLessThanOrEqual(8);
      // The rail centred in the gutter right of the posters, and whole on the page, Z included.
      const rail = boxOf(".alphabet-rail");
      const postersRight = Math.max(...cards.map((card) => card.right));
      expect(
        Math.abs(rail.left - postersRight - (window.innerWidth - rail.right)),
      ).toBeLessThanOrEqual(2);
      expect(boxOf(".alphabet-rail > li:last-child").bottom).toBeLessThanOrEqual(
        window.innerHeight,
      );
    }
  });

  it("runs the rail from the window's top, or from under a banner there, to the window's bottom, its letters on it, unmoved as the list scrolls", async () => {
    for (const [width, height] of [
      [960, 480],
      [1440, 1000],
    ] as const) {
      await page.viewport(width, height);
      walking?.unmount();
      walking = await mountApp(walkServices(filmsOnly));
      await expect.poll(() => isDrawn(".alphabet-rail__letter")).toBe(true);
      window.scrollTo(0, 0);
      const rail = boxOf(".alphabet-rail");
      expect(rail.top).toBeGreaterThanOrEqual(0);
      expect(rail.bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(boxOf(".alphabet-rail > li:first-child").top).toBeGreaterThanOrEqual(rail.top);
      expect(boxOf(".alphabet-rail > li:last-child").bottom).toBeLessThanOrEqual(rail.bottom);
      // Where it sticks once the list scrolls, so it does not move then (the owner's Fire TV).
      expect(Math.abs(rail.top - stickingTop())).toBeLessThanOrEqual(1);
    }
  });

  it("keeps the rail where it sticks with the list scrolled to its very end (the owner, 2026-11-02)", async () => {
    await page.viewport(960, 480);
    walking?.unmount();
    walking = await mountApp(
      walkServices({ ...filmsOnly, "GET /items": { items: letteredFilms(60) } }),
    );
    await expect.poll(() => document.querySelectorAll(".poster-grid > li").length).toBe(60);
    window.scrollTo(0, document.documentElement.scrollHeight);
    expect(window.scrollY).toBeGreaterThan(0);
    expect(Math.abs(boxOf(".alphabet-rail").top - stickingTop())).toBeLessThanOrEqual(1);
  });

  it("keeps a note of the shell's over the list clear of the rail, fixed beside it from the top", async () => {
    await page.viewport(960, 480);
    walking?.unmount();
    walking = await mountApp(walkServices(filmsOnly));
    await expect.poll(() => isDrawn(".alphabet-rail__letter")).toBe(true);
    // A note as the shell draws one before the page, as the plain-http note is.
    const note = document.createElement("div");
    note.className = "banners";
    note.textContent = "A note of the shell's";
    document.querySelector(".app-shell__main")?.prepend(note);
    expect(boxOf(".banners").right).toBeLessThanOrEqual(boxOf(".alphabet-rail").left);
    note.remove();
  });

  it("sizes the rail's letters by the window's height, larger on a desktop's than a Fire TV's", async () => {
    const letterSize = async (width: number, height: number): Promise<number> => {
      await page.viewport(width, height);
      walking?.unmount();
      walking = await mountApp(walkServices(filmsOnly));
      await expect.poll(() => isDrawn(".alphabet-rail__letter")).toBe(true);
      const letter = document.querySelector(".alphabet-rail__letter");
      return letter === null ? 0 : Number.parseFloat(getComputedStyle(letter).fontSize);
    };
    const onTheStick = await letterSize(960, 480);
    const onADesktop = await letterSize(1440, 1000);
    // With no banner over it the short page's rail is 60 px taller than it was, its letters 14 px;
    // the desktop's are at their most, 20 px.
    expect(onADesktop).toBeGreaterThan(onTheStick * 1.4);
  });
});

/** The grid's tracks as the browser lays them, each one's width. */
function gridTracks(): string[] {
  const grid = document.querySelector(".poster-grid");
  if (grid === null) {
    throw new Error("the page has no .poster-grid");
  }
  return getComputedStyle(grid).gridTemplateColumns.split(" ");
}

/** Where the first, second and last posters of the grid's first row stand. */
function firstRowEnds(): [DOMRect, DOMRect, DOMRect] {
  const row = [...document.querySelectorAll<HTMLElement>(".poster-grid > li")]
    .map((item) => item.getBoundingClientRect())
    .filter((item, _index, all) => item.top === all[0]?.top);
  const [first, second] = row;
  const last = row.at(-1);
  if (first === undefined || second === undefined || last === undefined) {
    throw new Error("the grid's first row has fewer than two posters");
  }
  return [first, second, last];
}

/** Where the alphabet rail sticks under the banner as the page scrolls, in pixels from the top. */
function stickingTop(): number {
  const rail = document.querySelector(".alphabet-rail");
  return rail === null ? Number.NaN : Number.parseFloat(getComputedStyle(rail).top);
}

/** Where the element selector names stands on the page; the test fails where there is none. */
function boxOf(selector: string): DOMRect {
  const element = document.querySelector(selector);
  if (element === null) {
    throw new Error(`the page has no ${selector}`);
  }
  return element.getBoundingClientRect();
}

/**
 * The films' page: 27 films, the list whole in one answer and each film under a
 * letter of its own, so the rail beside it has every letter (D475 §2).
 */
const filmsOnly = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /libraries": { libraries: [filmsLibrary(1, "Films")] },
  "GET /items": { items: letteredFilms(27) },
};
