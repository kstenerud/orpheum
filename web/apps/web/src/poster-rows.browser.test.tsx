// SPDX-License-Identifier: MPL-2.0

/**
 * Home's rows of posters walked with a remote's keys in a real browser at a Fire TV's page in Silk
 * (D719): Down from a poster far along a long row lands in the row of one under it, never the longer
 * row past it, and Up does the same the other way.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { measuredAtRest } from "./test-at-rest.ts";
import { films, isDrawn, isFocusIn, mountApp, viewer, walkServices } from "./test-walk.tsx";
import type { Walking, WalkAnswers } from "./test-walk.tsx";

/** Films partway watched, for Continue Watching: films(count), each half seen. */
function partway(count: number): Record<string, unknown>[] {
  return films(count).map((film, index) => ({
    id: 201 + index,
    name: film["name"],
    libraryId: 1,
    fileId: 2010 + index,
    positionMs: 500_000,
    durationMs: 1_000_000,
  }));
}

/** A series' next episodes, for Next up: count of them, each of its own series. */
function nextEpisodes(count: number): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, index) => ({
    id: 301 + index,
    kind: "episode",
    name: "Pilot",
    fileId: 3010 + index,
    positionMs: 0,
    durationMs: 0,
    episode: { seriesId: 31 + index, seriesName: "Test Show", seasonNumber: 1, episodeNumber: 1 },
  }));
}

/** Home's rows as GET /home answers them, Continue Watching, Next up and the newest films. */
function homeOf(rows: Readonly<Record<string, unknown>>): WalkAnswers {
  return {
    "GET /me": viewer,
    "GET /client-settings": {},
    "GET /home": { newestSeries: [], ...rows },
  };
}

const CONTINUE_WATCHING = '[aria-labelledby="continue-watching-heading"]';
const NEXT_UP = '[aria-labelledby="next-up-heading"]';
const NEWEST_FILMS = '[aria-labelledby="home-newest-film"]';
const NEWEST_SERIES = '[aria-labelledby="home-newest-series"]';

/** Series for the newest series' row: count of them, ids clear of films(count)'s. */
function series(count: number): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, index) => ({
    id: 401 + index,
    kind: "series",
    name: "Test Show",
    year: 2000 + index,
  }));
}

/** Home with a row of one over two long newest rows, each with its See all. */
async function homeWithNewestRows(): Promise<Walking> {
  await page.viewport(960, 480);
  const rows = { nextUp: nextEpisodes(1), newestFilms: films(12), newestSeries: series(12) };
  const walking = await mountApp(walkServices(homeOf(rows), "/"));
  await inTheWindow(NEXT_UP);
  return walking;
}

/**
 * The row selector names brought into the window and drawn, as a remote walking down to it finds it.
 * It is brought in at each look: the window may stand where the test before left it (seen in CI,
 * 2026-12-14, the first row never drawn), and a row drawn over it moves the page under the window.
 */
async function inTheWindow(selector: string): Promise<void> {
  await expect
    .poll(() => {
      document.querySelector(selector)?.scrollIntoView({ block: "center" });
      return isDrawn(`${selector} .poster-card__link`);
    })
    .toBe(true);
}

/** The focused element's words where it is a link in no row of posters, as a See all; else "". */
function focusedLinkOutsideRows(): string {
  const focused = document.activeElement;
  return focused?.closest("ul") === null ? focused.textContent : "";
}

/** The focused element's box in the window; a test's failure where nothing has focus. */
function focusedBox(): DOMRect {
  const focused = document.activeElement;
  if (focused === null) {
    throw new Error("nothing has focus");
  }
  return focused.getBoundingClientRect();
}

/** The poster links of the row selector names, in its order. */
function postersOf(selector: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`${selector} .poster-card__link`)];
}

/**
 * The 7th poster of the row selector names, focused as a remote reaches it: its first focused, then
 * Right six times, the row scrolled along as it goes; a test's failure where there is none.
 */
async function focusSeventhOf(selector: string): Promise<void> {
  const [first] = postersOf(selector);
  if (first === undefined) {
    throw new Error(`no poster in ${selector}`);
  }
  first.focus();
  for (let press = 0; press < 6; press += 1) {
    await userEvent.keyboard("{ArrowRight}");
  }
  if (document.activeElement !== postersOf(selector)[6]) {
    throw new Error(`Right six times did not reach the 7th poster of ${selector}`);
  }
}

/**
 * The first row at the window's top, its heading first, as a remote walking down the page leaves it,
 * the rows under it nearer the window; once the window and the focused poster have come to rest.
 */
async function firstRowAtTheTop(): Promise<void> {
  document.querySelector(CONTINUE_WATCHING)?.scrollIntoView({ block: "start" });
  await measuredAtRest(expect, () => ({
    scrolled: window.scrollY,
    focused: document.activeElement?.getBoundingClientRect().toJSON() as unknown,
  }));
}

