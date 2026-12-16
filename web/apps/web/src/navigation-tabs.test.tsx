// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell, type AppShellProps } from "./app-shell.tsx";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { click, fire, mount, type Mounted } from "./test-dom.tsx";
import { atPhoneWidth } from "./test-phone-width.ts";
import { createNavigation } from "./navigation.ts";
import { fakePlace, testServices, withServices, type FakePlace } from "./test-services.tsx";

const ignore = (): void => undefined;

/** Three libraries the person reaches: as many as a phone's bar has tabs for. */
const three = [
  { id: 1, name: "Films", kind: "film" },
  { id: 2, name: "Series", kind: "series" },
  { id: 3, name: "Documentaries", kind: "film" },
];

/** Four: one more than the bar has tabs for, so two favorites and Libraries stand there. */
const four = [...three, { id: 4, name: "Concerts", kind: "film" }];

/** A shell in a phone's window at path, reaching libraries, its first read answered. */
function shellAt(
  path: string,
  libraries: readonly object[],
  given: Partial<AppShellProps> & {
    readonly attentionCount?: number;
    /** Where its history is kept, for a test that steps it back. */
    readonly place?: FakePlace;
  } = {},
): {
  readonly tree: JSX.Element;
  readonly services: ReturnType<typeof testServices>;
} {
  const { attentionCount, place, ...props } = given;
  const services =
    place === undefined
      ? testServices("token", path)
      : { ...testServices("token", path), navigation: createNavigation(place) };
  const shell = { libraries, attentionCount } as unknown as ShellBody;
  const tree = withServices(
    <ShellReadContext value={{ state: "read", shell }}>
      <AppShell
        isAdmin={false}
        canHostWatchTogether={false}
        currentScreen="browse"
        onSignOut={ignore}
        signedInAs={{ name: "partner", deviceName: undefined }}
        realm="lakehouse"
        libraryOrder={{ libraryIds: [2, 1, 3, 4], favoriteCount: 2 }}
        {...props}
      >
        <p>screen</p>
        <button type="button" aria-label="On the page" />
      </AppShell>
    </ShellReadContext>,
    services,
  );
  return { tree, services };
}

/** The bar's tabs as a person reads them across it: each tab's name, a marked one said so. */
function tabNames(mounted: Mounted): string[] {
  const tabs = mounted.container.querySelectorAll(".navigation__tabs .navigation__tab");
  return Array.from(tabs, (tab) => {
    const isMarked = tab.classList.contains("navigation__tab--current");
    return `${tab.textContent}${isMarked ? " (here)" : ""}`;
  });
}

/** The tab of that name. */
function tab(mounted: Mounted, name: string): HTMLElement {
  const tabs = mounted.container.querySelectorAll<HTMLElement>(
    ".navigation__tabs .navigation__tab",
  );
  const found = Array.from(tabs).find((each) => each.textContent === name);
  if (found === undefined) {
    throw new Error(`the bar has no ${name} tab`);
  }
  return found;
}

/** Whether the part of the navigation the selector finds is drawn and not hidden. */
function isShown(mounted: Mounted, selector: string): boolean {
  return mounted.container.querySelector<HTMLElement>(selector)?.hidden === false;
}

/** Whether the part of the shell the selector finds is inert. */
function isInert(mounted: Mounted, selector: string): boolean {
  return mounted.container.querySelector(selector)?.hasAttribute("inert") === true;
}

