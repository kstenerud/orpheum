// SPDX-License-Identifier: MPL-2.0

/**
 * A phone's bar of tabs laid out by a real browser (D722 §1): the bar at the window's bottom, the
 * page ending clear of it, the drawer and its backdrop stopping at it, the alphabet rail's room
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

/** The shell at a library's page, its first read answered, the tall column its screen. */
function shell(): JSX.Element {
  const libraries = [
    { id: 1, name: "Films", kind: "film" },
    { id: 2, name: "Series", kind: "series" },
  ];
  return withServices(
    <ShellReadContext value={{ state: "read", shell: { libraries } as unknown as ShellBody }}>
      <AppShell
        isAdmin={false}
        canHostWatchTogether={false}
        currentScreen="browse"
        onSignOut={() => undefined}
        signedInAs={{ name: "partner", deviceName: undefined }}
        realm="lakehouse"
        libraryOrder={{ libraryIds: [1, 2], favoriteCount: 2 }}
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

  it("stops its drawer and the drawer's backdrop at the bar, which stays in reach", async () => {
    await page.viewport(phone.width, phone.height);
    mounted = await mount(shell());
    await expect.poll(() => document.querySelector(".navigation__tabs")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    const bar = boxOf(".navigation__tabs");
    const drawer = boxOf(".navigation__panel");
    expect([drawer.top, drawer.left, drawer.width, drawer.bottom]).toEqual([0, 0, 300, bar.top]);
    expect(boxOf(".navigation__backdrop").bottom).toBe(bar.top);
    // A tab is still what a press there reaches, not the backdrop.
    const home = boxOf('.navigation__tabs a[href="/"]');
    const pressed = document.elementFromPoint(
      home.left + home.width / 2,
      home.top + home.height / 2,
    );
    expect(pressed?.closest(".navigation__tabs")).not.toBeNull();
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
});
