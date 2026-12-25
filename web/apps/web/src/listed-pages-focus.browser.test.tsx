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

/** The clip Sound timing plays, made. */
const soundTiming = {
  codec: "h264-aac",
  fileId: 7,
  fileName: "sound-timing.mp4",
  isReady: true,
  purpose: "soundTiming",
};

const signedIn: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /home": { continueWatching: [], newestFilms: films(6), newestSeries: [] },
  "GET /libraries": { libraries: [filmsLibrary(1, "Films")] },
  "GET /items": { items: films(6) },
  "GET /me/devices": { devices: [] },
  "GET /system-videos/soundTiming/h264-aac": soundTiming,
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

/**
 * Opens Devices from its row of the menu, focus then on the page: the page of the menu's whose
 * controls all lie below its rows, the code field to Sign out everywhere (D838 K72).
 */
async function openDevices(): Promise<void> {
  document.querySelector<HTMLElement>(`${menu} a.listed-pages__row[href="/devices"]`)?.focus();
  await userEvent.keyboard("{Enter}");
  await arrivesIn(beside);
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

  it("moves at Right from the menu's top row to the page's control nearest its level, not the lowest that had focus there (D775 §4)", async () => {
    walking = await enterManage();
    await arrivesIn(menu);
    await openDevices();
    await expect.poll(() => document.querySelector(`${beside} [data-still-loading]`)).toBeNull();
    const controls = [...document.querySelectorAll<HTMLElement>(`${beside} :is(input, button, a)`)];
    const lowest = controls[controls.length - 1];
    lowest?.focus();
    const topOf = (element: Element | null | undefined): number =>
      element?.getBoundingClientRect().top ?? Number.NaN;
    // Nothing of the page lies level with the menu's rows, all of them above its first control:
    // Right goes to the nearest off the line, the highest of them.
    const highest = Math.min(...controls.map(topOf));
    const rows = document.querySelectorAll<HTMLElement>(`${menu} .listed-pages__row`);
    expect(topOf(rows[rows.length - 1])).toBeLessThan(highest);
    rows[0]?.focus();
    await userEvent.keyboard("{ArrowRight}");
    await arrivesIn(beside);
    expect(document.activeElement, focused()).not.toBe(lowest);
    expect(topOf(document.activeElement), focused()).toBeLessThan(topOf(lowest));
  });

  it("lands on the menu's row of the page shown at Left from the page's lowest control (D751 §1)", async () => {
    walking = await enterManage();
    await arrivesIn(menu);
    await openDevices();
    await expect.poll(() => document.querySelector(`${beside} [data-still-loading]`)).toBeNull();
    const rows = [...document.querySelectorAll<HTMLElement>(`${menu} .listed-pages__row`)];
    const shown = rows.find((row) => row.getAttribute("aria-current") === "page");
    const lastRow = rows[rows.length - 1];
    const controls = [...document.querySelectorAll<HTMLElement>(`${beside} :is(input, button, a)`)];
    const lowest = controls[controls.length - 1];
    // Level with the menu's last row or below it, where the nearest row to the left is not the shown one.
    expect(shown).not.toBe(lastRow);
    expect(lowest?.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      (lastRow?.getBoundingClientRect().top ?? 0) - 1,
    );
    lowest?.focus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect.poll(() => document.activeElement, { message: focused() }).toBe(shown);
  });

  it("goes nowhere at Up from the page's top control, the menu beside it (D751 §2)", async () => {
    walking = await enterManage();
    await arrivesIn(menu);
    await userEvent.keyboard("{Enter}");
    await arrivesIn(beside);
    await expect.poll(() => document.querySelector(`${beside} [data-still-loading]`)).toBeNull();
    const top = document.querySelector<HTMLElement>(`${beside} :is(input, button, a)`);
    top?.focus();
    await userEvent.keyboard("{ArrowUp}");
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement, focused()).toBe(top);
  });

  it("lands in the page opened from a link in the page shown, not on nothing (D732 §2)", async () => {
    walking = await enterManage();
    await arrivesIn(menu);
    document.querySelector<HTMLElement>(`${menu} a[href="/this-device"]`)?.focus();
    await userEvent.keyboard("{Enter}");
    await arrivesIn(beside);
    const link = `${beside} a[href="/this-device/sound-timing"]`;
    await expect.poll(() => isDrawn(link)).toBe(true);
    document.querySelector<HTMLElement>(link)?.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => walking?.services.navigation.route().screen).toBe("sound-timing");
    // Sound timing marks no arrival: its first control after the way up, its Play.
    await expect
      .poll(() => document.activeElement?.matches(`${beside} a[href^="/play"]`), {
        message: focused(),
      })
      .toBe(true);
  });

  it("draws the focus ring's white edge on the row of the page shown, over its lighter ground, as on any other row", async () => {
    walking = await enterManage();
    await arrivesIn(menu);
    const ringsEdge = "rgb(255, 255, 255) 0px 0px 0px 6px";
    // Down to another row and Up back, the ring a key's in either browser.
    await userEvent.keyboard("{ArrowDown}");
    const other = document.activeElement as HTMLElement;
    expect(other.getAttribute("aria-current"), focused()).toBeNull();
    expect(getComputedStyle(other).boxShadow).toContain(ringsEdge);
    await userEvent.keyboard("{ArrowUp}");
    const shown = document.activeElement as HTMLElement;
    expect(shown.getAttribute("aria-current"), focused()).toBe("page");
    expect(shown.matches(":focus-visible"), focused()).toBe(true);
    expect(getComputedStyle(shown).boxShadow).toContain(ringsEdge);
  });
});