/** Escape, a keyboard's Back, at what has focus. */
async function pressEscape(): Promise<void> {
  await fire(
    document.activeElement,
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
}

describe("a phone's bar of tabs (D722 §1)", () => {
  atPhoneWidth({ vi, beforeEach, afterEach });

  it("stands at the bottom in place of the rail: Home and every library of a person who reaches three, in their order, and More last, at the far right (the owner, 2026-12-15)", async () => {
    const mounted = await mount(shellAt("/browse?library=1", three).tree);
    expect(mounted.container.querySelector("header")).toBeNull();
    expect(mounted.container.querySelector(".navigation__rail")).toBeNull();
    expect(mounted.container.querySelector("nav")?.getAttribute("aria-label")).toBe("Main");
    expect(tabNames(mounted)).toEqual(["Home", "Series", "Films (here)", "Documentaries", "More"]);
    expect(
      mounted.container
        .querySelector('.navigation__tabs a[aria-current="page"]')
        ?.getAttribute("href"),
    ).toBe("/browse?library=1");
    mounted.unmount();
  });

  it("gives a person who reaches more than three their first two favorites and Libraries, marked in a library that is no tab", async () => {
    const atFavorite = await mount(shellAt("/browse?library=2", four).tree);
    expect(tabNames(atFavorite)).toEqual(["Home", "Series (here)", "Films", "Libraries", "More"]);
    atFavorite.unmount();
    const atAnother = await mount(shellAt("/browse?library=4", four).tree);
    expect(tabNames(atAnother)).toEqual(["Home", "Series", "Films", "Libraries (here)", "More"]);
    atAnother.unmount();
  });

  it("is told to the focus engine as what covers the page's bottom, so nothing stays focused under it", async () => {
    const mounted = await mount(shellAt("/browse?library=1", three).tree);
    const bar = mounted.container.querySelector(".navigation__tabs");
    expect(bar?.hasAttribute("data-focus-covers-bottom")).toBe(true);
    expect(mounted.container.querySelector(".app-shell--tabs")).not.toBeNull();
    mounted.unmount();
  });

  it("is not drawn on the Play page, which is the film's alone", async () => {
    const mounted = await mount(
      shellAt("/browse?library=1", three, { currentScreen: "play" }).tree,
    );
    expect(mounted.container.querySelector("nav")).toBeNull();
    mounted.unmount();
  });
});

describe("a phone's Attention (D722 §8)", () => {
  atPhoneWidth({ vi, beforeEach, afterEach });

  /** Two things needing an admin, as the shell's first read counts them (D723 §5). */
  const twoThings = 2;

  it("marks the More tab while something needs an admin, the tab saying how much, and the drawer it opens has the sign on Server (the owner, 2026-12-16)", async () => {
    const mounted = await mount(
      shellAt("/browse?library=1", three, { isAdmin: true, attentionCount: twoThings }).tree,
    );
    const menu = tab(mounted, "More");
    expect(menu.querySelector(".navigation__attention-mark .warning-icon")).not.toBeNull();
    expect(menu.getAttribute("aria-label")).toBe("Open menu, 2 issues");
    await click(menu);
    const panel = mounted.container.querySelector(".navigation__panel");
    expect(panel?.querySelector('a[href="/needs-attention"]')).toBeNull();
    expect(panel?.querySelector('a[href="/admin"] .navigation__badge')?.textContent).toBe("!");
    mounted.unmount();
  });

  it("leaves the More tab unmarked while nothing needs the admin, and for anyone else", async () => {
    const quiet = await mount(shellAt("/browse?library=1", three, { isAdmin: true }).tree);
    expect(tab(quiet, "More").querySelector(".navigation__attention-mark")).toBeNull();
    expect(tab(quiet, "More").getAttribute("aria-label")).toBe("Open menu");
    quiet.unmount();
    const viewer = await mount(
      shellAt("/browse?library=1", three, { isAdmin: false, attentionCount: twoThings }).tree,
    );
    expect(tab(viewer, "More").querySelector(".navigation__attention-mark")).toBeNull();
    viewer.unmount();
  });
});

describe("a phone's drawer (D722 §1)", () => {
  atPhoneWidth({ vi, beforeEach, afterEach });

  it("opens at the More tab, marked while it is open, focus in it, the page inert and the bar still in reach, and closes at the tab again", async () => {
    const mounted = await mount(shellAt("/browse?library=1", three).tree);
    expect(isShown(mounted, ".navigation__panel")).toBe(false);
    const menu = tab(mounted, "More");
    const onThePage = mounted.container.querySelector<HTMLElement>("main button");
    onThePage?.focus();
    expect(menu.getAttribute("aria-expanded")).toBe("false");
    await click(menu);
    expect(isShown(mounted, ".navigation__panel")).toBe(true);
    expect(menu.getAttribute("aria-expanded")).toBe("true");
    expect(tabNames(mounted).at(-1)).toBe("More (here)");
    expect(
      mounted.container.querySelector(".navigation__panel")?.contains(document.activeElement),
    ).toBe(true);
    expect([isInert(mounted, "main"), isInert(mounted, ".navigation__tabs")]).toEqual([
      true,
      false,
    ]);
    await click(menu);
    expect(isShown(mounted, ".navigation__panel")).toBe(false);
    expect(isInert(mounted, "main")).toBe(false);
    // Focus back on what had it on the page, as a television's panel returns it.
    expect(document.activeElement).toBe(onThePage);
    mounted.unmount();
  });

  it("opens with focus on the row of the place the person is at, closes at Back in it, focus back on the page, and has its wordmark a link to the About page that closes it", async () => {
    const { tree, services } = shellAt("/browse?library=1", three);
    const mounted = await mount(tree);
    const menu = tab(mounted, "More");
    const onThePage = mounted.container.querySelector<HTMLElement>("main button");
    onThePage?.focus();
    await click(menu);
    const row = document.activeElement;
    expect([
      row?.getAttribute("href"),
      row?.classList.contains("navigation__row--current"),
    ]).toEqual(["/browse?library=1", true]);
    await pressEscape();
    expect(isShown(mounted, ".navigation__panel")).toBe(false);
    expect(document.activeElement).toBe(onThePage);
    await click(menu);
    const logo = mounted.container.querySelector(".navigation__panel .navigation__logo");
    expect([logo?.getAttribute("href"), logo?.getAttribute("aria-label")]).toEqual([
      "/about",
      "About Orpheum",
    ]);
    await click(logo);
    expect(services.navigation.route()).toEqual({ screen: "about" });
    expect(isShown(mounted, ".navigation__panel")).toBe(false);
    expect(document.activeElement).not.toBe(menu);
    mounted.unmount();
  });

  it("is the rail's open panel: Manage, none of the person's own rows, which Manage lists, and who is signed in its last row, leading to Switch user or sign out (the owner, 2026-12-16)", async () => {
    const mounted = await mount(shellAt("/browse?library=1", three).tree);
    await click(tab(mounted, "More"));
    const panel = mounted.container.querySelector(".navigation__panel--rail");
    expect(panel?.querySelector('a[href="/manage"]')?.textContent).toBe("Manage");
    expect(panel?.querySelector(".navigation__rows--own")).toBeNull();
    expect(panel?.querySelector('a[href="/this-device"]')).toBeNull();
    expect(panel?.lastElementChild?.classList.contains("navigation__who")).toBe(true);
    const who = panel?.querySelector(".navigation__who a");
    expect([who?.getAttribute("href"), who?.textContent]).toEqual([
      "/switch-user",
      "Ppartnerat lakehouse",
    ]);
    mounted.unmount();
  });

  it("closes as a tab takes the person to its place, and at Back on the bar", async () => {
    const { tree, services } = shellAt("/browse?library=1", three);
    const mounted = await mount(tree);
    await click(tab(mounted, "More"));
    await click(tab(mounted, "Documentaries"));
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 3 });
    expect(isShown(mounted, ".navigation__panel")).toBe(false);
    await click(tab(mounted, "More"));
    tab(mounted, "Home").focus();
    await pressEscape();
    expect(isShown(mounted, ".navigation__panel")).toBe(false);
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 3 });
    mounted.unmount();
  });

  // The owner, 2026-12-16: the panel behaves as the television's everywhere, whose Back closes it.
  it("closes at the phone's own Back, a step of the history, the page kept: the drawer, and the list opened from it back to the drawer first", async () => {
    const place = fakePlace("/browse?library=1");
    const { tree, services } = shellAt("/browse?library=1", three, { place });
    const mounted = await mount(tree);
    const shownNow = (): readonly boolean[] => [
      isShown(mounted, ".navigation__panel"),
      isShown(mounted, ".libraries-list"),
    ];
    const back = (): void => {
      act(() => {
        place.history.back();
      });
    };
    await click(tab(mounted, "More"));
    back();
    expect(shownNow()).toEqual([false, false]);
    await click(tab(mounted, "More"));
    await click(
      mounted.container.querySelector<HTMLElement>(
        ".navigation__panel [data-opens-libraries-list]",
      ),
    );
    expect(shownNow()).toEqual([false, true]);
    back();
    expect(shownNow()).toEqual([true, false]);
    back();
    expect(shownNow()).toEqual([false, false]);
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
    mounted.unmount();
  });

  it("opens the list of libraries from its Libraries row where every library is a tab: the drawer closed, focus in the list, and the drawer open again with focus on that row as the list closes", async () => {
    const mounted = await mount(shellAt("/browse?library=1", three).tree);
    const menu = tab(mounted, "More");
    await click(menu);
    const row = mounted.container.querySelector<HTMLElement>(
      ".navigation__panel [data-opens-libraries-list]",
    );
    expect(row?.textContent).toBe("Libraries");
    // The drawer says the libraries once, as its row: no heading with them under it.
    expect(mounted.container.querySelector(".navigation__panel .navigation__section")).toBeNull();
    await click(row);
    expect([
      isShown(mounted, ".navigation__panel"),
      isShown(mounted, ".libraries-list"),
      isInert(mounted, "main"),
    ]).toEqual([false, true, true]);
    expect(
      mounted.container.querySelector(".libraries-list")?.contains(document.activeElement),
    ).toBe(true);
    await pressEscape();
    expect(isShown(mounted, ".libraries-list")).toBe(false);
    expect([isShown(mounted, ".navigation__panel"), document.activeElement]).toEqual([true, row]);
    expect(menu.getAttribute("aria-expanded")).toBe("true");
    mounted.unmount();
  });
});

