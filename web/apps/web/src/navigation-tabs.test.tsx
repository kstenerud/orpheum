// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "./app-shell.tsx";
import type { AppShellProps } from "./app-shell-hooks.ts";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { click, fire, mount, type Mounted } from "./test-dom.tsx";
import { atPhoneWidth } from "./test-phone-width.ts";
import { createNavigation } from "./navigation.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import { fakePlace, testServices, type FakePlace } from "./test-services.tsx";

const ignore = (): void => undefined;

/** Three libraries the person reaches. */
const three = [
  { id: 1, name: "Films", kind: "film" },
  { id: 2, name: "Series", kind: "series" },
  { id: 3, name: "Documentaries", kind: "film" },
];

/** Four: whatever their number, a phone's bar has the same three tabs (D755 §1). */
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
  const tree = withInputLayer(
    <ShellReadContext value={{ state: "read", shell }}>
      <AppShell
        isAdmin={false}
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
    const name = tab.querySelector(".navigation__name")?.textContent ?? tab.textContent;
    return `${name}${isMarked ? " (here)" : ""}`;
  });
}

/** The tab of that name. */
function tab(mounted: Mounted, name: string): HTMLElement {
  const tabs = mounted.container.querySelectorAll<HTMLElement>(
    ".navigation__tabs .navigation__tab",
  );
  const found = Array.from(tabs).find(
    (each) => (each.querySelector(".navigation__name")?.textContent ?? each.textContent) === name,
  );
  if (found === undefined) {
    throw new Error(`the bar has no ${name} tab`);
  }
  return found;
}

/** Whether the part of the navigation the selector finds is drawn and not hidden. */
function isShown(mounted: Mounted, selector: string): boolean {
  return mounted.container.querySelector<HTMLElement>(selector)?.hidden === false;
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

  it("stands at the bottom in place of the rail: Home, Libraries and You, however many libraries the person reaches (D755 §1)", async () => {
    const mounted = await mount(shellAt("/browse?library=1", three).tree);
    expect(mounted.container.querySelector("header")).toBeNull();
    expect(mounted.container.querySelector(".navigation__rail")).toBeNull();
    expect(mounted.container.querySelector("nav")?.getAttribute("aria-label")).toBe("Main");
    expect(tabNames(mounted)).toEqual(["Home", "Libraries (here)", "You"]);
    mounted.unmount();
    const ofFour = await mount(shellAt("/browse?library=2", four).tree);
    expect(tabNames(ofFour)).toEqual(["Home", "Libraries (here)", "You"]);
    ofFour.unmount();
  });

  it("has no drawer: You leads to the person's own pages, drawn as their circle, and is marked there (D755 §1)", async () => {
    const mounted = await mount(shellAt("/browse?library=1", three).tree);
    expect(mounted.container.querySelector(".navigation__panel")).toBeNull();
    const you = tab(mounted, "You");
    expect(you.getAttribute("href")).toBe("/manage");
    expect(you.querySelector(".account-menu__initial")?.textContent).toBe("P");
    mounted.unmount();
    const atOwn = await mount(
      shellAt("/this-device", three, { currentScreen: "this-device" }).tree,
    );
    expect(tabNames(atOwn)).toEqual(["Home", "Libraries", "You (here)"]);
    atOwn.unmount();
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

  it("marks You while something needs an admin, the tab saying how much, Server being no tab but a row of You's (R81)", async () => {
    const mounted = await mount(
      shellAt("/browse?library=1", three, { isAdmin: true, attentionCount: twoThings }).tree,
    );
    const you = tab(mounted, "You");
    expect(you.querySelector(".navigation__badge")?.textContent).toBe("!");
    expect(you.getAttribute("aria-label")).toBe("You, 2 issues");
    expect(mounted.container.querySelector('.navigation__tabs a[href="/admin"]')).toBeNull();
    mounted.unmount();
  });

  it("marks Server in You's list with how much needs the admin, where the tab's mark leads (staging, 2026-12-22)", async () => {
    const mounted = await mount(
      shellAt("/manage", three, {
        isAdmin: true,
        currentScreen: "manage",
        attentionCount: twoThings,
      }).tree,
    );
    const server = mounted.container.querySelector(".listed-pages__list a[href='/admin']");
    expect(server?.querySelector(".listed-pages__pill--attention")?.textContent).toBe("2");
    mounted.unmount();
  });

  it("leaves You unmarked while nothing needs the admin, and for anyone else", async () => {
    const quiet = await mount(shellAt("/browse?library=1", three, { isAdmin: true }).tree);
    expect(tab(quiet, "You").querySelector(".navigation__badge")).toBeNull();
    // Named by its word alone, not by the circle's initial beside it, and no count of issues.
    expect(tab(quiet, "You").getAttribute("aria-label")).toBe("You");
    quiet.unmount();
    const viewer = await mount(
      shellAt("/browse?library=1", three, { isAdmin: false, attentionCount: twoThings }).tree,
    );
    expect(tab(viewer, "You").querySelector(".navigation__badge")).toBeNull();
    viewer.unmount();
  });
});

describe("a phone's list of libraries (D722 §5)", () => {
  atPhoneWidth({ vi, beforeEach, afterEach });

  it("opens at the Libraries tab and closes at it again, and at a tab taking the person to its place", async () => {
    const { tree, services } = shellAt("/browse?library=2", four);
    const mounted = await mount(tree);
    const libraries = tab(mounted, "Libraries");
    expect(libraries.getAttribute("aria-expanded")).toBe("false");
    await click(libraries);
    expect(isShown(mounted, ".libraries-list")).toBe(true);
    expect(libraries.getAttribute("aria-expanded")).toBe("true");
    await click(libraries);
    expect(isShown(mounted, ".libraries-list")).toBe(false);
    await click(libraries);
    await click(tab(mounted, "Home"));
    expect(isShown(mounted, ".libraries-list")).toBe(false);
    expect(services.navigation.route()).toEqual({ screen: "home" });
    mounted.unmount();
  });

  it("closes at Escape on the bar and at the phone's own Back, the page kept", async () => {
    const place = fakePlace("/browse?library=2");
    const { tree, services } = shellAt("/browse?library=2", four, { place });
    const mounted = await mount(tree);
    const libraries = tab(mounted, "Libraries");
    await click(libraries);
    tab(mounted, "Home").focus();
    await pressEscape();
    expect(isShown(mounted, ".libraries-list")).toBe(false);
    await click(libraries);
    act(() => {
      place.history.back();
    });
    expect(isShown(mounted, ".libraries-list")).toBe(false);
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 2 });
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
