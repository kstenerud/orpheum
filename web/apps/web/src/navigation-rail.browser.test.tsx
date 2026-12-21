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

import { About } from "./about.tsx";
import { AppShell } from "./app-shell.tsx";
import { arrivalMark } from "./focus-navigation.ts";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";
import { computedAs } from "./test-parts.ts";

/** The open panel and the area of its places, Home to Libraries (D724 §2). */
function openedPanel(): { readonly panel: HTMLElement; readonly area: HTMLElement } {
  const panel = document.querySelector<HTMLElement>(".navigation__panel");
  const area = panel?.querySelector<HTMLElement>(".navigation__panel-area");
  if (panel === null || area === null || area === undefined) {
    throw new Error("the panel is not open");
  }
  return { panel, area };
}

/** A phone on its side, a small one's window. */
const turnedPhone = { width: 760, height: 360 };

/**
 * A window too short for the open panel's rows, which hold no library the rail does not show
 * (D725 §4) and so fit in a turned phone's: the least in which its places scroll.
 */
const shortWindow = { width: 760, height: 300 };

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

/** What the first read says needs an admin: four things, so Attention stands in the rail. */
const needingFour = { attentionCount: 4 };

/**
 * The shell at library's page for an admin or not, its first read answered, with what it says
 * needs the admin; or at another screen, at its address.
 */
function shell(
  library: number,
  isAdmin: boolean,
  more: {
    readonly at?: {
      readonly screen: "system" | "account" | "switch-user" | "about";
      readonly path: string;
    };
    readonly needing?: object;
    /** The screen drawn in the shell, where the shell draws none of its own there. */
    readonly screen?: JSX.Element;
  } = {},
): JSX.Element {
  const { at, needing } = more;
  return withInputLayer(
    <ShellReadContext
      value={{ state: "read", shell: { libraries, ...needing } as unknown as ShellBody }}
    >
      <AppShell
        isAdmin={isAdmin}
        currentScreen={at?.screen ?? "browse"}
        onSignOut={() => undefined}
        onSwitchHousehold={() => undefined}
        signedInAs={{ name: "partner", deviceName: undefined }}
        realm="lakehouse"
        libraryOrder={{ libraryIds: [1, 2, 3, 4, 5, 6], favoriteCount: 5 }}
      >
        {more.screen ?? <p>screen</p>}
      </AppShell>
    </ShellReadContext>,
    testServices("token", at?.path ?? `/browse?library=${String(library)}`, answersLibraries),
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
      whole.push(item.querySelector(".navigation__name")?.textContent ?? item.textContent);
    }
  }
  return whole;
}

/**
 * Whether every item of the rail is whole, and they are the chevron that opens the panel, which has
 * no name (D724 §1), Home, the favorites drawn, Libraries and the foot's items, in that order, the
 * last of them You, the circle of who is signed in over its name (D755 §1).
 */
function isRailWhole(foot: readonly string[]): boolean {
  const expected = ["", "Home", ...favoritesDrawn(), "Libraries", ...foot];
  return itemsWhole().join(", ") === expected.join(", ");
}

/**
 * The band of the window in which element can show: inside the window and every box around it that
 * scrolls, under the panel's head and over who is signed in, which stay as the panel scrolls, for
 * an element of neither.
 */
function shownBand(element: Element): { readonly top: number; readonly bottom: number } {
  let [top, bottom] = [0, window.innerHeight];
  for (let box = element.parentElement; box !== null; box = box.parentElement) {
    if (["auto", "scroll"].includes(getComputedStyle(box).overflowY)) {
      const rect = box.getBoundingClientRect();
      [top, bottom] = [Math.max(top, rect.top), Math.min(bottom, rect.bottom)];
    }
  }
  const panel = element.closest(".navigation__panel");
  const head = staysOver(element, panel?.querySelector(".navigation__panel-head"));
  const who = staysOver(element, panel?.querySelector(".navigation__who"));
  return {
    top: Math.max(top, head?.bottom ?? top),
    bottom: Math.min(bottom, who?.top ?? bottom),
  };
}

