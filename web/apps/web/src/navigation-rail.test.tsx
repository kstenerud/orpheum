// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type JSX } from "react";
import { describe, expect, it, vi } from "vitest";

import { AppShell, type AppShellProps } from "./app-shell.tsx";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { buttonNamed, click, fire, mount, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

const ignore = (): void => undefined;

/** Three libraries the person reaches, two of a kind among them. */
const libraries = [
  { id: 1, name: "Films", kind: "film" },
  { id: 2, name: "Series", kind: "series" },
  { id: 3, name: "Documentaries", kind: "film" },
];

/** A shell in a window no phone's and no television's, at path, its first read answered. */
function shellAt(
  path: string,
  props: Partial<AppShellProps> = {},
  needsAttention?: object,
): {
  readonly tree: JSX.Element;
  readonly services: ReturnType<typeof testServices>;
} {
  const services = testServices("token", path);
  const shell = { libraries, needsAttention } as unknown as ShellBody;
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
      </AppShell>
    </ShellReadContext>,
    services,
  );
  return { tree, services };
}

/** The rail's places as a person reads them down it: each item's name, a current one marked. */
function railNames(mounted: Mounted): string[] {
  const items = mounted.container.querySelectorAll(".navigation__rail .navigation__item");
  return Array.from(items, (item) => {
    const isCurrent =
      item.getAttribute("aria-current") === "page" ||
      item.classList.contains("navigation__item--current");
    return `${item.textContent}${isCurrent ? " (here)" : ""}`;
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
  it("stands in place of the banner in a window wider than a phone's: Menu, Home, the favorites in the person's order, Libraries and Account", async () => {
    const mounted = await mount(shellAt("/browse?library=1").tree);
    expect(mounted.container.querySelector("header")).toBeNull();
    expect(mounted.container.querySelector("nav")?.getAttribute("aria-label")).toBe("Main");
    expect(mounted.container.querySelectorAll("main")).toHaveLength(1);
    // The third library is no favorite: it is reached through Libraries.
    expect(railNames(mounted)).toEqual([
      "Menu",
      "Home",
      "Series",
      "Films (here)",
      "Libraries",
      "Account",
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
      "Menu",
      "Home",
      "Series",
      "Films",
      "Libraries (here)",
      "Account",
    ]);
    inThird.unmount();
    const atHome = await mount(shellAt("/", { currentScreen: "home" }).tree);
    expect(railNames(atHome)).toContain("Home (here)");
    atHome.unmount();
  });

  it("shows no favorites to a person whose answer carries no order, and Manage to an admin alone", async () => {
    const mounted = await mount(
      shellAt("/browse?library=1", { libraryOrder: undefined, isAdmin: true }).tree,
    );
    expect(railNames(mounted)).toEqual(["Menu", "Home", "Libraries (here)", "Manage", "Account"]);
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

/** What needs an admin as the shell's first read says it: each page's count of things. */
function needing(counts: Readonly<Record<string, number>>): object {
  const pages = Object.fromEntries(
    Object.entries(counts).map(([page, itemCount]) => [
      page,
      { isProblem: false, itemCount, items: [] },
    ]),
  );
  return { pages };
}

describe("the rail's Attention (D722 §8)", () => {
  const attention = (mounted: Mounted): Element | null =>
    mounted.container.querySelector(".navigation__rail .navigation__item--attention");

  it("stands above Manage for an admin while something needs them, named by its count, leading straight to it, with a row in words in the panel", async () => {
    const mounted = await mount(
      shellAt("/browse?library=1", { isAdmin: true }, needing({ system: 2, titlesToCheck: 1 }))
        .tree,
    );
    expect(railNames(mounted)).toEqual([
      "Menu",
      "Home",
      "Series",
      "Films (here)",
      "Libraries",
      "Attention",
      "Manage",
      "Account",
    ]);
    const item = attention(mounted);
    expect(item?.getAttribute("aria-label")).toBe("3 things need attention");
    expect(item?.getAttribute("href")).toBe("/needs-attention");
    expect(item?.querySelector(".warning-icon")).not.toBeNull();
    await click(buttonNamed(mounted.container, "Open menu"));
    const row = panelOpened(mounted).querySelector('a[href="/needs-attention"]');
    expect(row?.textContent).toBe("3 things need attention");
    expect(row?.querySelector(".warning-icon")).not.toBeNull();
    mounted.unmount();
  });

  it("is raised by a waiting update alone, one thing said as one", async () => {
    const mounted = await mount(
      shellAt("/browse?library=1", { isAdmin: true }, needing({ update: 1 })).tree,
    );
    expect(attention(mounted)?.getAttribute("aria-label")).toBe("1 thing needs attention");
    mounted.unmount();
  });

  it("is gone while nothing needs the admin, from the rail and the panel, and is never anyone else's", async () => {
    const quiet = await mount(
      shellAt("/browse?library=1", { isAdmin: true }, needing({ system: 0 })).tree,
    );
    expect(attention(quiet)).toBeNull();
    await click(buttonNamed(quiet.container, "Open menu"));
    expect(panelOpened(quiet).querySelector('a[href="/needs-attention"]')).toBeNull();
    quiet.unmount();
    const viewer = await mount(
      shellAt("/browse?library=1", { isAdmin: false }, needing({ system: 2 })).tree,
    );
    expect(attention(viewer)).toBeNull();
    viewer.unmount();
  });

  it("is where the person is at the page of what needs them", async () => {
    const mounted = await mount(
      shellAt(
        "/needs-attention",
        { isAdmin: true, currentScreen: "needs-attention" },
        needing({ system: 1 }),
      ).tree,
    );
    expect(railNames(mounted)).toContain("Attention (here)");
    expect(railNames(mounted)).toContain("Manage");
    mounted.unmount();
  });
});

describe("the rail's panel (D722 §1)", () => {
  it("opens at Menu with focus in it, the page behind it and the rail inert, and names every place", async () => {
    const mounted = await mount(shellAt("/browse?library=1", { isAdmin: true }).tree);
    expect(openPanel(mounted)).toBeUndefined();
    const menu = buttonNamed(mounted.container, "Open menu");
    expect(menu?.getAttribute("aria-expanded")).toBe("false");
    await click(menu);
    const panel = panelOpened(mounted);
    const close = buttonNamed(panel, "Close menu");
    expect(close?.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(close);
    expect([isInert(mounted, "main"), isInert(mounted, ".navigation__rail")]).toEqual([true, true]);
    expect(panel.textContent).toContain("lakehouse");
    const links = Array.from(panel.querySelectorAll("a"), (link) => link.getAttribute("href"));
    // Home and the favorites, the library the rail does not show under Libraries, an admin's
    // Manage, one row leading to its page (D722 §9), then the person's own.
    expect(links.slice(0, 4)).toEqual([
      "/",
      "/browse?library=2",
      "/browse?library=1",
      "/browse?library=3",
    ]);
    expect(links.slice(4, -3)).toEqual(["/manage"]);
    expect(links.slice(-3)).toEqual(["/account", "/this-device", "/about"]);
    expect(panel.querySelector('a[aria-current="page"]')?.getAttribute("href")).toBe(
      "/browse?library=1",
    );
    expect(buttonNamed(panel, "Sign out")).toBeDefined();
    mounted.unmount();
  });

  it("closes at its Menu button, at a press on its backdrop and at Escape, focus back on the rail's Menu", async () => {
    const mounted = await mount(shellAt("/browse?library=1").tree);
    const menu = buttonNamed(mounted.container, "Open menu");
    const isClosedWithFocusBack = (): boolean =>
      openPanel(mounted) === undefined &&
      document.activeElement === menu &&
      !isInert(mounted, "main");
    await click(menu);
    await click(buttonNamed(mounted.container, "Close menu"));
    expect(isClosedWithFocusBack()).toBe(true);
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

  it("goes where a place chosen in it leads, and closes", async () => {
    const { tree, services } = shellAt("/browse?library=1");
    const mounted = await mount(tree);
    await click(buttonNamed(mounted.container, "Open menu"));
    await click(openPanel(mounted)?.querySelector('a[href="/browse?library=3"]'));
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 3 });
    expect(openPanel(mounted)).toBeUndefined();
    mounted.unmount();
  });

  it("asks before it signs out from its Sign out, the panel closed behind the question", async () => {
    const onSignOut = vi.fn();
    const mounted = await mount(shellAt("/browse?library=1", { onSignOut }).tree);
    await click(buttonNamed(mounted.container, "Open menu"));
    await click(buttonNamed(openPanel(mounted) ?? mounted.container, "Sign out"));
    expect(openPanel(mounted)).toBeUndefined();
    expect(onSignOut).not.toHaveBeenCalled();
    const question = mounted.container.querySelector("dialog");
    await click(buttonNamed(question ?? mounted.container, "Sign out"));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    mounted.unmount();
  });
});

describe("the Account menu (D722 §10)", () => {
  it("opens at Account as a menu: who is signed in and to which household, then the person's own rows", async () => {
    const { tree, services } = shellAt("/browse?library=1");
    const mounted = await mount(tree);
    const account = buttonNamed(mounted.container, "Account");
    expect(account?.getAttribute("aria-haspopup")).toBe("menu");
    await click(account);
    const menu = mounted.container.querySelector('dialog [role="menu"]');
    expect(menu?.textContent).toContain("partner");
    expect(menu?.textContent).toContain("lakehouse");
    const rows = Array.from(
      menu?.querySelectorAll('[role="menuitem"]') ?? [],
      (row) => row.textContent,
    );
    expect(rows).toEqual(["Account", "This device", "About", "Report a problem", "Sign out"]);
    const device = Array.from(menu?.querySelectorAll('[role="menuitem"]') ?? []).find(
      (row) => row.textContent === "This device",
    );
    act(() => {
      if (device instanceof HTMLElement) {
        device.focus();
      }
    });
    await click(device);
    expect(services.navigation.route()).toEqual({ screen: "this-device" });
    expect(mounted.container.querySelector("dialog")).toBeNull();
    mounted.unmount();
  });

  it("offers to switch household only where there is another to go to, and the development pages only when asked", async () => {
    const rowsOf = async (props: Partial<AppShellProps>): Promise<(string | null)[]> => {
      const mounted = await mount(shellAt("/browse?library=1", props).tree);
      await click(buttonNamed(mounted.container, "Account"));
      const rows = mounted.container.querySelectorAll('dialog [role="menuitem"]');
      const names = Array.from(rows, (row) => row.textContent);
      mounted.unmount();
      return names;
    };
    expect(await rowsOf({})).not.toContain("Switch household");
    expect(await rowsOf({ onSwitchHousehold: ignore })).toContain("Switch household");
    expect(await rowsOf({ showsDeveloperPages: true })).toContain("UI gallery");
  });
});
