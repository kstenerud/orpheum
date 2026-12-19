// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { describe, expect, it, vi } from "vitest";

import { AppShell, type AppShellProps } from "./app-shell.tsx";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { buttonNamed, click, fire, mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

const ignore = (): void => undefined;

/** Three libraries the person reaches, two of a kind among them. */
const libraries = [
  { id: 1, name: "Films", kind: "film" },
  { id: 2, name: "Series", kind: "series" },
  { id: 3, name: "Documentaries", kind: "film" },
];

/**
 * A shell in a window no phone's and no television's, at path, its first read answered: the three
 * libraries, and what read says beside them or in their place.
 */
function shellAt(
  path: string,
  props: Partial<AppShellProps> = {},
  read: object = {},
): {
  readonly tree: JSX.Element;
  readonly services: ReturnType<typeof testServices>;
} {
  const services = testServices("token", path);
  const shell = { libraries, ...read } as unknown as ShellBody;
  const tree = withServices(
    <ShellReadContext value={{ state: "read", shell }}>
      <AppShell
        isAdmin={false}
        canHostWatchTogether={false}
        currentScreen="browse"
        onSignOut={ignore}
        signedInAs={{ name: "partner", deviceName: undefined }}
        realm="lakehouse"
        libraryOrder={{ libraryIds: [2, 1, 3], favoriteCount: 2 }}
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

/**
 * The rail's places as a person reads them down it: each item's name, or what the chevron, which
 * has none, says to a screen reader; a current one marked.
 */
function railNames(mounted: Mounted): string[] {
  const items = mounted.container.querySelectorAll(".navigation__rail .navigation__item");
  return Array.from(items, (item) => {
    const isCurrent =
      item.getAttribute("aria-current") === "page" ||
      item.classList.contains("navigation__item--current");
    const name = item.textContent === "" ? item.getAttribute("aria-label") : item.textContent;
    return `${name ?? ""}${isCurrent ? " (here)" : ""}`;
  });
}

/** The open panel, or undefined while it is closed. */
function openPanel(mounted: Mounted): HTMLElement | undefined {
  const panel = mounted.container.querySelector<HTMLElement>(".navigation__panel");
  return panel?.hidden === false ? panel : undefined;
}

/** The panel, which the test has opened. */
function panelOpened(mounted: Mounted): HTMLElement {
  const panel = openPanel(mounted);
  if (panel === undefined) {
    throw new Error("the panel is not open");
  }
  return panel;
}

/** Whether the part of the shell the selector finds is inert. */
function isInert(mounted: Mounted, selector: string): boolean {
  return mounted.container.querySelector(selector)?.hasAttribute("inert") === true;
}

describe("the navigation's rail (D722 §1)", () => {
  it("stands in place of the banner in a window wider than a phone's: the chevron, Home, the favorites in the person's order, Libraries and Manage", async () => {
    const mounted = await mount(shellAt("/browse?library=1").tree);
    expect(mounted.container.querySelector("header")).toBeNull();
    expect(mounted.container.querySelector("nav")?.getAttribute("aria-label")).toBe("Main");
    expect(mounted.container.querySelectorAll("main")).toHaveLength(1);
    // The third library is no favorite: it is reached through Libraries.
    expect(railNames(mounted)).toEqual([
      "Open menu",
      "Home",
      "Series",
      "Films (here)",
      "Libraries",
      "Manage",
      "P",
    ]);
    // Two libraries of a kind differ by name alone, so each says its whole name to a hover.
    const favorite = mounted.container.querySelector(
      '.navigation__rail a[href="/browse?library=2"]',
    );
    expect(favorite?.getAttribute("title")).toBe("Series");
    mounted.unmount();
  });

  it("marks Libraries while the person is in a library the rail does not show, and Home at home", async () => {
    const inThird = await mount(shellAt("/browse?library=3").tree);
    expect(railNames(inThird)).toEqual([
      "Open menu",
      "Home",
      "Series",
      "Films",
      "Libraries (here)",
      "Manage",
      "P",
    ]);
    inThird.unmount();
    const atHome = await mount(shellAt("/", { currentScreen: "home" }).tree);
    expect(railNames(atHome)).toContain("Home (here)");
    atHome.unmount();
  });

  it("shows no favorites to a person whose answer carries no order, and Admin to an admin alone", async () => {
    const mounted = await mount(
      shellAt("/browse?library=1", { libraryOrder: undefined, isAdmin: true }).tree,
    );
    expect(railNames(mounted)).toEqual([
      "Open menu",
      "Home",
      "Libraries (here)",
      "Server",
      "Manage",
      "P",
    ]);
    mounted.unmount();
  });

  it("is not drawn on the Play page, which is the film's alone", async () => {
    const mounted = await mount(shellAt("/browse?library=1", { currentScreen: "play" }).tree);
    expect(mounted.container.querySelector("nav")).toBeNull();
    expect(mounted.container.querySelector("main")?.textContent).toBe("screen");
    mounted.unmount();
  });

  it("keeps its room, hidden and out of a key's reach, until the shell's first read has answered", async () => {
    const services = testServices("token", "/browse?library=1");
    const mounted = await mount(
      withServices(
        <ShellReadContext value={{ state: "waiting" }}>
          <AppShell
            isAdmin={false}
            canHostWatchTogether={false}
            currentScreen="browse"
            onSignOut={ignore}
            signedInAs={undefined}
          >
            <p>screen</p>
          </AppShell>
        </ShellReadContext>,
        services,
      ),
    );
    const nav = mounted.container.querySelector("nav");
    expect(nav?.classList.contains("navigation--waiting")).toBe(true);
    expect(nav?.hasAttribute("inert")).toBe(true);
    mounted.unmount();
  });
});

/**
 * The part of the shell's first read that says what needs an admin: how many things, every page's
 * counted together, and not the pages (D723 §5).
 */
function needing(counts: Readonly<Record<string, number>>): object {
  const attentionCount = Object.values(counts).reduce((sum, itemCount) => sum + itemCount, 0);
  return { attentionCount };
}

describe("what needs an admin, on the rail (D722 §8; the owner, 2026-12-16)", () => {
  const server = (mounted: Mounted): Element | null =>
    mounted.container.querySelector('.navigation__rail a[href="/admin"]');
  const badge = (within: Element | null | undefined): Element | null =>
    within?.querySelector(".navigation__badged .navigation__badge") ?? null;

  it("is a sign on Server's icon while something needs them, Server saying how much, with no place of its own, and the same sign in the panel", async () => {
    const mounted = await mount(
      shellAt("/browse?library=1", { isAdmin: true }, needing({ system: 2, titlesToCheck: 1 }))
        .tree,
    );
    expect(server(mounted)?.getAttribute("aria-label")).toBe("Server, 3 issues");
    expect(badge(server(mounted))?.textContent).toBe("!");
    expect(badge(server(mounted))?.getAttribute("aria-hidden")).toBe("true");
    expect(
      mounted.container.querySelector('.navigation__rail a[href="/needs-attention"]'),
    ).toBeNull();
    await click(buttonNamed(mounted.container, "Open menu"));
    const panel = panelOpened(mounted);
    expect(panel.querySelector('a[href="/needs-attention"]')).toBeNull();
    expect(badge(panel.querySelector('a[href="/admin"]'))).not.toBeNull();
    mounted.unmount();
  });

  it("says how much needs them at the panel's Server row too, and nothing more than its name while nothing does", async () => {
    const needed = await mount(
      shellAt("/browse?library=1", { isAdmin: true }, needing({ system: 2, titlesToCheck: 1 }))
        .tree,
    );
    await click(buttonNamed(needed.container, "Open menu"));
    const row = panelOpened(needed).querySelector('a[href="/admin"]');
    expect(row?.getAttribute("aria-label")).toBe("Server, 3 issues");
    expect(row?.textContent).toContain("Server");
    needed.unmount();
    const quiet = await mount(
      shellAt("/browse?library=1", { isAdmin: true }, needing({ system: 0 })).tree,
    );
    await click(buttonNamed(quiet.container, "Open menu"));
    expect(panelOpened(quiet).querySelector('a[href="/admin"]')?.getAttribute("aria-label")).toBe(
      "Server",
    );
    quiet.unmount();
  });

  it("is raised by a waiting update alone, one thing said as one", async () => {
    const mounted = await mount(
      shellAt("/browse?library=1", { isAdmin: true }, needing({ update: 1 })).tree,
    );
    expect(server(mounted)?.getAttribute("aria-label")).toBe("Server, 1 issue");
    mounted.unmount();
  });

  it("is gone while nothing needs the admin, from the rail and the panel, and is never anyone else's", async () => {
    const quiet = await mount(
      shellAt("/browse?library=1", { isAdmin: true }, needing({ system: 0 })).tree,
    );
    expect(badge(server(quiet))).toBeNull();
    expect(server(quiet)?.getAttribute("aria-label")).toBe("Server");
    await click(buttonNamed(quiet.container, "Open menu"));
    expect(badge(panelOpened(quiet))).toBeNull();
    quiet.unmount();
    const viewer = await mount(
      shellAt("/browse?library=1", { isAdmin: false }, needing({ system: 2 })).tree,
    );
    expect(badge(viewer.container)).toBeNull();
    viewer.unmount();
  });

  it("has Server where the person is at the page of what needs them", async () => {
    const mounted = await mount(
      shellAt(
        "/needs-attention",
        { isAdmin: true, currentScreen: "needs-attention" },
        needing({ system: 1 }),
      ).tree,
    );
    expect(server(mounted)?.getAttribute("aria-current")).toBe("page");
    mounted.unmount();
  });
});

describe("the rail's panel (D722 §1)", () => {
  it("opens at the chevron with focus in it, the page behind it and the rail inert, each place where the rail has it, and who is signed in at its foot", async () => {
    const mounted = await mount(shellAt("/browse?library=1", { isAdmin: true }).tree);
    expect(openPanel(mounted)).toBeUndefined();
    const menu = buttonNamed(mounted.container, "Open menu");
    expect(menu?.getAttribute("aria-expanded")).toBe("false");
    await click(menu);
    const panel = panelOpened(mounted);
    // Focus on the row of the place the person is at, as a television's (the owner, 2026-12-16).
    expect(document.activeElement).toBe(panel.querySelector(".navigation__row--current"));
    expect(document.activeElement?.getAttribute("href")).toBe("/browse?library=1");
    expect([isInert(mounted, "main"), isInert(mounted, ".navigation__rail")]).toEqual([true, true]);
    // The chevron that opened it says the panel is open, as a phone's More does (the audit of the
    // forms' differences, N9).
    expect(menu?.getAttribute("aria-expanded")).toBe("true");
    const who = panel.querySelector(".navigation__who");
    expect([who?.textContent, who?.querySelector("a")?.getAttribute("href")]).toEqual([
      "Ppartnerat lakehouse",
      "/switch-user",
    ]);
    // The household is said once, at the foot, not under the wordmark too.
    expect(panel.querySelector(".navigation__realm")).toBeNull();
    const links = Array.from(panel.querySelectorAll("a"), (link) => link.getAttribute("href"));
    // Home and the favorites, and no library the rail does not show (D725 §4); an admin's Admin,
    // one row leading to its page (D722 §9), then the person's own, one row too (D724 §4).
    expect(links).toEqual([
      "/about",
      "/",
      "/browse?library=2",
      "/browse?library=1",
      "/admin",
      "/manage",
      "/switch-user",
    ]);
    expect(panel.querySelector('a[aria-current="page"]')?.getAttribute("href")).toBe(
      "/browse?library=1",
    );
    expect(buttonNamed(panel, "Sign out")).toBeUndefined();
    mounted.unmount();
  });

  it("says the household the shell's read names where the person signed in by none, a link or a kept session, and the one signed in by before it (the owner, 2026-12-16)", async () => {
    const whoSaid = async (realm: string | undefined, household?: string): Promise<string> => {
      const mounted = await mount(shellAt("/", { realm }, { household }).tree);
      await click(buttonNamed(mounted.container, "Open menu"));
      const said = panelOpened(mounted).querySelector(".navigation__who")?.textContent ?? "";
      mounted.unmount();
      return said;
    };
    expect(await whoSaid(undefined, "hillside")).toBe("Ppartnerat hillside");
    expect(await whoSaid("lakehouse", "hillside")).toBe("Ppartnerat lakehouse");
    expect(await whoSaid(undefined)).toBe("Ppartner");
  });

  it("closes at a press on its backdrop and at Escape, focus back on what had it on the page", async () => {
    const mounted = await mount(shellAt("/browse?library=1").tree);
    const menu = buttonNamed(mounted.container, "Open menu");
    const onThePage = buttonNamed(mounted.container, "On the page");
    onThePage?.focus();
    const isClosedWithFocusBack = (): boolean =>
      openPanel(mounted) === undefined &&
      document.activeElement === onThePage &&
      !isInert(mounted, "main") &&
      menu?.getAttribute("aria-expanded") === "false";
    await click(menu);
    expect(openPanel(mounted)).toBeDefined();
    await click(mounted.container.querySelector(".navigation__backdrop"));
    expect(isClosedWithFocusBack()).toBe(true);
    await click(menu);
    await fire(
      document.activeElement,
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    expect(isClosedWithFocusBack()).toBe(true);
    mounted.unmount();
  });

  it("is opened by a double chevron with no name that points on, and has no button of its own to close it (D724 §1)", async () => {
    const mounted = await mount(shellAt("/browse?library=1").tree);
    const opener = buttonNamed(mounted.container, "Open menu");
    /** How far the chevron of button points on: from where its first stroke starts to its tip. */
    const pointsOnBy = (button: HTMLElement | undefined): number => {
      const drawn = button?.querySelector(".navigation__menu-icon path")?.getAttribute("d") ?? "";
      const stroke = /^M(?<from>[\d.]+) [\d.]+ (?<tip>[\d.]+) 12/u.exec(drawn)?.groups;
      return Number(stroke?.["tip"]) - Number(stroke?.["from"]);
    };
    expect([opener?.textContent, opener?.querySelector(".navigation__name")]).toEqual(["", null]);
    expect(pointsOnBy(opener)).toBeGreaterThan(0);
    await click(opener);
    // The owner, 2026-12-15: "On the wide rail, remove '<<'".
    const panel = panelOpened(mounted);
    expect(buttonNamed(panel, "Close menu")).toBeUndefined();
    expect(panel.querySelector(".navigation__menu-button, .navigation__menu-icon")).toBeNull();
    mounted.unmount();
  });

  it("has the wordmark as its first control, a link named for the About page it leads to, which closes it", async () => {
    const { tree, services } = shellAt("/browse?library=1");
    const mounted = await mount(tree);
    const menu = buttonNamed(mounted.container, "Open menu");
    await click(menu);
    const logo = panelOpened(mounted).querySelector(":is(a, [role='button'])");
    expect([
      logo?.getAttribute("href"),
      logo?.getAttribute("aria-label"),
      logo?.querySelector("img.navigation__wordmark")?.getAttribute("alt"),
    ]).toEqual(["/about", "About Orpheum", ""]);
    await click(logo);
    expect(services.navigation.route()).toEqual({ screen: "about" });
    expect(openPanel(mounted)).toBeUndefined();
    // Focus is the chosen page's own to take (D730 §7), not the rail's Menu's.
    expect(document.activeElement).not.toBe(menu);
    mounted.unmount();
  });

  it("goes where a place chosen in it leads, and closes", async () => {
    const { tree, services } = shellAt("/browse?library=1");
    const mounted = await mount(tree);
    await click(buttonNamed(mounted.container, "Open menu"));
    await click(openPanel(mounted)?.querySelector('a[href="/browse?library=2"]'));
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 2 });
    expect(openPanel(mounted)).toBeUndefined();
    mounted.unmount();
  });

  it("has a Libraries row after the favorites, marked in a library the rail does not show, that closes it and opens the list of libraries with focus in the list, and opens again with focus on that row when the list closes (D725 §4)", async () => {
    const mounted = await mount(shellAt("/browse?library=3").tree);
    const list = mounted.container.querySelector<HTMLElement>(".libraries-list");
    await click(buttonNamed(mounted.container, "Open menu"));
    const panel = panelOpened(mounted);
    const rows = Array.from(panel.querySelectorAll(".navigation__panel-area .navigation__row"));
    expect(rows.map((row) => row.textContent)).toEqual(["Home", "Series", "Films", "Libraries"]);
    const row = buttonNamed(panel, "Libraries");
    expect(row?.classList.contains("navigation__row--current")).toBe(true);
    expect(list?.hidden).toBe(true);
    await click(row);
    expect(openPanel(mounted)).toBeUndefined();
    expect([list?.hidden, list?.contains(document.activeElement)]).toEqual([false, true]);
    expect(Array.from(list?.querySelectorAll("a") ?? [], (link) => link.textContent)).toContain(
      "Documentaries",
    );
    await fire(
      document.activeElement,
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    // Back to where the list was opened from (the owner, 2026-12-16), not to the rail's Libraries.
    expect([list?.hidden, document.activeElement === row]).toEqual([true, true]);
    expect(openPanel(mounted)).toBe(panel);
    mounted.unmount();
  });

  it("has a Libraries row that is a link to the one library of a person who reaches no other (D725 §4)", async () => {
    const order = { libraryIds: [1], favoriteCount: 0 };
    const { tree } = shellAt("/", { libraryOrder: order }, { libraries: libraries.slice(0, 1) });
    const mounted = await mount(tree);
    await click(buttonNamed(mounted.container, "Open menu"));
    const row = panelOpened(mounted).querySelector(".navigation__panel-area li:last-child a");
    expect([row?.textContent, row?.getAttribute("href")]).toEqual([
      "Libraries",
      "/browse?library=1",
    ]);
    mounted.unmount();
  });
});

/** The names of the rows of the frame's list, a marked one said so. */
function frameRows(mounted: Mounted): string[] {
  return Array.from(mounted.container.querySelectorAll(".listed-pages__row"), (row) => {
    const isCurrent = row.getAttribute("aria-current") === "page";
    return `${row.textContent}${isCurrent ? " (here)" : ""}`;
  });
}

describe("the person's own pages on the rail (D724 §4)", () => {
  const atAccount = (props: Partial<AppShellProps> = {}): ReturnType<typeof shellAt> =>
    shellAt("/account", { currentScreen: "account", ...props });

  it("are led to by the rail's Manage, a link and no menu, marked on any of them", async () => {
    const { tree, services } = shellAt("/browse?library=1");
    const mounted = await mount(tree);
    const own = mounted.container.querySelector('.navigation__rail a[href="/manage"]');
    expect([own?.textContent, own?.getAttribute("aria-haspopup")]).toEqual(["Manage", null]);
    await click(own);
    expect(services.navigation.route()).toEqual({ screen: "manage" });
    mounted.unmount();
    const onDevice = await mount(shellAt("/this-device", { currentScreen: "this-device" }).tree);
    expect(railNames(onDevice)).toContain("Manage (here)");
    onDevice.unmount();
  });

  it("stand in a frame as Admin's do: named Manage, the person's rows listed with the page shown marked, and that page beside them", async () => {
    const { tree, services } = atAccount();
    const mounted = await mount(tree);
    expect(mounted.container.querySelector(".listed-pages__name")?.textContent).toBe("Manage");
    expect(frameRows(mounted)).toEqual([
      "Your account (here)",
      "This device",
      "Library ordering",
      "Report a problem",
    ]);
    expect(mounted.container.querySelector("main")?.textContent).toContain("screen");
    await click(mounted.container.querySelector('.listed-pages__row[href="/this-device"]'));
    expect(services.navigation.route()).toEqual({ screen: "this-device" });
    mounted.unmount();
  });

  it("asks before it signs out from Switch user or sign out's Sign out, the list having none (D725 §2)", async () => {
    const onSignOut = vi.fn();
    const onAccount = await mount(atAccount().tree);
    expect(frameRows(onAccount)).not.toContain("Sign out");
    onAccount.unmount();
    const mounted = await mount(
      shellAt("/switch-user", { currentScreen: "switch-user", onSignOut }).tree,
    );
    // The page's code loads as it is opened (later-screens.tsx).
    await settleUntil(() => mounted.container.querySelector("main h1") !== null);
    await click(buttonNamed(mounted.container, "Sign out"));
    expect(onSignOut).not.toHaveBeenCalled();
    const question = mounted.container.querySelector("dialog");
    await click(buttonNamed(question ?? mounted.container, "Sign out"));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    mounted.unmount();
  });

  it("leaves Switch household to Switch user or sign out (D726 §2), and lists the development pages only when asked", async () => {
    const rowsOf = async (props: Partial<AppShellProps>): Promise<string[]> => {
      const mounted = await mount(atAccount(props).tree);
      const names = frameRows(mounted);
      mounted.unmount();
      return names;
    };
    expect(await rowsOf({ onSwitchHousehold: ignore })).not.toContain("Switch household");
    expect(await rowsOf({ showsDeveloperPages: true })).toContain("UI gallery");
  });
});

describe("Switch user or sign out (D725 §2)", () => {
  it("is led to by who is signed in at the open panel's foot, the panel closing as at any of its rows", async () => {
    const { tree, services } = shellAt("/browse?library=1");
    const mounted = await mount(tree);
    await click(buttonNamed(mounted.container, "Open menu"));
    const who = panelOpened(mounted).querySelector(".navigation__who a");
    expect([who?.getAttribute("href"), who?.getAttribute("aria-haspopup")]).toEqual([
      "/switch-user",
      null,
    ]);
    await click(who);
    expect(services.navigation.route()).toEqual({ screen: "switch-user" });
    expect(openPanel(mounted)).toBeUndefined();
    mounted.unmount();
  });

  it("is led to by the person's circle at the rail's foot, named with who it is (D726 §1)", async () => {
    const { tree, services } = shellAt("/browse?library=1");
    const mounted = await mount(tree);
    const who = mounted.container.querySelector(".navigation__rail .navigation__item--who");
    expect([who?.getAttribute("href"), who?.textContent, who?.getAttribute("aria-label")]).toEqual([
      "/switch-user",
      "P",
      "partner: switch user or sign out",
    ]);
    expect(who).toBe(mounted.container.querySelector(".navigation__rail")?.lastElementChild);
    await click(who);
    expect(services.navigation.route()).toEqual({ screen: "switch-user" });
    mounted.unmount();
  });

  // The owner, 2026-12-16: "The avatar icon doesn't show as selected when you go to the "switch user
  // or sign out" page."
  it("marks the person's circle as where the person is, there and nowhere else", async () => {
    const isMarked = async (path: string): Promise<(boolean | string | null)[]> => {
      const mounted = await mount(shellAt(path).tree);
      const who = mounted.container.querySelector(".navigation__rail .navigation__item--who");
      const marks = [
        who?.classList.contains("navigation__item--current") ?? false,
        who?.getAttribute("aria-current") ?? null,
      ];
      mounted.unmount();
      return marks;
    };
    expect(await isMarked("/switch-user")).toEqual([true, "page"]);
    expect(await isMarked("/browse?library=1")).toEqual([false, null]);
  });

  it("offers Switch household beside Sign out where there is another to go to, and leaves for it at a press (D726 §2)", async () => {
    const onSwitchHousehold = vi.fn();
    const mounted = await mount(
      shellAt("/switch-user", { currentScreen: "switch-user", onSwitchHousehold }).tree,
    );
    await settleUntil(() => mounted.container.querySelector("main h1") !== null);
    const main = mounted.container.querySelector("main");
    expect(Array.from(main?.querySelectorAll("button") ?? [], (b) => b.textContent)).toEqual([
      "Switch household",
      "Sign out",
    ]);
    await click(buttonNamed(main ?? mounted.container, "Switch household"));
    expect(onSwitchHousehold).toHaveBeenCalledTimes(1);
    mounted.unmount();
  });

  it("is headed so, names who is signed in and at which household, in no frame and at no place but the person's circle, and its one button asks to sign out", async () => {
    const onSignOut = vi.fn();
    const mounted = await mount(
      shellAt("/switch-user", { currentScreen: "switch-user", onSignOut }).tree,
    );
    // The page's code loads as it is opened (later-screens.tsx).
    await settleUntil(() => mounted.container.querySelector("main h1") !== null);
    const main = mounted.container.querySelector("main");
    expect(main?.querySelector("h1")?.textContent).toBe("Switch user or sign out");
    expect(main?.querySelector(".account-menu__who")?.textContent).toBe("Ppartnerat lakehouse");
    expect(main?.querySelector(".listed-pages__name")).toBeNull();
    expect(railNames(mounted).filter((name) => name.endsWith("(here)"))).toEqual(["P (here)"]);
    expect(Array.from(main?.querySelectorAll("button") ?? [], (b) => b.textContent)).toEqual([
      "Sign out",
    ]);
    await click(buttonNamed(main ?? mounted.container, "Sign out"));
    expect(mounted.container.querySelector("dialog")?.getAttribute("aria-label")).toBe(
      "Sign out of this device?",
    );
    expect(onSignOut).not.toHaveBeenCalled();
    mounted.unmount();
  });
});