/** Where part of the panel that stays as it scrolls stands, if it is there and element is not in it. */
function staysOver(element: Element, part: Element | null | undefined): DOMRect | undefined {
  return part === null || part === undefined || part.contains(element)
    ? undefined
    : part.getBoundingClientRect();
}

/** Whether element is whole where the panel shows it, nothing that stays over it (shownBand). */
function isInViewInPanel(element: Element | null): boolean {
  if (element === null) {
    return false;
  }
  const band = shownBand(element);
  const box = element.getBoundingClientRect();
  return box.top >= band.top - 0.5 && box.bottom <= band.bottom + 0.5;
}

/** The open panel's rows a key or a press reaches, its head's wordmark aside. */
function panelRows(): Element[] {
  return Array.from(
    document.querySelectorAll(".navigation__panel :is(a, [role='button']):not(.navigation__logo)"),
  );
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
    await expect.poll(() => isRailWhole(["You"])).toBe(true);
    // A window a little taller has room for some of them, each whole, Libraries after them.
    await page.viewport(turnedPhone.width, 480);
    await expect.poll(() => favoritesDrawn().length).toBeGreaterThan(0);
    expect(favoritesDrawn().length).toBeLessThan(5);
    await expect.poll(() => isRailWhole(["You"])).toBe(true);
    // Turned back, it has its five again.
    await page.viewport(1280, 800);
    await expect.poll(() => favoritesDrawn().length).toBe(5);
  });

  it("keeps Home and Libraries whole for an admin, and scrolls to Server and You where the window is too short for them all", async () => {
    await page.viewport(turnedPhone.width, turnedPhone.height);
    mounted = await mount(shell(1, true));
    await expect.poll(() => document.querySelector(".navigation__rail")).not.toBeNull();
    await expect
      .poll(() => [...itemsWhole().slice(0, 3), ...favoritesDrawn()])
      .toEqual(["", "Home", "Libraries"]);
    // Focus on the rail's last item brings the rail's foot into view, no item of it cut off.
    const items = document.querySelectorAll<HTMLElement>(".navigation__rail .navigation__item");
    items[items.length - 1]?.focus();
    await expect.poll(() => itemsWhole().slice(-2)).toEqual(["Server", "You"]);
    // A taller window has them all with nothing to scroll.
    await page.viewport(turnedPhone.width, 560);
    await expect.poll(() => isRailWhole(["Server", "You"])).toBe(true);
  });

  it("scrolls its rows as one under the panel's head, who is signed in the last of them and scrolling with them (the owner, 2026-12-16), the place the person is at in view as it opens", async () => {
    // Shorter than shortWindow: the panel lost a row as Manage and the circle became You (D755 §1).
    await page.viewport(shortWindow.width, 240);
    mounted = await mount(shell(6, true));
    await expect.poll(() => document.querySelector(".navigation__rail")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    const { panel, area } = openedPanel();
    expect(panel.scrollHeight).toBeGreaterThan(panel.clientHeight);
    expect(area.scrollHeight).toBe(area.clientHeight);
    const current = panel.querySelector(".navigation__row--current");
    // A library the rail does not show is not in the panel (D725 §4): Libraries is where they are.
    expect(current?.textContent).toBe("Libraries");
    await expect.poll(() => isInViewInPanel(current)).toBe(true);
    // The row focus is on has stayed in view with it.
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(isInViewInPanel(document.activeElement)).toBe(true);
    // Who is signed in is a row as the others are: below the window until the panel is scrolled
    // to its end, and at the panel's foot then.
    const who = panel.querySelector(".navigation__who");
    panel.scrollTop = 0;
    await expect.poll(() => panel.scrollTop).toBe(0);
    expect(isInViewInPanel(who)).toBe(false);
    panel.scrollTop = panel.scrollHeight;
    await expect.poll(() => isInViewInPanel(who)).toBe(true);
  });

  it("opens for an admin with things to attend to with Home and Libraries in view, Server's icon marked and no row of its own for them (the owner, 2026-12-16), its rows scrolling three at once or more", async () => {
    await page.viewport(800, 360);
    mounted = await mount(shell(1, true, { needing: needingFour }));
    await expect
      .poll(() => document.querySelector('.navigation__rail a[href="/admin"] .navigation__badge'))
      .not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    const rows = panelRows();
    // Home, the favorites the rail has room for (none here), Libraries, then Server and, at the
    // foot, who is signed in, You's row, a link to the person's own pages (D755 §1).
    expect(rows.slice(0, -1).map((row) => row.textContent)).toEqual([
      "Home",
      "Libraries",
      "!Server",
    ]);
    expect(rows.at(-1)?.getAttribute("href")).toBe("/manage");
    const [home, libraries] = rows;
    // Libraries, marked for library 1, which the rail does not show, is in view, and Home with it.
    await expect.poll(() => isInViewInPanel(libraries ?? null)).toBe(true);
    expect(isInViewInPanel(home ?? null)).toBe(true);
    // The rows scroll where three of them have room at once, not behind a slot of one.
    const band = shownBand(home ?? document.body);
    expect(band.bottom - band.top).toBeGreaterThanOrEqual(3 * 44);
  });

  it("keeps the row an arrow moves to in view, down to the panel's last and back up to its first", async () => {
    await page.viewport(shortWindow.width, shortWindow.height);
    mounted = await mount(shell(1, true));
    await expect.poll(() => document.querySelector(".navigation__rail")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    // Every row of the panel a key reaches: Home and Libraries, the window too short for a favorite,
    // then Server's link and, at the foot, who is signed in, You's row, a link to the person's own
    // pages (D725 §2, D755 §1).
    const rows = panelRows();
    expect(rows.length).toBe(4);
    const [first, last] = [rows[0], rows[rows.length - 1]];
    expect([first?.textContent, rows[rows.length - 2]?.textContent]).toEqual(["Home", "Server"]);
    expect(last?.getAttribute("href")).toBe("/manage");
    // It opens on the row of the place the person is at, Libraries here, as a television's (the
    // owner, 2026-12-16); from there each press moves to a row that is in view, down to the last.
    const logo = document.querySelector(".navigation__panel .navigation__logo");
    expect(document.activeElement).toBe(rows[1]);
    expect(isInViewInPanel(document.activeElement)).toBe(true);
    for (const press of rows.keys()) {
      if (document.activeElement === last) {
        break;
      }
      await userEvent.keyboard("{ArrowDown}");
      expect([...rows], `Down, press ${String(press)}`).toContain(document.activeElement);
      expect(isInViewInPanel(document.activeElement), `Down, press ${String(press)}`).toBe(true);
    }
    expect(document.activeElement).toBe(last);
    // Back up, to the first of them all, which the area scrolls back to.
    for (const press of rows.keys()) {
      if (document.activeElement === first) {
        break;
      }
      await userEvent.keyboard("{ArrowUp}");
      expect(isInViewInPanel(document.activeElement), `Up, press ${String(press)}`).toBe(true);
    }
    expect(document.activeElement).toBe(first);
    // And Up once more, to the wordmark, a link to the About page, as a remote reaches every row.
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(logo);
  });
});

