// SPDX-License-Identifier: MPL-2.0

/**
 * A row's cards far beyond its window, laid out and painted only as they near it (poster-row.tsx's
 * useFarCardsSkipped), so Home kept under Play (D637) lays out only the cards near the screen as it
 * shows again: walked with a remote's keys in a real browser at a Fire TV's page in Silk. A far card
 * is skipped, the row as wide and as tall as with every card laid out, Right reaches the row's last
 * card, and Back finds the row where it was left.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { directDecision } from "./test-fixtures.ts";
import {
  films,
  isDrawn,
  isFocusIn,
  mountApp,
  pressesUntil,
  viewer,
  walkServices,
  type Walking,
} from "./test-walk.tsx";

/** How many cards each long row holds: three windows' worth at the stick's width, and more. */
const cardCount = 20;

/** Films partway through, each played from its own file, 1001 and on. */
function partway(count: number): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `Film ${String(index + 1)}`,
    libraryId: 1,
    fileId: 1001 + index,
    positionMs: 250,
    durationMs: 1000,
  }));
}

/** Newest series: the last with a name of two lines, the row's tallest card, far off its window. */
function newestWithTheTallestLast(count: number): Record<string, unknown>[] {
  const listed = films(count);
  return listed.map((entry, index) =>
    index === listed.length - 1
      ? { ...entry, name: "A name long enough to run on to a second line under the poster" }
      : entry,
  );
}

/** What a walk on Home is answered: two long rows, Continue watching's above Newest series'. */
const answers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /home": {
    continueWatching: partway(cardCount),
    nextUp: [],
    newestFilms: films(6),
    newestSeries: newestWithTheTallestLast(cardCount),
  },
  "POST /playback": directDecision({
    titleName: "Film 20",
    plays: { itemId: 20, kind: "film", libraryId: 1 },
    url: "/no-such-media",
  }),
};

/** Continue watching's row, and Newest series', the last on the page. */
const CONTINUE_ROW = '[aria-labelledby="continue-watching-heading"]';
const LAST_ROW = '[aria-labelledby="home-newest-series"]';

/** Once two frames have been drawn: what nears the view in one is laid out by the next. */
function settled(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });
}

/** The card at index in the row selector names. */
function cardAt(selector: string, index: number): HTMLElement | undefined {
  const cards = document.querySelectorAll<HTMLElement>(`${selector} .poster-row > li`);
  return cards[index < 0 ? cards.length + index : index];
}

/** Whether the browser lays out and paints the card at index in the row selector names now. */
function isCardLaidOut(selector: string, index: number): boolean | undefined {
  return cardAt(selector, index)
    ?.querySelector("a")
    ?.checkVisibility({ contentVisibilityAuto: true });
}

/** How wide the row selector names scrolls, and how tall it stands. */
function rowSize(selector: string): { width: number; height: number } {
  const list = document.querySelector(`${selector} .poster-row`);
  return { width: list?.scrollWidth ?? 0, height: list?.getBoundingClientRect().height ?? 0 };
}

/** The row's size with every card laid out, skipped or not. */
async function sizeWithNoneSkipped(selector: string): Promise<{ width: number; height: number }> {
  const none = document.createElement("style");
  none.textContent = ".poster-row > li { content-visibility: visible !important; }";
  document.head.append(none);
  await settled();
  const size = rowSize(selector);
  none.remove();
  return size;
}

describe("a row's cards far beyond its window, laid out only as they near it (D637)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    window.scrollTo({ top: 0, left: 0 });
  });

  it("skips a far card, keeps the row's width and height, and Right reaches the last", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(answers, "/"));
    await expect.poll(() => isDrawn(`${LAST_ROW} a`)).toBe(true);
    // The row first laid out as it nears the view: its last card, the tallest, then skipped.
    window.scrollTo({ top: document.documentElement.scrollHeight, left: 0 });
    await expect.poll(() => isCardLaidOut(LAST_ROW, 0)).toBe(true);
    await expect.poll(() => isCardLaidOut(LAST_ROW, -1)).toBe(false);
    const skipping = rowSize(LAST_ROW);
    expect(await sizeWithNoneSkipped(LAST_ROW)).toEqual(skipping);
    await expect.poll(() => isCardLaidOut(LAST_ROW, -1)).toBe(false);
    cardAt(LAST_ROW, 0)?.querySelector("a")?.focus();
    const pressUntil = pressesUntil((keys) => userEvent.keyboard(keys), cardCount);
    const last = cardAt(LAST_ROW, -1);
    expect(
      await pressUntil("{ArrowRight}", () => last?.contains(document.activeElement) === true),
    ).toBe(true);
    await expect.poll(() => isCardLaidOut(LAST_ROW, -1)).toBe(true);
    // At the row's end, Right goes nowhere.
    await userEvent.keyboard("{ArrowRight}");
    expect(last?.contains(document.activeElement)).toBe(true);
    expect(rowSize(LAST_ROW)).toEqual(skipping);
  });

  it("finds the row on Back where it was left, the card played focused and drawn", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(answers, "/"));
    await expect.poll(() => isCardLaidOut(CONTINUE_ROW, 0)).toBe(true);
    cardAt(CONTINUE_ROW, 0)?.querySelector("a")?.focus();
    const played = cardAt(CONTINUE_ROW, -1)?.querySelector("a");
    const pressUntil = pressesUntil((keys) => userEvent.keyboard(keys), cardCount);
    expect(await pressUntil("{ArrowRight}", () => document.activeElement === played)).toBe(true);
    // The row's first card now lies far behind its window, past the browser's own margin too: Chromium
    // draws what lies within one and a half windows of the screen, through the row's edge.
    await expect.poll(() => isCardLaidOut(CONTINUE_ROW, 0)).toBe(false);
    await settled();
    const list = document.querySelector(`${CONTINUE_ROW} .poster-row`);
    const left = { scrolled: list?.scrollLeft, at: played?.getBoundingClientRect().left };
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => isDrawn("video")).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.activeElement).toBe(played);
    expect({ scrolled: list?.scrollLeft, at: played?.getBoundingClientRect().left }).toEqual(left);
    expect(isCardLaidOut(CONTINUE_ROW, -1)).toBe(true);
    expect(isFocusIn(CONTINUE_ROW)).toBe(true);
    await expect.poll(() => isCardLaidOut(CONTINUE_ROW, 0)).toBe(false);
  });
});
