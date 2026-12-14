// SPDX-License-Identifier: MPL-2.0

/**
 * The rail and its panel laid out by a real browser in a phone's window on its side (D722 §1): the
 * rail shows as many favorites as its height has room for, every item of it whole, and the panel
 * scrolls, its head staying, the place the person is at and what has focus in view.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { AppShell } from "./app-shell.tsx";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

/** A phone on its side, a small one's window. */
const turnedPhone = { width: 760, height: 360 };

/** Six libraries, the first five of them the person's favorites. */
const libraries = [
  { id: 1, name: "Films", kind: "film" },
  { id: 2, name: "Series", kind: "series" },
  { id: 3, name: "Documentaries", kind: "film" },
  { id: 4, name: "Concerts", kind: "film" },
  { id: 5, name: "Animation", kind: "series" },
  { id: 6, name: "Shorts", kind: "film" },
];

/**
 * The server of these tests: it lists the libraries each time the shell asks again, as it does while
 * a test waits, and answers nothing else.
 */
function answersLibraries(request: Request): Promise<Response> {
  return new URL(request.url).pathname.endsWith("/libraries")
    ? Promise.resolve(Response.json({ libraries }))
    : Promise.reject(new TypeError("Failed to fetch: a test has no network"));
}

/** The shell at library's page for an admin or not, its first read answered. */
function shell(library: number, isAdmin: boolean): JSX.Element {
  return withServices(
    <ShellReadContext value={{ state: "read", shell: { libraries } as unknown as ShellBody }}>
      <AppShell
        isAdmin={isAdmin}
        canHostWatchTogether={isAdmin}
        currentScreen="browse"
        onSignOut={() => undefined}
        onSwitchHousehold={() => undefined}
        signedInAs={{ name: "partner", deviceName: undefined }}
        realm="lakehouse"
        libraryOrder={{ libraryIds: [1, 2, 3, 4, 5, 6], favoriteCount: 5 }}
      >
        <p>screen</p>
      </AppShell>
    </ShellReadContext>,
    testServices("token", `/browse?library=${String(library)}`, answersLibraries),
  );
}

/** The favorites the rail draws, by name. */
function favoritesDrawn(): string[] {
  const links = document.querySelectorAll('.navigation__area a[href^="/browse"]');
  return Array.from(links, (link) => link.textContent);
}

/** The names of the rail's items no part of which is cut off: by the window, or by the rail's area. */
function itemsWhole(): string[] {
  const whole: string[] = [];
  for (const item of document.querySelectorAll<HTMLElement>(
    ".navigation__rail .navigation__item",
  )) {
    const box = item.getBoundingClientRect();
    const area = item.closest(".navigation__area")?.getBoundingClientRect();
    const floor = Math.min(window.innerHeight, area?.bottom ?? Number.POSITIVE_INFINITY);
    if (box.height > 0 && box.top >= 0 && box.bottom <= floor + 0.5) {
      whole.push(item.textContent);
    }
  }
  return whole;
}

/**
 * Whether every item of the rail is whole, and they are Menu, Home, the favorites drawn, Libraries
 * and the foot's items, in that order.
 */
function isRailWhole(foot: readonly string[]): boolean {
  const expected = ["Menu", "Home", ...favoritesDrawn(), "Libraries", ...foot];
  return itemsWhole().join(", ") === expected.join(", ");
}

/** The rail's item of that name. */
function railItem(name: string): HTMLElement {
  const items = document.querySelectorAll<HTMLElement>(".navigation__rail .navigation__item");
  const found = Array.from(items).find((item) => item.textContent === name);
  if (found === undefined) {
    throw new Error(`the rail has no ${name}`);
  }
  return found;
}

/** The list a rail's item has open, if one is drawn. */
function listShown(): HTMLElement | undefined {
  const lists = document.querySelectorAll<HTMLElement>(".list-box");
  return Array.from(lists).find((list) => list.getBoundingClientRect().width > 0);
}

/** Whether the point at the middle of list's head is list's own: nothing cuts it off or covers it. */
function isItsOwnAtItsHead(list: HTMLElement | undefined): boolean {
  if (list === undefined) {
    return false;
  }
  const box = list.getBoundingClientRect();
  const hit = document.elementFromPoint(
    box.left + box.width / 2,
    box.top + Math.min(box.height, 40) / 2,
  );
  return list.contains(hit);
}

/** Whether element is whole inside the panel's own box, under its head. */
function isInViewInPanel(element: Element | null): boolean {
  const panel = document.querySelector(".navigation__panel");
  const head = document.querySelector(".navigation__panel-head");
  if (element === null || panel === null || head === null) {
    return false;
  }
  const box = element.getBoundingClientRect();
  const isHead = head.contains(element);
  const ceiling = isHead ? panel.getBoundingClientRect().top : head.getBoundingClientRect().bottom;
  return box.top >= ceiling - 0.5 && box.bottom <= panel.getBoundingClientRect().bottom + 0.5;
}

