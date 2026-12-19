// SPDX-License-Identifier: MPL-2.0

/**
 * A phone's bar of tabs laid out by a real browser (D722 §1): the bar at the window's bottom, More
 * its last tab at the right edge, the page ending clear of it, the panel against the right edge and
 * its backdrop stopping at it, the panel scrolling under its head where the window is short, the alphabet rail's room
 * ending at it, and a control an arrow moves to shown whole above it.
 */

import "./tokens.css";
import "./base.css";
import "./browse.css";
import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { AppShell } from "./app-shell.tsx";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

/** A phone held upright, a Pixel 3a's window. */
const phone = { width: 393, height: 760 };

/** A column of two posters, the second running under the bar, and a probe of the rail's height. */
const tallColumn = (
  <>
    <ul data-focus-container="" style={{ margin: 0, padding: 0, listStyle: "none" }}>
      <li>
        <a href="#upper" style={{ display: "block", height: "300px" }}>
          upper
        </a>
      </li>
      <li style={{ marginBlockStart: "200px" }}>
        <a href="#lower" style={{ display: "block", height: "300px" }}>
          lower
        </a>
      </li>
    </ul>
    <p style={{ height: "600px" }}>The page's end.</p>
    <div data-probe="rail" style={{ height: "var(--rail-height)" }} />
  </>
);

/** A small phone held upright, too short for the whole of an admin's open panel. */
const shortPhone = { width: 320, height: 280 };

/** The shell at a library's page, its first read answered, the tall column its screen. */
function shell(isAdmin = false, favoriteCount = 2): JSX.Element {
  const libraries = Array.from({ length: favoriteCount }, (_, index) => ({
    id: index + 1,
    name: index === 0 ? "Films" : `Library ${String(index + 1)}`,
    kind: "film",
  }));
  return withServices(
    <ShellReadContext value={{ state: "read", shell: { libraries } as unknown as ShellBody }}>
      <AppShell
        isAdmin={isAdmin}
        canHostWatchTogether={false}
        currentScreen="browse"
        onSignOut={() => undefined}
        signedInAs={{ name: "partner", deviceName: undefined }}
        realm="lakehouse"
        libraryOrder={{ libraryIds: libraries.map((library) => library.id), favoriteCount }}
      >
        {tallColumn}
      </AppShell>
    </ShellReadContext>,
    testServices("token", "/browse?library=1"),
  );
}

/** Where what selector finds is drawn; it fails the test when there is none. */
function boxOf(selector: string): DOMRect {
  const element = document.querySelector(selector);
  if (element === null) {
    throw new Error(`${selector} is not drawn`);
  }
  return element.getBoundingClientRect();
}