/** A desktop's window, with room for the whole rail and for a frame's list beside its page. */
const desktop = { width: 1280, height: 800 };

/** The element within matching selector, which the test cannot go on without. */
function found(within: Element, selector: string): Element {
  const element = within.querySelector(selector);
  if (element === null) {
    throw new Error(`nothing matches ${selector}`);
  }
  return element;
}

/** Where the icon of the rail's or the panel's place named name stands, as "left, top". */
function iconPlace(within: string, name: string): string | undefined {
  for (const place of document.querySelectorAll(`${within} :is(a, button, [role="button"])`)) {
    const icon = place.querySelector("svg");
    if (icon !== null && (place.getAttribute("aria-label") ?? place.textContent) === name) {
      const box = icon.getBoundingClientRect();
      return `${String(Math.round(box.left))}, ${String(Math.round(box.top))}`;
    }
  }
  return undefined;
}

describe("the rail and its frames in a desktop's window, laid out by a real browser (D724)", () => {
  let mounted: Mounted | undefined;
  afterEach(async () => {
    mounted?.unmount();
    mounted = undefined;
    await page.viewport(desktop.width, desktop.height);
  });

  it("has the open panel's wordmark start at the rail's column of icons, and each icon under it in that column: Home, and Server at the foot (D724 §2)", async () => {
    await page.viewport(desktop.width, desktop.height);
    mounted = await mount(shell(1, true));
    await expect.poll(() => iconPlace(".navigation__rail", "Server")).toBeDefined();
    const names = ["Home", "Server"];
    const columnOf = (place: string | undefined): string | undefined => place?.split(", ")[0];
    const onRail = names.map((name) => columnOf(iconPlace(".navigation__rail", name)));
    const opener = iconPlace(".navigation__rail", "Open menu");
    expect(onRail).toEqual(names.map(() => columnOf(opener)));
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    const logo = found(openedPanel().panel, ".navigation__logo .navigation__wordmark");
    // The wordmark starts where the icons do, the chevron gone from before it (the owner, 2026-12-15).
    await expect
      .poll(() => String(Math.round(logo.getBoundingClientRect().left)))
      .toBe(columnOf(opener));
    expect(names.map((name) => columnOf(iconPlace(".navigation__panel", name)))).toEqual(onRail);
    // Its link is as wide as a row, so the bar that marks focus stands where a row's does.
    const link = found(openedPanel().panel, ".navigation__logo").getBoundingClientRect();
    const row = found(openedPanel().panel, ".navigation__row").getBoundingClientRect();
    expect([link.left, link.right]).toEqual([row.left, row.right]);
  });

  it("starts Switch user or sign out where About starts, its buttons a section's space under who is signed in (the owner, 2026-12-16)", async () => {
    const headingStart = async (): Promise<number> => {
      await expect.poll(() => document.querySelector("main h1")).not.toBeNull();
      return found(document.body, "main h1").getBoundingClientRect().left;
    };
    await page.viewport(desktop.width, desktop.height);
    mounted = await mount(
      shell(1, false, { at: { screen: "about", path: "/about" }, screen: <About /> }),
    );
    const aboutStart = await headingStart();
    mounted.unmount();
    mounted = await mount(shell(1, false, { at: { screen: "switch-user", path: "/switch-user" } }));
    expect(await headingStart()).toBe(aboutStart);
    const who = found(document.body, "main .account-menu__who").getBoundingClientRect();
    const button = found(document.body, "main button").getBoundingClientRect();
    expect(who.left).toBe(aboutStart);
    // tokens.css, --space-6: 2rem.
    expect(button.top - who.bottom).toBeGreaterThanOrEqual(32);
  });

  it("is as narrow as its wordmark and its ordinary rows let it be, a long library name cut short (the owner, 2026-12-15)", async () => {
    await page.viewport(desktop.width, desktop.height);
    mounted = await mount(shell(1, true, { needing: needingFour }));
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    const panel = openedPanel().panel;
    // tokens.css, --navigation-rail-panel-width: 208 px, where it was 280.
    await expect.poll(() => panel.getBoundingClientRect().width).toBe(208);
    const logo = found(panel, ".navigation__wordmark").getBoundingClientRect();
    expect(logo.right).toBeLessThanOrEqual(panel.getBoundingClientRect().right - 1 - 6);
    // No ordinary row's name is cut short.
    for (const name of ["Home", "Libraries", "Server"]) {
      const row = Array.from(panel.querySelectorAll(".navigation__row-name")).find(
        (shown) => shown.textContent === name,
      );
      expect(row, name).toBeDefined();
      expect(row?.scrollWidth, name).toBeLessThanOrEqual(row?.clientWidth ?? 0);
    }
    // A library's long name is cut with an ellipsis on its one line, as before.
    const library = found(panel, 'a[href="/browse?library=1"] .navigation__row-name');
    library.textContent = "a library's name far longer than the panel is wide";
    expect(getComputedStyle(library).textOverflow).toBe("ellipsis");
    expect(library.scrollWidth).toBeGreaterThan(library.clientWidth);
  });

  it("has who is signed in at the open panel's foot as a row of Home's height, its circle centred in the icons' column, its two lines cut short and not wrapped (D725 §2)", async () => {
    await page.viewport(desktop.width, desktop.height);
    mounted = await mount(shell(1, true));
    await userEvent.click(page.getByRole("button", { name: "Open menu" }));
    const panel = openedPanel().panel;
    const home = found(panel, 'a[href="/"]');
    const who = found(panel, ".navigation__who a");
    const centre = (box: DOMRect): number => Math.round(box.left + box.width / 2);
    expect(who.getBoundingClientRect().height).toBe(home.getBoundingClientRect().height);
    expect(centre(found(who, ".account-menu__initial").getBoundingClientRect())).toBe(
      centre(found(home, "svg").getBoundingClientRect()),
    );
    // A name far longer than the row is cut with an ellipsis on its one line, the row's height kept.
    const name = found(who, ".account-menu__name");
    name.textContent = "a name far longer than any panel is wide, and longer still".repeat(2);
    expect(who.getBoundingClientRect().height).toBe(home.getBoundingClientRect().height);
    expect(getComputedStyle(name).textOverflow).toBe("ellipsis");
    expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
  });

  it("has You at the closed rail's foot as an item as tall as Home's, the person's circle an icon's size centred under Home's icon (D755 §1)", async () => {
    await page.viewport(desktop.width, desktop.height);
    mounted = await mount(shell(1, true));
    const rail = found(document.body, ".navigation__rail");
    const you = found(rail, ".navigation__item--who");
    const home = found(rail, 'a[href="/"]');
    const circle = found(you, ".account-menu__initial").getBoundingClientRect();
    const icon = found(home, "svg").getBoundingClientRect();
    const centre = (box: DOMRect): number => Math.round(box.left + box.width / 2);
    expect(you.getAttribute("href")).toBe("/manage");
    expect(found(you, ".navigation__name").textContent).toBe("You");
    expect(you.getBoundingClientRect().height).toBe(home.getBoundingClientRect().height);
    expect(centre(circle)).toBe(centre(icon));
    expect([circle.width, circle.height]).toEqual([icon.width, icon.height]);
  });

  // The owner, 2026-12-16: Needs attention's row says how many, in the warning's colours.
  it("draws the count on Needs attention's row on the warning's ground, its figure centred", async () => {
    await page.viewport(desktop.width, desktop.height);
    const at = { screen: "system", path: "/system" } as const;
    mounted = await mount(shell(1, true, { at, needing: needingFour }));
    await expect
      .poll(() => document.querySelector(".listed-pages__pill--attention"))
      .not.toBeNull();
    const pill = getComputedStyle(found(document.body, ".listed-pages__pill--attention"));
    expect([pill.backgroundColor, pill.color]).toEqual([
      computedAs("background-color", "var(--color-warning)"),
      computedAs("color", "var(--color-on-warning)"),
    ]);
    expect(pill.textAlign).toBe("center");
  });

  for (const [name, at] of [
    ["Admin", { screen: "system", path: "/system" }],
    ["You", { screen: "account", path: "/account" }],
  ] as const) {
    it(`runs the line between ${name}'s list and a short page beside it to the window's foot (D724 §3)`, async () => {
      await page.viewport(desktop.width, desktop.height);
      mounted = await mount(shell(1, true, { at }));
      await expect.poll(() => document.querySelector(".listed-pages__page")).not.toBeNull();
      const beside = document.querySelector(".listed-pages__page");
      expect(getComputedStyle(beside ?? document.body).borderInlineStartWidth).toBe("1px");
      // The page holds one line of words, far short of the window.
      expect(beside?.firstElementChild?.getBoundingClientRect().height).toBeLessThan(100);
      // The line runs down to the bar of what plays along the window's foot (D752), which lands a
      // moment after the page: measured before it had, the line reached the foot itself.
      await expect.poll(() => document.querySelector(".app-shell > .now-playing")).not.toBeNull();
      const bar = found(document.body, ".app-shell > .now-playing");
      expect(Math.round(bar.getBoundingClientRect().bottom)).toBe(window.innerHeight);
      await expect
        .poll(() => Math.round(beside?.getBoundingClientRect().bottom ?? 0))
        .toBe(Math.round(bar.getBoundingClientRect().top));
      expect(document.documentElement.scrollHeight).toBe(window.innerHeight);
    });
  }
});

