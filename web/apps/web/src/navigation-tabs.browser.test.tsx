// SPDX-License-Identifier: MPL-2.0

/**
 * A phone's bar of tabs laid out by a real browser (D722 §1, D755 §1): the bar at the window's
 * bottom, You its last tab at the right edge, the page and the alphabet rail's room ending clear of
 * it, and a control an arrow moves to shown whole above it.
 */

import "./tokens.css";
import "./base.css";
import "./browse.css";
import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { AppShell } from "./app-shell.tsx";
import { coversBottomAttribute } from "./focus-engine.ts";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";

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

/** The shell at a library's page, its first read answered, the tall column its screen. */
function shell(isAdmin = false, favoriteCount = 2): JSX.Element {
  const libraries = Array.from({ length: favoriteCount }, (_, index) => ({
    id: index + 1,
    name: index === 0 ? "Films" : `Library ${String(index + 1)}`,
    kind: "film",
  }));
  return withInputLayer(
    <ShellReadContext value={{ state: "read", shell: { libraries } as unknown as ShellBody }}>
      <AppShell
        isAdmin={isAdmin}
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
    expect(widths).toHaveLength(3);
    expect(new Set(widths).size).toBe(1);
    // The alphabet rail runs from the window's top, no banner over it, to the bar, a gap each end.
    const gap = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.25;
    const railGap = Math.min(Math.max(gap, phone.height * 0.016), gap * 6);
    expect(boxOf("[data-probe=rail]").height).toBeCloseTo(bar.top - 2 * railGap, 0);
    // Scrolled to its end, the page's last line is above the bar.
    window.scrollTo(0, document.documentElement.scrollHeight);
    expect(boxOf("main").bottom).toBeLessThanOrEqual(boxOf(".navigation__tabs").top + 0.5);
  });

  it("has You as its last tab, at the bar's right end, the person's circle as tall as another tab's icon (D755 §1)", async () => {
    await page.viewport(phone.width, phone.height);
    mounted = await mount(shell());
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    const you = boxOf('.navigation__tabs a[href="/manage"]');
    const bar = document.querySelector<HTMLElement>(".navigation__tabs");
    if (bar === null) {
      throw new Error("the bar is not drawn");
    }
    // The bar's right edge less its own padding: nothing of the bar's stands right of You.
    const barEnd = phone.width - Number.parseFloat(getComputedStyle(bar).paddingInlineEnd);
    const rights = Array.from(document.querySelectorAll(".navigation__tab"), (tab) =>
      Math.round(tab.getBoundingClientRect().right),
    );
    expect(Math.round(you.right)).toBe(Math.round(barEnd));
    expect(rights.at(-1)).toBe(Math.round(you.right));
    const circle = boxOf(".navigation__tabs .account-menu__initial");
    const homeIcon = boxOf('.navigation__tabs a[href="/"] svg');
    expect(Math.round(circle.height)).toBe(Math.round(homeIcon.height));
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

  it("shows a poster an arrow moves down to whole above the bar of what plays standing over the tabs, the higher of the two", async () => {
    await page.viewport(phone.width, phone.height);
    mounted = await mount(shell());
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    // The bar of what plays, over the tabs and after them in the page, as now-playing-bar.tsx draws it.
    const playing = document.createElement("div");
    playing.setAttribute(coversBottomAttribute, "");
    Object.assign(playing.style, { position: "fixed", insetInline: "0", bottom: "72px" });
    playing.style.height = "64px";
    document.body.append(playing);
    try {
      document.querySelector<HTMLElement>('a[href="#upper"]')?.focus();
      await userEvent.keyboard("{ArrowDown}");
      const lower = document.activeElement;
      expect(lower?.textContent).toBe("lower");
      const ringWidth = Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--focus-ring-width"),
      );
      const ringBottom = (lower?.getBoundingClientRect().bottom ?? Infinity) + 2 * ringWidth;
      expect(ringBottom).toBeLessThanOrEqual(playing.getBoundingClientRect().top);
    } finally {
      playing.remove();
    }
  });

  // D827: at the tab's top the bar met the foot of the bar of what plays, just over the tabs.
  it("draws the current tab's bar at the tab's foot, above the safe area, rounded at its top", async () => {
    await page.viewport(phone.width, phone.height);
    mounted = await mount(shell());
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    const current = document.querySelector(".navigation__tab--current");
    if (current === null) {
      throw new Error("no current tab");
    }
    const bar = getComputedStyle(current, "::before");
    expect(bar.bottom).toBe("0px");
    expect(bar.borderTopLeftRadius).toBe("3px");
    expect(bar.borderBottomLeftRadius).toBe("0px");
  });

  // The audit of the forms' differences, N7: a tab took the browser's ring where a rail's item and
  // a television's draw their white bar.
  it("draws a tab with focus as a rail's item: no ring, its ground raised and the bar at its foot white, the current tab's bar staying the accent", async () => {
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