describe("Down and Up between Home's rows of posters, on a Fire TV's page in Silk (D719)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("goes Down from a long row's 7th poster to the row of one under it, then to the row under that, and Up back the same way", async () => {
    await page.viewport(960, 480);
    const rows = { continueWatching: partway(12), nextUp: nextEpisodes(1), newestFilms: films(12) };
    walking = await mountApp(walkServices(homeOf(rows), "/"));
    await expect.poll(() => isDrawn(`${CONTINUE_WATCHING} .poster-card__link`)).toBe(true);
    await focusSeventhOf(CONTINUE_WATCHING);
    await firstRowAtTheTop();
    await userEvent.keyboard("{ArrowDown}");
    expect(isFocusIn(NEXT_UP)).toBe(true);
    await userEvent.keyboard("{ArrowDown}");
    expect(isFocusIn(NEWEST_FILMS)).toBe(true);
    await userEvent.keyboard("{ArrowUp}");
    expect(isFocusIn(NEXT_UP)).toBe(true);
    await userEvent.keyboard("{ArrowUp}");
    expect(isFocusIn(CONTINUE_WATCHING)).toBe(true);
  });

  it("goes Up from a long row's 7th poster to the row of one over it, not the longer row past it", async () => {
    await page.viewport(960, 480);
    const rows = { continueWatching: partway(1), nextUp: nextEpisodes(12), newestFilms: films(12) };
    walking = await mountApp(walkServices(homeOf(rows), "/"));
    await expect.poll(() => isDrawn(`${NEXT_UP} .poster-card__link`)).toBe(true);
    await focusSeventhOf(NEXT_UP);
    await firstRowAtTheTop();
    await userEvent.keyboard("{ArrowUp}");
    expect(isFocusIn(CONTINUE_WATCHING)).toBe(true);
    await userEvent.keyboard("{ArrowUp}");
    expect(isFocusIn(".home__bar")).toBe(true);
  });
});

describe("Down and Up past a See all between Home's rows of posters, on a Fire TV's page in Silk (D720)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("goes Up from a far poster past the See all between two rows to the row over it, and Down past it to the nearest poster of the row under", async () => {
    walking = await homeWithNewestRows();
    await inTheWindow(NEWEST_FILMS);
    await focusSeventhOf(NEWEST_FILMS);
    await userEvent.keyboard("{ArrowUp}");
    expect(isFocusIn(NEXT_UP)).toBe(true);
    await inTheWindow(NEWEST_FILMS);
    await focusSeventhOf(NEWEST_FILMS);
    await userEvent.keyboard("{ArrowDown}");
    expect(isFocusIn(NEWEST_SERIES)).toBe(true);
    expect(document.activeElement).not.toBe(postersOf(NEWEST_SERIES)[0]);
    await userEvent.keyboard("{ArrowUp}");
    expect(isFocusIn(NEWEST_FILMS)).toBe(true);
  });

  it("goes Down from a row's 7th poster to the poster under it of a row under the window that the browser has not drawn yet", async () => {
    walking = await homeWithNewestRows();
    await inTheWindow(NEWEST_FILMS);
    await focusSeventhOf(NEWEST_FILMS);
    document.querySelector(NEWEST_FILMS)?.scrollIntoView({ block: "end" });
    await measuredAtRest(expect, () => ({ scrolled: window.scrollY }));
    expect(isDrawn(`${NEWEST_SERIES} .poster-card__link`)).toBe(false);
    const left = focusedBox();
    await userEvent.keyboard("{ArrowDown}");
    expect(isFocusIn(NEWEST_SERIES)).toBe(true);
    const landed = focusedBox();
    expect(landed.left).toBeLessThan(left.right);
    expect(landed.right).toBeGreaterThan(left.left);
    expect(left.left).toBeGreaterThan(landed.width);
  });

  it("stops at a See all from the poster under it, Up, and goes on from it to the row over", async () => {
    walking = await homeWithNewestRows();
    await inTheWindow(NEWEST_SERIES);
    const posters = postersOf(NEWEST_SERIES);
    const section = document.querySelector(NEWEST_SERIES)?.closest("section");
    const seeAll = [...(section?.querySelectorAll<HTMLElement>("a") ?? [])].find(
      (link) => link.textContent === "See all",
    );
    expect(seeAll).toBeDefined();
    const under = posters.find((poster) => {
      const box = poster.getBoundingClientRect();
      const over = seeAll?.getBoundingClientRect();
      return over !== undefined && box.left < over.right && over.left < box.right;
    });
    expect(under).toBeDefined();
    under?.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(focusedLinkOutsideRows()).toBe("See all");
    await userEvent.keyboard("{ArrowUp}");
    expect(isFocusIn(NEWEST_FILMS)).toBe(true);
  });
});