/**
 * A page as Home and a library's are laid out: a control on its top line, level with the rail's
 * first places, and its posters under it, the first of them the page's arrival.
 */
const postersPage = (
  <div>
    <div data-focus-container="" style={{ display: "flex", height: "12rem", alignItems: "center" }}>
      <button type="button">Sort</button>
    </div>
    <ul data-focus-container="" style={{ display: "flex", gap: "1rem", marginTop: "12rem" }}>
      <li {...arrivalMark}>
        <a href="#first">first</a>
      </li>
      <li>
        <a href="#second">second</a>
      </li>
    </ul>
  </div>
);

/** The rail's item that leads to href. */
function railItem(href: string): HTMLElement {
  const item = document.querySelector<HTMLElement>(`.navigation__rail a[href="${href}"]`);
  if (item === null) {
    throw new Error(`the rail has no item to ${href}`);
  }
  return item;
}

/** The middle of a box from top to bottom. */
function middleOf(box: DOMRect): number {
  return box.top + box.height / 2;
}

/** The control in within matching controls whose middle is nearest in height to of's. */
function levelIn(
  within: Element,
  of: Element,
  controls = "a[href], button",
): HTMLElement | undefined {
  const middle = middleOf(of.getBoundingClientRect());
  let nearest: { readonly item: HTMLElement; readonly away: number } | undefined;
  for (const item of within.querySelectorAll<HTMLElement>(controls)) {
    const away = Math.abs(middleOf(item.getBoundingClientRect()) - middle);
    if (nearest === undefined || away < nearest.away) {
      nearest = { item, away };
    }
  }
  return nearest?.item;
}

