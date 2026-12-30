// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * A television's navigation (navigation-television.tsx, D722 §11): the rail of icons, the panel that
 * opens as focus reaches it, and what the remote's Right and Back do, a key's Back and Silk's, which
 * is a step of the history.
 */

import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "./app-shell.tsx";
import type { AppShellProps } from "./app-shell-hooks.ts";
import { createNavigation } from "./navigation.ts";
import type { Services } from "./services.ts";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import {
  buttonNamed,
  buttonWithText,
  click,
  fire,
  mount,
  servedBy,
  settleUntil,
  type Mounted,
  keyEvent,
} from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { fakePlace, testServices, type FakePlace } from "./test-services.tsx";
import { closeSessionPanel, openSessionSheet } from "./session-panel-open.ts";
import { onTelevision } from "./test-television.ts";

onTelevision({ vi, beforeEach, afterEach });

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const ignore = (): void => undefined;

/** Three libraries the person reaches, the first two of them favorites. */
const libraries = [
  { id: 1, name: "Films", kind: "film" },
  { id: 2, name: "Series", kind: "series" },
  { id: 3, name: "Documentaries", kind: "film" },
];

/** A television's shell for services, its first read answered, a button on its page. */
function shellFor(services: Services, props: Partial<AppShellProps> = {}): JSX.Element {
  return withInputLayer(
    <ShellReadContext value={{ state: "read", shell: { libraries } as unknown as ShellBody }}>
      <AppShell
        isAdmin={false}
        currentScreen="browse"
        onSignOut={ignore}
        signedInAs={{ name: "partner", deviceName: undefined }}
        realm="lakehouse"
        libraryOrder={{ libraryIds: [2, 1, 3], favoriteCount: 2 }}
        {...props}
      >
        <button type="button">On the page</button>
      </AppShell>
    </ShellReadContext>,
    services,
  );
}

/** A television's shell at path, with the place its history is kept in. */
async function shownAt(
  path: string,
  props: Partial<AppShellProps> = {},
): Promise<{ readonly shown: Mounted; readonly place: FakePlace; readonly services: Services }> {
  const place = fakePlace(path);
  const services = { ...testServices("token", path), navigation: createNavigation(place, true) };
  mounted = await mount(shellFor(services, props));
  return { shown: mounted, place, services };
}

/** The open panel, or undefined while it is closed. */
function openPanel(shown: Mounted): HTMLElement | undefined {
  const panel = shown.container.querySelector<HTMLElement>(".navigation__panel");
  return panel?.hidden === false ? panel : undefined;
}

/** The open list of libraries, or undefined while it is closed. */
function openList(shown: Mounted): HTMLElement | undefined {
  const list = shown.container.querySelector<HTMLElement>(".libraries-list");
  return list?.hidden === false ? list : undefined;
}

/** The button on the page, with focus put on it as a person arriving has. */
function focusThePage(shown: Mounted): HTMLElement {
  const button = buttonWithText(shown.container, "On the page");
  if (button === undefined) {
    throw new Error("the page has no button");
  }
  act(() => {
    button.focus();
  });
  return button;
}

/** Moves focus to the rail's item named name, as Left from the page's edge does. */
function focusRailItem(shown: Mounted, name: string): void {
  const item = [
    ...shown.container.querySelectorAll<HTMLElement>(".navigation__rail .navigation__item"),
  ].find((each) => (each.getAttribute("aria-label") ?? each.getAttribute("title")) === name);
  if (item === undefined) {
    throw new Error(`the rail has no ${name}`);
  }
  act(() => {
    item.focus();
  });
}

/**
 * Presses and lets go a key of the remote where focus is: by its name, or by its keyCode alone as a
 * set sends. The letting go matters: a Back still down acts once, however long it is held.
 */
async function press(key: string, keyCode = 0): Promise<void> {
  const init = { key, keyCode, bubbles: true, cancelable: true };
  await fire(document.activeElement, keyEvent("keydown", init));
  await fire(document.activeElement, keyEvent("keyup", init));
}

/** The question asked now, or undefined where none is. */
function question(): string | undefined {
  return document.querySelector("dialog[open] h2")?.textContent;
}