describe("the rail in a phone's window on its side, laid out by a real browser (D722 §1)", () => {
  let mounted: Mounted | undefined;
  afterEach(async () => {
    mounted?.unmount();
    mounted = undefined;
    await page.viewport(1280, 720);
  });

  it("draws the favorites its height has room for, fewer than a tall window's, every item whole and Libraries leading to the rest", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(shell(1, false));
    await expect
      .poll(favoritesDrawn)
      .toEqual(["Films", "Series", "Documentaries", "Concerts", "Animation"]);
    await page.viewport(turnedPhone.width, turnedPhone.height);
    await expect.poll(() => favoritesDrawn().length).toBeLessThan(5);
    await expect.poll(() => isRailWhole(["Account"])).toBe(true);
    // A window a little taller has room for some of them, each whole, Libraries after them.
    await page.viewport(turnedPhone.width, 480);
    await expect.poll(() => favoritesDrawn().length).toBeGreaterThan(0);
    expect(favoritesDrawn().length).toBeLessThan(5);
    await expect.poll(() => isRailWhole(["Account"])).toBe(true);
    // Turned back, it has its five again.
    await page.viewport(1280, 800);
    await expect.poll(() => favoritesDrawn().length).toBe(5);
  });

  it("keeps Home and Libraries whole for an admin, and scrolls to Manage and Account where the window is too short for them all", async () => {
    await page.viewport(turnedPhone.width, turnedPhone.height);
    mounted = await mount(shell(1, true));
    await expect.poll(() => document.querySelector(".navigation__rail")).not.toBeNull();
    await expect
      .poll(() => [...itemsWhole().slice(0, 3), ...favoritesDrawn()])
      .toEqual(["Menu", "Home", "Libraries"]);
    // Focus on the rail's last item brings the rail's foot into view, no item of it cut off.
    const items = document.querySelectorAll<HTMLElement>(".navigation__rail .navigation__item");
    items[items.length - 1]?.focus();
    await expect.poll(() => itemsWhole().slice(-2)).toEqual(["Manage", "Account"]);
    // A taller window has them all with nothing to scroll.
    await page.viewport(turnedPhone.width, 560);
    await expect.poll(() => isRailWhole(["Manage", "Account"])).toBe(true);
  });

  it("opens its foot's Account menu beside it, none of it cut off by the rail that scrolls", async () => {
    await page.viewport(turnedPhone.width, turnedPhone.height);
    mounted = await mount(shell(1, true));
    await expect.poll(() => document.querySelector(".navigation__rail")).not.toBeNull();
    const rail = document.querySelector(".navigation__rail");
    const railEdge = rail?.getBoundingClientRect().right ?? 0;
    // Manage, the foot's other item, is a link to its page and opens nothing (D722 §9).
    expect(railItem("Manage").getAttribute("href")).toBe("/manage");
    const opener = railItem("Account");
    opener.scrollIntoView({ block: "nearest" });
    await userEvent.click(opener);
    await expect.poll(listShown).toBeDefined();
    expect(listShown()?.getBoundingClientRect().left).toBeGreaterThanOrEqual(railEdge - 1);
    expect(isItsOwnAtItsHead(listShown())).toBe(true);
    await userEvent.keyboard("{Escape}");
  });

  it("scrolls its panel under the panel's head, the place the person is at in view as it opens", async () => {
    await page.viewport(turnedPhone.width, turnedPhone.height);
    mounted = await mount(shell(6, true));
    await expect.poll(() => document.querySelector(".navigation__rail")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    const panel = document.querySelector<HTMLElement>(".navigation__panel");
    expect(panel?.scrollHeight).toBeGreaterThan(panel?.clientHeight ?? 0);
    const current = panel?.querySelector(".navigation__row--current") ?? null;
    expect(current?.textContent).toBe("Shorts");
    await expect.poll(() => isInViewInPanel(current)).toBe(true);
    // Its Menu button, where focus is, has stayed in view with it.
    expect(panel?.contains(document.activeElement)).toBe(true);
    expect(isInViewInPanel(document.activeElement)).toBe(true);
  });

  it("keeps the row an arrow moves to in view, down to the panel's last and back up to its first", async () => {
    await page.viewport(turnedPhone.width, turnedPhone.height);
    mounted = await mount(shell(1, true));
    await expect.poll(() => document.querySelector(".navigation__rail")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    // Every row of the panel a key reaches: its places, Manage's link among them, and the person's own.
    const rows = document.querySelectorAll(
      ".navigation__panel :is(a, [role='button']):not(.navigation__menu-button)",
    );
    expect(rows.length).toBeGreaterThan(8);
    for (const row of rows) {
      await userEvent.keyboard("{ArrowDown}");
      expect(document.activeElement).toBe(row);
      expect(isInViewInPanel(row), row.textContent).toBe(true);
    }
    // Back up, whichever way the rows lead: what has focus after each press is in view.
    for (const press of rows.keys()) {
      await userEvent.keyboard("{ArrowUp}");
      expect(isInViewInPanel(document.activeElement), `Up, press ${String(press)}`).toBe(true);
    }
    expect(document.activeElement).not.toBe(rows[rows.length - 1]);
  });
});
