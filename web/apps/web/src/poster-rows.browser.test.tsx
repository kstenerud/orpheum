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
