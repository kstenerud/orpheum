// SPDX-License-Identifier: MPL-2.0

/**
 * Where focus stands in Manage's frame, Server's alike (listed-pages-focus.ts; the owner,
 * 2026-12-16): on the menu as the frame is entered from the navigation, and on the page as a row of
 * the menu is chosen, the one already shown too, or Right is pressed from it; in a real browser, as
 * the app draws it.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import {
  films,
  filmsLibrary,
  isDrawn,
  isFocusIn,
  mountAfterTheOpening,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
} from "./test-walk.tsx";

const signedIn: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /home": { continueWatching: [], newestFilms: films(6), newestSeries: [] },
  "GET /libraries": { libraries: [filmsLibrary(1, "Films")] },
  "GET /items": { items: films(6) },
  "GET /me/devices": { devices: [] },
};

const menu = ".listed-pages__list";
const beside = ".listed-pages__page";

/** What has focus, as a failure shows it. */
function focused(): string {
  return document.activeElement?.outerHTML.slice(0, 120) ?? "nothing";
}

/** Waits until what has focus is inside what selector names. */
async function arrivesIn(selector: string): Promise<void> {
  await expect.poll(() => isFocusIn(selector), { message: focused() }).toBe(true);
}

/** Enters Manage from the rail's place by a key, focus then on the menu's row of the page shown. */
async function enterManage(): Promise<Walking> {
  await page.viewport(1280, 800);
  const walking = await mountAfterTheOpening(walkServices(signedIn, "/"));
  const railsManage = '.navigation__rail a[href="/manage"]';
  await expect.poll(() => document.querySelector(railsManage)).not.toBeNull();
  document.querySelector<HTMLElement>(railsManage)?.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => document.querySelector(beside) !== null).toBe(true);
  return walking;
}

describe("focus in Manage's frame", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("lands on the menu's first row as Manage is entered, not on the page it shows", async () => {
    walking = await enterManage();
    await arrivesIn(menu);
    const rows = document.querySelectorAll(`${menu} .listed-pages__row`);
    expect(document.activeElement, focused()).toBe(rows[0]);
    expect(document.activeElement?.getAttribute("aria-current")).toBe("page");
  });

  it("moves to the page at Enter on the row already shown, and at Enter on another row", async () => {
    walking = await enterManage();
    await arrivesIn(menu);
    await userEvent.keyboard("{Enter}");
    await arrivesIn(beside);
    const rows = document.querySelectorAll<HTMLElement>(`${menu} a.listed-pages__row`);
    const other = [...rows].find((row) => row.getAttribute("aria-current") !== "page");
    other?.focus();
    const shown = walking.services.navigation.route().screen;
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => walking?.services.navigation.route().screen).not.toBe(shown);
    await arrivesIn(beside);
  });

  it("moves to the page at Right from a row of the menu, and back to it at Right again", async () => {
    walking = await enterManage();
    await arrivesIn(menu);
    const rows = document.querySelectorAll<HTMLElement>(`${menu} .listed-pages__row`);
    // The last row, with nothing of the page level with it.
    rows[rows.length - 1]?.focus();
    // The page drawn: one still read has no arrival yet.
    await expect.poll(() => isDrawn(`${beside} :is(input, button, a)`)).toBe(true);
    await expect.poll(() => document.querySelector(`${beside} [data-still-loading]`)).toBeNull();
    await userEvent.keyboard("{ArrowRight}");
    await arrivesIn(beside);
    const onThePage = document.activeElement;
    await userEvent.keyboard("{ArrowLeft}");
    await arrivesIn(menu);
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => document.activeElement, { message: focused() }).toBe(onThePage);
  });
});
