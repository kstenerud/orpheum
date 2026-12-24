// SPDX-License-Identifier: MPL-2.0

/**
 * Home's rows of posters, laid out and painted only near the screen (poster-row.css), so Home kept
 * under Play (D637) lays out only the rows that show as it shows again: walked with a remote's keys
 * in a real browser at a Fire TV's page in Silk. A row far below is skipped, an arrow still reaches
 * its cards, and Back finds the page as tall as it left it, the window where it was.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { measuredAtRest } from "./test-at-rest.ts";
import { directDecision } from "./test-fixtures.ts";
import {
  films,
  filmsLibrary,
  isDrawn,
  isFocusIn,
  mountApp,
  pressesUntil,
  viewer,
  walkServices,
  type Walking,
} from "./test-walk.tsx";

/** Home in four rows: film 7 partway, a series' next episode, and six newest films and series. */
const fourRows = {
  continueWatching: [
    { id: 7, name: "Film 7", libraryId: 1, fileId: 70, positionMs: 250, durationMs: 1000 },
  ],
  nextUp: [
    {
      id: 23,
      kind: "episode",
      name: "Pilot",
      fileId: 4,
      positionMs: 0,
      durationMs: 0,
      episode: { seriesId: 9, seriesName: "Test Show", seasonNumber: 1, episodeNumber: 3 },
    },
  ],
  newestFilms: films(6),
  newestSeries: films(6),
};

/**
 * What a walk on Home is answered, the Play page of Next up's episode among it: a person with a
 * library, so Home draws no note of none over its rows (flakes.md F22).
 */
const answers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /libraries": { libraries: [filmsLibrary(1, "Films")] },
  "GET /home": fourRows,
  "POST /playback": directDecision({
    titleName: "Pilot",
    plays: { itemId: 23, kind: "episode", libraryId: 1 },
    url: "/no-such-media",
  }),
};

/** The last row, the newest series, and the first card of Continue watching and of Next up. */
const LAST_ROW = '[aria-labelledby="home-newest-series"]';
/** Its heading, drawn whether its cards are laid out or skipped. */
const LAST_ROW_HEADING = "#home-newest-series";
const FIRST_CARD = 'a[href^="/play/70"]';
const NEXT_UP_CARD = 'a[href^="/play/4"]';

/** Next up's row. */
const NEXT_UP_ROW = '[aria-labelledby="next-up-heading"]';

/** Home's height, the window's place in it and where Next up's card stands in the window. */
function placeOf(card: HTMLElement | null): {
  height: number;
  top: number;
  cardTop: number | undefined;
} {
  return {
    height: document.documentElement.scrollHeight,
    top: window.scrollY,
    cardTop: card?.getBoundingClientRect().top,
  };
}

/** Whether the browser lays out and paints the cards of the row selector names now. */
function isRowLaidOut(selector: string): boolean | undefined {
  const card = document.querySelector(`${selector} .poster-row > li`);
  return card?.checkVisibility({ contentVisibilityAuto: true });
}

describe("Home's rows, laid out only near the screen (D637)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    window.scrollTo({ top: 0, left: 0 });
  });

  it("skips the row far below the screen, and an arrow still reaches its cards", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(answers, "/"));
    await expect.poll(() => isDrawn(LAST_ROW_HEADING)).toBe(true);
    await expect.poll(() => isRowLaidOut(LAST_ROW)).toBe(false);
    document.querySelector<HTMLElement>(FIRST_CARD)?.focus();
    const pressUntil = pressesUntil((keys) => userEvent.keyboard(keys), 6);
    // Until a card, not the row's heading above them: there the cards may still lie a few pixels
    // below the window and stay skipped, as on CI's fonts (2026-12-12), where here 7 px of them
    // showed.
    expect(await pressUntil("{ArrowDown}", () => isFocusIn(`${LAST_ROW} .poster-row`))).toBe(true);
    await expect.poll(() => isRowLaidOut(LAST_ROW)).toBe(true);
  });

  // A skipped row keeps the height it last had while its page is hidden under Play: had it gone
  // back to its guess, the page above the window's place would change its length, and Back would
  // find the cards played from moved.
  it("finds Home as tall as it left it on Back, the window where it was", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(answers, "/"));
    await expect.poll(() => isDrawn(NEXT_UP_CARD)).toBe(true);
    // The bar of what plays, loaded apart from the page, adds its room to the page's foot as it
    // lands: the page is at rest only once it has.
    await expect.poll(() => isDrawn(".now-playing")).toBe(true);
    const card = document.querySelector<HTMLElement>(NEXT_UP_CARD);
    card?.focus();
    // Every row drawn once, then the window with Next up's row in its middle, clear of the banner.
    window.scrollTo({ top: document.documentElement.scrollHeight, left: 0 });
    await expect.poll(() => isRowLaidOut(LAST_ROW)).toBe(true);
    card?.scrollIntoView({ block: "center" });
    await expect.poll(() => isRowLaidOut(NEXT_UP_ROW)).toBe(true);
    // At rest, not after a count of frames: what nears the view in one frame is laid out by a later.
    const left = await measuredAtRest(expect, () => placeOf(card));
    expect(left.top).toBeGreaterThan(0);
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => isDrawn("video")).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.activeElement).toBe(card);
    // To the pixel: the page is measured against itself, on one machine's fonts.
    await expect.poll(() => JSON.stringify(placeOf(card))).toBe(JSON.stringify(left));
    expect({ height: document.documentElement.scrollHeight, top: window.scrollY }).toEqual({
      height: left.height,
      top: left.top,
    });
    expect(card?.getBoundingClientRect().top).toBe(left.cardTop);
  });

  // Firefox takes a skipped scroll container's own padding out of the height it remembers
  // (idiosyncrasies.md): the row's room for the focus ring is its cards' margin, so the row skipped
  // is as tall as the row drawn, and the page above a window's place keeps its length.
  it("keeps a row as tall skipped as it was drawn", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(answers, "/"));
    await expect.poll(() => isDrawn(LAST_ROW_HEADING)).toBe(true);
    const rowHeight = (): number | undefined =>
      document.querySelector(`${LAST_ROW} .poster-row`)?.getBoundingClientRect().height;
    window.scrollTo({ top: document.documentElement.scrollHeight, left: 0 });
    await expect.poll(() => isRowLaidOut(LAST_ROW)).toBe(true);
    const drawn = await measuredAtRest(expect, rowHeight);
    expect(drawn).toBeGreaterThan(0);
    window.scrollTo({ top: 0, left: 0 });
    await expect.poll(() => isRowLaidOut(LAST_ROW)).toBe(false);
    // To the pixel: the row is measured against itself.
    expect(await measuredAtRest(expect, rowHeight)).toBe(drawn);
  });
});