describe("a television's rail (D722 §11)", () => {
  // The owner, 2026-12-16: a television's foot is "the same things the other devices do".
  it("stands in place of the banner: Home, the favorites and Libraries, then Server and You, the person's circle, each an icon named, and no Menu (D755 §1)", async () => {
    const { shown } = await shownAt("/browse?library=1", { isAdmin: true });
    expect(shown.container.querySelector("header")).toBeNull();
    expect(shown.container.querySelector("nav.navigation--television")).not.toBeNull();
    const items = shown.container.querySelectorAll(".navigation__rail .navigation__item");
    expect(
      Array.from(items, (item) => item.getAttribute("aria-label") ?? item.getAttribute("title")),
    ).toEqual(["Home", "Series", "Films", "Libraries", "Server", "You"]);
    expect(Array.from(items, (item) => item.textContent)).toEqual(["", "", "", "", "", "P"]);
    expect(buttonNamed(shown.container, "Open menu")).toBeUndefined();
  });

  it("has no Server for someone who does not administer", async () => {
    const { shown } = await shownAt("/browse?library=1");
    expect(shown.container.querySelector('.navigation__rail a[href="/admin"]')).toBeNull();
    expect(shown.container.querySelector('.navigation__rail a[href="/manage"]')).not.toBeNull();
  });
});

describe("a television's bar of what plays (D777)", () => {
  it("stands at the foot of a page with the navigation, its pill in the page's arrows, and on no Play page, whose overlay has the pill", async () => {
    const { shown } = await shownAt("/browse?library=1");
    await settleUntil(() => shown.container.querySelector(".now-playing") !== null);
    const bar = shown.container.querySelector(".now-playing");
    expect(bar?.classList.contains("now-playing--television")).toBe(true);
    expect(bar?.hasAttribute("data-focus-covers-bottom")).toBe(true);
    expect(bar?.querySelector<HTMLElement>(".session-chip")?.tabIndex).toBe(0);
    mounted?.unmount();
    const onPlay = await shownAt("/play/4", { currentScreen: "play" });
    await act(async () => {
      await Promise.resolve();
    });
    expect(onPlay.shown.container.querySelector("main")).not.toBeNull();
    expect(onPlay.shown.container.querySelector(".now-playing")).toBeNull();
  });

  // The owner, 2026-12-23: on the television, the player's pill did nothing, no sheet being drawn
  // on a Play page that has no bar.
  it("draws, on a Play page, the session sheet the overlay's pill opens", async () => {
    await shownAt("/play/4", { currentScreen: "play" });
    act(() => {
      openSessionSheet("playingOn");
    });
    await settleUntil(
      () => document.querySelector('dialog[aria-label="Playing on and watching with"]') !== null,
    );
    act(() => {
      closeSessionPanel();
    });
  });
});

