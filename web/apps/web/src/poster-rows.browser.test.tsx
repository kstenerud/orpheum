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

import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { measuredAtRest } from "./test-at-rest.ts";
import {
  films,
  filmsLibrary,
  isDrawn,
  isFocusIn,
  mountApp,
  viewer,
  walkServices,
} from "./test-walk.tsx";
import type { Walking, WalkAnswers } from "./test-walk.tsx";

/**
 * How long a focus check made straight after a key press is retried: as long as this tier's polls
 * (vitest.browser.config.ts). A loaded browser had not moved the focus yet when it was read at once
 * (check-pr-time-2026-12-18.md §3, item 2).
 */
const FOCUS_MOVES = { timeout: 10_000 };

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

/**
 * Home's rows as GET /home answers them, Continue Watching, Next up and the newest films, for a person
 * with a library, so Home draws no note of none over its rows (flakes.md F22).
 */
function homeOf(rows: Readonly<Record<string, unknown>>): WalkAnswers {
  return {
    "GET /me": viewer,
    "GET /client-settings": {},
    "GET /libraries": { libraries: [filmsLibrary(1, "Films")] },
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

/** Home with a row of one over two long newest rows. */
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
  // Each Right is pressed once the one before has moved the focus: a press the page took before
  // then, under load, would leave from the poster before.
  for (let press = 1; press <= 6; press += 1) {
    await userEvent.keyboard("{ArrowRight}");
    await expect
      .poll(() => document.activeElement === postersOf(selector)[press], {
        message: `Right ${String(press)} times did not reach poster ${String(press + 1)} of ${selector}`,
      })
      .toBe(true);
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
    await vi.waitFor(() => {
      expect(isFocusIn(NEXT_UP)).toBe(true);
    }, FOCUS_MOVES);
    await userEvent.keyboard("{ArrowDown}");
    await vi.waitFor(() => {
      expect(isFocusIn(NEWEST_FILMS)).toBe(true);
    }, FOCUS_MOVES);
    await userEvent.keyboard("{ArrowUp}");
    await vi.waitFor(() => {
      expect(isFocusIn(NEXT_UP)).toBe(true);
    }, FOCUS_MOVES);
    await userEvent.keyboard("{ArrowUp}");
    await vi.waitFor(() => {
      expect(isFocusIn(CONTINUE_WATCHING)).toBe(true);
    }, FOCUS_MOVES);
  });

  it("goes Up from a long row's 7th poster to the row of one over it, not the longer row past it", async () => {
    await page.viewport(960, 480);
    const rows = { continueWatching: partway(1), nextUp: nextEpisodes(12), newestFilms: films(12) };
    walking = await mountApp(walkServices(homeOf(rows), "/"));
    await expect.poll(() => isDrawn(`${NEXT_UP} .poster-card__link`)).toBe(true);
    await focusSeventhOf(NEXT_UP);
    await firstRowAtTheTop();
    await userEvent.keyboard("{ArrowUp}");
    await vi.waitFor(() => {
      expect(isFocusIn(CONTINUE_WATCHING)).toBe(true);
    }, FOCUS_MOVES);
    // Nothing above it: Home's top line has no gear (the owner, 2026-12-25).
    await userEvent.keyboard("{ArrowUp}");
    expect(isFocusIn(CONTINUE_WATCHING)).toBe(true);
  });
});

describe("Down and Up between Home's rows of posters, on a Fire TV's page in Silk (D720)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("goes Up from a far poster to the row over it, and Down to the nearest poster of the row under", async () => {
    walking = await homeWithNewestRows();
    await inTheWindow(NEWEST_FILMS);
    await focusSeventhOf(NEWEST_FILMS);
    await userEvent.keyboard("{ArrowUp}");
    await vi.waitFor(() => {
      expect(isFocusIn(NEXT_UP)).toBe(true);
    }, FOCUS_MOVES);
    await inTheWindow(NEWEST_FILMS);
    await focusSeventhOf(NEWEST_FILMS);
    await userEvent.keyboard("{ArrowDown}");
    await vi.waitFor(() => {
      expect(isFocusIn(NEWEST_SERIES)).toBe(true);
    }, FOCUS_MOVES);
    expect(document.activeElement).not.toBe(postersOf(NEWEST_SERIES)[0]);
    await userEvent.keyboard("{ArrowUp}");
    await vi.waitFor(() => {
      expect(isFocusIn(NEWEST_FILMS)).toBe(true);
    }, FOCUS_MOVES);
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
    await vi.waitFor(() => {
      expect(isFocusIn(NEWEST_SERIES)).toBe(true);
    }, FOCUS_MOVES);
    const landed = focusedBox();
    expect(landed.left).toBeLessThan(left.right);
    expect(landed.right).toBeGreaterThan(left.left);
    expect(left.left).toBeGreaterThan(landed.width);
  });
});