/** The colour the browser makes of a token. */
function colourOf(token: string): string {
  return computedAs("color", `var(${token})`);
}

/** A bar of colour at each side of an item, as the browser reports the shadows that draw it. */
function barsOf(colour: string): string {
  return `${colour} 3px 0px 0px 0px inset, ${colour} -3px 0px 0px 0px inset`;
}

// The owner, 2026-12-16: "the browser's rail needs to have the same navigation outline and behavior
// as the tv does when navigating via arrow keys (expanded and collapsed)".
describe("the rail under a keyboard's arrows, in a real browser", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** The shell at library 2's page, the posters' page in it, its rail drawn. */
  async function shown(): Promise<void> {
    await page.viewport(1280, 800);
    mounted = await mount(shell(2, false, { screen: postersPage }));
    await expect.poll(() => document.querySelector(".navigation__item--current")).not.toBeNull();
  }

  it("marks where the person is with a bar of the accent at each side, and what has focus with white bars and no ring", async () => {
    await shown();
    const here = railItem("/browse?library=2");
    expect(getComputedStyle(here).boxShadow).toBe(barsOf(colourOf("--color-accent")));
    expect(getComputedStyle(railItem("/")).boxShadow).toBe("none");
    const first = found(document.body, 'a[href="#first"]') as HTMLElement;
    first.focus();
    // Left enters the rail on the item level with the poster, not on the place the person is at
    // (D775 §1).
    await userEvent.keyboard("{ArrowLeft}");
    const focused = document.activeElement as HTMLElement;
    expect(focused).toBe(levelIn(found(document.body, ".navigation__rail"), first));
    expect(focused).not.toBe(here);
    expect(focused.matches(".navigation__item:focus-visible")).toBe(true);
    const drawn = getComputedStyle(focused);
    expect(drawn.outlineStyle).toBe("none");
    expect(drawn.boxShadow).toBe(barsOf("rgb(255, 255, 255)"));
    expect(drawn.backgroundColor).toBe(getComputedStyle(here).backgroundColor);
  });

  it("leaves the rail for the page's control level with it, not the topmost poster, and comes back by the straight run (D775 §2, §4)", async () => {
    await shown();
    const rail = found(document.body, ".navigation__rail");
    const first = found(document.body, 'a[href="#first"]');
    // Home is level with Sort.
    railItem("/").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement?.textContent).toBe("Sort");
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(first);
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(levelIn(rail, first));
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(first);
  });

  it("goes nowhere at Down from its last item, You, with the page running on below it (the owner, 2026-12-18)", async () => {
    await page.viewport(1280, 800);
    const longPage = (
      <div>
        <a href="#top">top</a>
        <p style={{ height: "800px" }}>text</p>
        <a href="#below">below the rail's foot</a>
      </div>
    );
    mounted = await mount(shell(2, false, { screen: longPage }));
    await expect.poll(() => document.querySelector(".navigation__item--current")).not.toBeNull();
    const last = railItem("/manage");
    const below = found(document.body, 'a[href="#below"]');
    // The page's control lies wholly below the rail's last item, the nearest Down found, and near
    // enough for an arrow to move to it, not scroll the page towards it first.
    const gap = below.getBoundingClientRect().top - last.getBoundingClientRect().bottom;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(window.innerHeight / 2);
    last.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(last);
  });

  // The owner, 2026-12-21: "It goes into the bar. We already decided this a few turns ago, that we
  // don't make any special rules anymore about where focus moves on arrow key" (D775 §1, D777 §1).
  it("goes into the bar of what plays at Right from its last item, You, at the window's foot as the bar is (D775 §1, D777 §1)", async () => {
    await shown();
    await expect.poll(() => document.querySelector(".app-shell > .now-playing")).not.toBeNull();
    const bar = found(document.body, ".app-shell > .now-playing");
    railItem("/manage").focus();
    await userEvent.keyboard("{ArrowRight}");
    const entered = document.activeElement;
    expect(entered !== bar && bar.contains(entered)).toBe(true);
  });

  it("closes its open panel at Right, focus on the page's control level with the row, not the topmost poster nor what had it (D775 §4)", async () => {
    await shown();
    const panel = (): HTMLElement | null => document.querySelector(".navigation__panel");
    const menu = document.querySelector<HTMLElement>('.navigation__rail [aria-label="Open menu"]');
    if (menu === null) {
      throw new Error("the rail has no Menu button");
    }
    const sort = [...document.querySelectorAll<HTMLElement>("button")].find(
      (button) => button.textContent === "Sort",
    );
    const first = found(document.body, 'a[href="#first"]');
    if (sort === undefined) {
      throw new Error("the page has no Sort");
    }
    const rowLevelWith = (of: Element): HTMLElement | undefined =>
      levelIn(found(document.body, ".navigation__panel"), of, ".navigation__row");
    await userEvent.click(menu);
    await expect.poll(() => panel()?.hidden).toBe(false);
    // A row with focus is drawn as a television's: no ring, its ground raised, a white bar.
    await userEvent.keyboard("{ArrowUp}");
    const row = document.activeElement as HTMLElement;
    expect(row.matches(".navigation__row:focus-visible")).toBe(true);
    expect(getComputedStyle(row).outlineStyle).toBe("none");
    expect(getComputedStyle(row).boxShadow).toBe("rgb(255, 255, 255) 3px 0px 0px 0px inset");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => panel()?.hidden).toBe(true);
    // A row level with the posters: focus goes to the first, though Sort had it last.
    sort.focus();
    await userEvent.click(menu);
    await expect.poll(() => panel()?.hidden).toBe(false);
    for (let press = 0; press < 12 && rowLevelWith(first) !== document.activeElement; press += 1) {
      await userEvent.keyboard("{ArrowDown}");
    }
    expect(document.activeElement).toBe(rowLevelWith(first));
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => panel()?.hidden).toBe(true);
    expect(document.activeElement).toBe(first);
    // A row level with Sort: focus goes to it, though the poster had it last.
    await userEvent.click(menu);
    await expect.poll(() => panel()?.hidden).toBe(false);
    for (let press = 0; press < 12 && rowLevelWith(sort) !== document.activeElement; press += 1) {
      await userEvent.keyboard("{ArrowUp}");
    }
    expect(document.activeElement).toBe(rowLevelWith(sort));
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => panel()?.hidden).toBe(true);
    expect(document.activeElement).toBe(sort);
  });

  // A key that closes the panel moves focus in the change that hides it: an effect a task later left
  // the hidden row focused between the two, where the next key went (a test that read focus as the
  // panel hid found its row, 2026-12-18).
  it("has focus on the page as the panel hides at a key, never on its hidden row", async () => {
    await shown();
    const panel = found(document.body, ".navigation__panel") as HTMLElement;
    const menu = found(document.body, '.navigation__rail [aria-label="Open menu"]');
    const focusedAsItHid: (string | undefined)[] = [];
    const watch = new MutationObserver(() => {
      if (panel.hidden === true) {
        focusedAsItHid.push(document.activeElement?.textContent);
      }
    });
    watch.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    for (const key of ["{ArrowRight}", "{Escape}"]) {
      await userEvent.click(menu);
      await expect.poll(() => panel.hidden).toBe(false);
      await userEvent.keyboard(key);
      await expect.poll(() => panel.hidden).toBe(true);
    }
    watch.disconnect();
    // Right, from the place the person is at, goes to Sort level with it (D775 §4); Escape back to
    // what had focus, Sort.
    expect(focusedAsItHid).toEqual(["Sort", "Sort"]);
  });

  // The owner, 2026-12-16: the panel behaves as the television's everywhere. What a pointer demands:
  // a press that closes it moves nothing on the page.
  it("opens on the place the person is at and closes at Escape onto the page as at Right, and at a press on its backdrop with the page not scrolled and no ring drawn", async () => {
    await shown();
    const panel = (): HTMLElement | null => document.querySelector(".navigation__panel");
    const menu = document.querySelector<HTMLElement>('.navigation__rail [aria-label="Open menu"]');
    const backdrop = document.querySelector<HTMLElement>(".navigation__backdrop");
    const scroller = document.scrollingElement;
    if (menu === null || backdrop === null || scroller === null) {
      throw new Error("the shell lacks its Menu button, its backdrop or a page that scrolls");
    }
    await userEvent.click(menu);
    await expect.poll(() => panel()?.hidden).toBe(false);
    expect(document.activeElement?.getAttribute("href")).toBe("/browse?library=2");
    expect(document.activeElement?.matches(".navigation__row--current")).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => panel()?.hidden).toBe(true);
    expect(document.activeElement?.textContent).toBe("first");
    // Whether the frame had the window's focus, which Firefox takes from it as another page opens
    // and with it the ring (flakes.md F10; idiosyncrasies.md, "A page opening in Firefox takes the
    // focus from the test frame opened before it").
    expect(
      document.activeElement?.matches(":focus-visible"),
      `the frame has the window's focus: ${String(document.hasFocus())}`,
    ).toBe(true);
    // A press, in a window short enough to scroll: focus back on what had it, the page where the
    // person scrolled it and no ring.
    await page.viewport(1280, 240);
    const sort = page.getByRole("button", { name: "Sort" }).element() as HTMLElement;
    sort.focus({ preventScroll: true });
    scroller.scrollTop = scroller.scrollHeight;
    const scrolledTo = scroller.scrollTop;
    expect(scrolledTo).toBeGreaterThan(0);
    await userEvent.click(menu);
    await expect.poll(() => panel()?.hidden).toBe(false);
    await userEvent.click(backdrop, { position: { x: 900, y: 120 } });
    await expect.poll(() => panel()?.hidden).toBe(true);
    expect(document.activeElement).toBe(sort);
    expect(sort.matches(":focus-visible")).toBe(false);
    expect(scroller.scrollTop).toBe(scrolledTo);
  });
});