describe("a television's panel (D722 §11)", () => {
  it("opens as focus reaches the rail, on the place the person is at, the page behind it hidden", async () => {
    const { shown } = await shownAt("/browse?library=1");
    focusThePage(shown);
    expect(openPanel(shown)).toBeUndefined();
    focusRailItem(shown, "Home");
    const panel = openPanel(shown);
    expect(panel?.querySelector(".navigation__row--who")?.textContent).toContain("lakehouse");
    expect(document.activeElement?.getAttribute("href")).toBe("/browse?library=1");
    // Hidden from what reads the page aloud, not inert: making a page inert restyles all of it,
    // which was the wait as the panel opened (the owner, 2026-12-16).
    const main = shown.container.querySelector("main");
    expect(main?.getAttribute("aria-hidden")).toBe("true");
    expect(main?.hasAttribute("inert")).toBe(false);
  });

  // The owner, 2026-12-16: the wordmark "still has staging written underneath, and can't be
  // selected".
  it("has the wordmark first, a link to About, the household not under it", async () => {
    const { shown } = await shownAt("/");
    focusRailItem(shown, "Home");
    const head = openPanel(shown)?.querySelector(".navigation__panel-head");
    expect(head?.querySelector("a")?.getAttribute("href")).toBe("/about");
    expect(head?.querySelector("a")?.getAttribute("aria-label")).toBe("About Orpheum");
    expect(head?.textContent).toBe("");
  });

  // The owner, 2026-12-16: the panel's foot is the rail's own, Server and You (D755 §1).
  it("names the places, then Server, and You as who is signed in to which household", async () => {
    const { shown } = await shownAt("/", { isAdmin: true });
    focusRailItem(shown, "Home");
    const panel = openPanel(shown);
    expect(Array.from(panel?.querySelectorAll("a") ?? [], (a) => a.getAttribute("href"))).toEqual([
      "/about",
      "/",
      "/browse?library=2",
      "/browse?library=1",
      "/admin",
      "/manage",
    ]);
    expect(buttonWithText(shown.container, "Libraries")).toBeDefined();
    expect(panel?.querySelector(".navigation__row--who")?.textContent).toBe("Ppartnerat lakehouse");
    expect(panel?.textContent).not.toMatch(/This device|Account|Sign out|Report a problem/u);
    expect(document.activeElement?.getAttribute("href")).toBe("/");
  });

  // The owner, 2026-12-16: "The avatar icon doesn't show as selected when you go to the "switch user
  // or sign out" page." Devices is one of You's pages now (D838 K1).
  it("marks who is signed in as where the person is on Devices, on the rail and in the panel, which opens on it", async () => {
    const { shown } = await shownAt("/devices");

    const item = shown.container.querySelector(".navigation__rail .navigation__item--who");
    expect(item?.classList.contains("navigation__item--current")).toBe(true);
    focusRailItem(shown, "Home");
    const row = openPanel(shown)?.querySelector(".navigation__row--who");
    expect([
      row?.classList.contains("navigation__row--current"),
      row?.getAttribute("aria-current"),
    ]).toEqual([true, "page"]);
    expect(document.activeElement).toBe(row);
  });

  it("closes at Right, focus back on what had it", async () => {
    const { shown } = await shownAt("/browse?library=1");
    const onPage = focusThePage(shown);
    focusRailItem(shown, "Home");
    expect(openPanel(shown)).toBeDefined();
    await press("ArrowRight");
    expect(openPanel(shown)).toBeUndefined();
    expect(document.activeElement).toBe(onPage);
    expect(shown.container.querySelector("main")?.hasAttribute("aria-hidden")).toBe(false);
  });

  it("closes at a choice of a place, which it goes to", async () => {
    const { shown, services } = await shownAt("/browse?library=1");
    focusRailItem(shown, "Home");
    await click(openPanel(shown)?.querySelector('a[href="/browse?library=2"]'));
    expect(openPanel(shown)).toBeUndefined();
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 2 });
  });

  it("opens the list of libraries at its Libraries, which Back closes to the panel again", async () => {
    const { shown } = await shownAt("/browse?library=3");
    focusRailItem(shown, "Home");
    const librariesRow = buttonWithText(shown.container, "Libraries");
    // In a library the rail does not show, the person is at Libraries.
    expect(document.activeElement).toBe(librariesRow);
    await click(librariesRow);
    expect(openList(shown)).toBeDefined();
    expect(openPanel(shown)).toBeUndefined();
    // webOS's Back, a keyCode with no name.
    await press("Unidentified", 461);
    expect(openList(shown)).toBeUndefined();
    expect(openPanel(shown)).toBeDefined();
    expect(question()).toBeUndefined();
  });
});