describe("a phone's bar of tabs, laid out by a real browser (D722 §1)", () => {
  let mounted: Mounted | undefined;
  afterEach(async () => {
    mounted?.unmount();
    mounted = undefined;
    window.scrollTo(0, 0);
    await page.viewport(1280, 720);
  });

  it("stands across the window's bottom, its tabs as wide as each other, the page and the alphabet rail's room ending clear of it", async () => {
    await page.viewport(phone.width, phone.height);
    mounted = await mount(shell());
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    const bar = boxOf(".navigation__tabs");
    expect([bar.left, bar.right, bar.bottom]).toEqual([0, phone.width, phone.height]);
    expect(bar.height).toBe(72);
    const widths = Array.from(document.querySelectorAll(".navigation__tab"), (tab) =>
      Math.round(tab.getBoundingClientRect().width),
    );
    expect(widths).toHaveLength(4);
    expect(new Set(widths).size).toBe(1);
    // The alphabet rail runs from the window's top, no banner over it, to the bar, a gap each end.
    const gap = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.25;
    const railGap = Math.min(Math.max(gap, phone.height * 0.016), gap * 6);
    expect(boxOf("[data-probe=rail]").height).toBeCloseTo(bar.top - 2 * railGap, 0);
    // Scrolled to its end, the page's last line is above the bar.
    window.scrollTo(0, document.documentElement.scrollHeight);
    expect(boxOf("main").bottom).toBeLessThanOrEqual(boxOf(".navigation__tabs").top + 0.5);
  });

  it("has More as its last tab, at the bar's right end (the owner, 2026-12-15)", async () => {
    await page.viewport(phone.width, phone.height);
    mounted = await mount(shell());
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    const more = boxOf('.navigation__tabs [aria-label="Open menu"]');
    const bar = document.querySelector<HTMLElement>(".navigation__tabs");
    if (bar === null) {
      throw new Error("the bar is not drawn");
    }
    // The bar's right edge less its own padding: nothing of the bar's stands right of More.
    const barEnd = phone.width - Number.parseFloat(getComputedStyle(bar).paddingInlineEnd);
    const rights = Array.from(document.querySelectorAll(".navigation__tab"), (tab) =>
      Math.round(tab.getBoundingClientRect().right),
    );
    expect(Math.round(more.right)).toBe(Math.round(barEnd));
    expect(Math.max(...rights)).toBe(Math.round(more.right));
    expect(rights.at(-1)).toBe(Math.round(more.right));
  });

  it("stops its panel, against the right edge, and the panel's backdrop at the bar, which stays in reach", async () => {
    await page.viewport(phone.width, phone.height);
    mounted = await mount(shell());
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    const bar = boxOf(".navigation__tabs");
    const panel = boxOf(".navigation__panel");
    // As wide as the rail's open panel on a desktop, 208 px (tokens.css).
    expect([panel.top, panel.right, panel.width, panel.bottom]).toEqual([
      0,
      phone.width,
      208,
      bar.top,
    ]);
    expect(boxOf(".navigation__backdrop").bottom).toBe(bar.top);
    // A tab is still what a press there reaches, not the backdrop.
    const home = boxOf('.navigation__tabs a[href="/"]');
    const pressed = document.elementFromPoint(
      home.left + home.width / 2,
      home.top + home.height / 2,
    );
    expect(pressed?.closest(".navigation__tabs")).not.toBeNull();
  });

  it("scrolls its whole panel under its head where a phone held upright is too short for it, who is signed in its last row and scrolling with the others (the owner, 2026-12-16)", async () => {
    await page.viewport(shortPhone.width, shortPhone.height);
    mounted = await mount(shell(true));
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    const panel = document.querySelector<HTMLElement>(".navigation__panel");
    const area = document.querySelector<HTMLElement>(".navigation__panel-area");
    if (panel === null || area === null) {
      throw new Error("the panel is not drawn");
    }
    expect(panel.scrollHeight).toBeGreaterThan(panel.clientHeight);
    // Its places do not scroll on their own: the panel scrolls as one.
    expect(area.scrollHeight).toBe(area.clientHeight);
    // Who is signed in is the panel's last row, under the window until the panel is scrolled to
    // its end; the head stays at the panel's top before and after.
    const padding = Number.parseFloat(getComputedStyle(panel).paddingBlockEnd);
    const whoGap = (): number =>
      panel.getBoundingClientRect().bottom - boxOf(".navigation__who").bottom;
    expect(whoGap()).toBeLessThan(0);
    panel.scrollTop = panel.scrollHeight;
    await expect.poll(() => panel.scrollTop).toBeGreaterThan(0);
    expect(boxOf(".navigation__panel-head").top).toBe(panel.getBoundingClientRect().top);
    expect(whoGap()).toBeGreaterThanOrEqual(0);
    expect(whoGap()).toBeLessThanOrEqual(padding + 0.5);
    // Scrolled back, the head stays over the first row, nothing under it.
    panel.scrollTop = 0;
    await expect.poll(() => panel.scrollTop).toBe(0);
    expect(boxOf(".navigation__panel-head").bottom).toBeLessThanOrEqual(
      boxOf('.navigation__panel a[href="/"]').top + 0.5,
    );
  });

  it("lists in its panel the favorites its height has room for, as the rail does, not the bar's two (the owner, 2026-12-16)", async () => {
    const favoritesListed = (): number =>
      document.querySelectorAll('.navigation__panel a[href^="/browse?library="]').length;
    await page.viewport(phone.width, phone.height);
    mounted = await mount(shell(false, 5));
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    // The bar keeps to two favorites; the panel has room for all five.
    expect(document.querySelectorAll('.navigation__tabs a[href^="/browse?library="]').length).toBe(
      2,
    );
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    await expect.poll(favoritesListed).toBe(5);
    const panel = document.querySelector<HTMLElement>(".navigation__panel");
    expect(panel?.scrollHeight).toBe(panel?.clientHeight);
    // A shorter window has room for fewer, and the panel still has nothing to scroll.
    await page.viewport(phone.width, 420);
    await expect.poll(favoritesListed).toBeLessThan(5);
    expect(favoritesListed()).toBeGreaterThan(0);
    expect(panel?.scrollHeight).toBe(panel?.clientHeight);
  });

  it("shows a poster an arrow moves down to whole above the bar, its focus ring too", async () => {
    await page.viewport(phone.width, phone.height);
    mounted = await mount(shell());
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    document.querySelector<HTMLElement>('a[href="#upper"]')?.focus();
    await userEvent.keyboard("{ArrowDown}");
    const lower = document.activeElement;
    expect(lower?.textContent).toBe("lower");
    const ringWidth = Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--focus-ring-width"),
    );
    // The ring is drawn outside the poster's box, two widths of it (tokens.css).
    const ringBottom = (lower?.getBoundingClientRect().bottom ?? Infinity) + 2 * ringWidth;
    expect(ringBottom).toBeLessThanOrEqual(boxOf(".navigation__tabs").top);
  });

  // The audit of the forms' differences, N7: a tab took the browser's ring where a rail's item and
  // a television's draw their white bar.
  it("draws a tab with focus as a rail's item: no ring, its ground raised and the bar at its top white, the current tab's bar staying the accent", async () => {
    await page.viewport(phone.width, phone.height);
    mounted = await mount(shell());
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    const barOf = (tab: Element | null): string =>
      tab === null ? "" : getComputedStyle(tab, "::before").backgroundColor;
    const current = document.querySelector(".navigation__tab--current");
    const accent = barOf(current);
    // Focus moved by a key, then onto Home's tab, as the focus engine moves it.
    document.querySelector<HTMLElement>('a[href="#lower"]')?.focus();
    await userEvent.keyboard("{ArrowUp}");
    document.querySelector<HTMLElement>('.navigation__tabs a[href="/"]')?.focus();
    const tab = document.activeElement as HTMLElement;
    expect(tab.matches(".navigation__tab:not(.navigation__tab--current):focus-visible")).toBe(true);
    expect(getComputedStyle(tab).outlineStyle).toBe("none");
    expect(getComputedStyle(tab).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(barOf(tab)).toBe("rgb(255, 255, 255)");
    expect([accent, barOf(current)]).not.toContain("rgba(0, 0, 0, 0)");
    expect(barOf(current)).toBe(accent);
  });
});