describe("a phone's list of libraries (D722 §5)", () => {
  atPhoneWidth({ vi, beforeEach, afterEach });

  it("opens at the Libraries tab and closes at it again, and gives way to the drawer at More", async () => {
    const mounted = await mount(shellAt("/browse?library=2", four).tree);
    const libraries = tab(mounted, "Libraries");
    expect(libraries.getAttribute("aria-expanded")).toBe("false");
    await click(libraries);
    expect(isShown(mounted, ".libraries-list")).toBe(true);
    expect(libraries.getAttribute("aria-expanded")).toBe("true");
    await click(libraries);
    expect(isShown(mounted, ".libraries-list")).toBe(false);
    await click(libraries);
    await click(tab(mounted, "More"));
    expect([isShown(mounted, ".libraries-list"), isShown(mounted, ".navigation__panel")]).toEqual([
      false,
      true,
    ]);
    mounted.unmount();
  });

  it("goes to the library chosen in it, and closes", async () => {
    const { tree, services } = shellAt("/browse?library=2", four);
    const mounted = await mount(tree);
    await click(tab(mounted, "Libraries"));
    await click(mounted.container.querySelector('.libraries-list a[href="/browse?library=4"]'));
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 4 });
    expect(isShown(mounted, ".libraries-list")).toBe(false);
    mounted.unmount();
  });
});