describe("Back on a television (D722 §11)", () => {
  it("opens the panel in a top-level page, and asks before leaving with the panel open", async () => {
    const { shown, services } = await shownAt("/");
    const leaveApp = vi.spyOn(services.navigation, "leaveApp").mockImplementation(ignore);
    const onPage = focusThePage(shown);
    await press("GoBack");
    expect(openPanel(shown)).toBeDefined();
    expect(document.activeElement?.getAttribute("href")).toBe("/");
    await press("GoBack");
    expect(question()).toBe("Leave Orpheum?");
    // Cancel has focus, and keeps the person in the app, the panel still open.
    expect(document.activeElement?.textContent).toBe("Cancel");
    await click(document.activeElement);
    expect(question()).toBeUndefined();
    expect(openPanel(shown)).toBeDefined();
    expect(leaveApp).not.toHaveBeenCalled();
    await press("ArrowRight");
    expect(document.activeElement).toBe(onPage);
  });

  it("puts focus on the page as the panel closes at Right, where nothing on the page had it", async () => {
    const { shown } = await shownAt("/");
    expect(document.activeElement).toBe(document.body);
    await press("GoBack");
    expect(openPanel(shown)).toBeDefined();
    await press("ArrowRight");
    expect(openPanel(shown)).toBeUndefined();
    expect(document.activeElement?.textContent).toBe("On the page");
  });

  // The owner, a television, 2026-12-16: "the expanded rail got stuck. The d pad now moves the
  // selection in the posters behind the rail".
  it("closes its panel where focus is on the page under it, focus staying where it went", async () => {
    const { shown } = await shownAt("/");
    await press("GoBack");
    expect(openPanel(shown)).toBeDefined();
    const onPage = focusThePage(shown);
    await vi.waitFor(() => {
      expect(openPanel(shown)).toBeUndefined();
    });
    expect(document.activeElement).toBe(onPage);
  });

  // The owner, a television, 2026-12-16: "When I selected Films again, somehow the rail stayed
  // expanded even though it navigated to the page and moved my focus there."
  it("leaves its panel closed over a page that has nothing to focus yet, focus not on the rail", async () => {
    const { shown } = await shownAt("/");
    const onPage = buttonWithText(shown.container, "On the page");
    await press("GoBack");
    expect(openPanel(shown)).toBeDefined();
    // The page is read again: nothing of it takes focus until it is drawn.
    onPage?.setAttribute("disabled", "");
    await press("ArrowRight");
    expect(openPanel(shown)).toBeUndefined();
    expect(document.activeElement?.closest(".navigation__rail")).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(openPanel(shown)).toBeUndefined();
  });

  it("leaves the app once the person confirms", async () => {
    const { shown, services } = await shownAt("/");
    const leaveApp = vi.spyOn(services.navigation, "leaveApp").mockImplementation(ignore);
    focusThePage(shown);
    await press("GoBack");
    await press("GoBack");
    await click(buttonWithText(document.body, "Leave"));
    expect(leaveApp).toHaveBeenCalledTimes(1);
  });

  it("is the page's own on a page under the top level, where it opens nothing", async () => {
    const { shown, services } = await shownAt("/browse?library=1");
    act(() => {
      services.navigation.go({ screen: "about" });
    });
    focusThePage(shown);
    await press("GoBack");
    expect(openPanel(shown)).toBeUndefined();
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
  });

  // Silk sends no key for Back: it steps the history (idiosyncrasies.md), so an entry is held for it.
  it("answers Silk's Back, a step of the history, the same: the panel, then the question, the page kept", async () => {
    const { shown, place, services } = await shownAt("/");
    focusThePage(shown);
    act(() => {
      place.history.back();
    });
    expect(openPanel(shown)).toBeDefined();
    expect(services.navigation.route()).toEqual({ screen: "home" });
    act(() => {
      place.history.back();
    });
    expect(question()).toBe("Leave Orpheum?");
    expect(services.navigation.route()).toEqual({ screen: "home" });
  });
});

describe("a television's note of an update (D722 §11)", () => {
  const newer = {
    version: "v0.3.3",
    latest: "v0.3.4",
    command: "sh",
    checkedAtMs: 1_793_000_360_000,
  };
  const attention = {
    rootCount: 0,
    diskCount: 0,
    waitingRootCount: 0,
    unreadCount: 0,
    matchCount: 0,
    seriesReadWronglyCount: 0,
    filmsWithoutSoundCount: 0,
    unknownFailureAlertCount: 0,
  };

  // The owner, 2026-12-16: "ok, remove the note". Server's list says an update waits.
  it("says nothing in the panel of an update that waits, Server's list saying it", async () => {
    const services = servedBy({
      "GET /libraries": [200, { libraries }],
      "GET /needs-attention": [200, attention],
      "GET /system/update": [200, newer],
      // The bar's last thing played, read as on a computer (D777 §2).
      "GET /home": [200, { continueWatching: [] }],
    });
    mounted = await mount(shellFor(services, { isAdmin: true }));
    const shown = mounted;
    await settleUntil(() => shown.container.querySelector(".navigation__rail a") !== null);
    focusRailItem(shown, "Home");
    expect(openPanel(shown)?.textContent).not.toMatch(/Update|New/u);
  });
});
