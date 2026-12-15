// SPDX-License-Identifier: MPL-2.0

// @vitest-environment happy-dom
/**
 * Manage as a page (manage-frame.tsx, D722 §9): the list of an admin's pages beside the one chosen
 * in a window with room, the list alone and then the page on a phone, and none on a television.
 */
import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell, type AppShellProps } from "./app-shell.tsx";
import type { Route } from "./router.ts";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { atPhoneWidth } from "./test-phone-width.ts";
import { testServices, withServices } from "./test-services.tsx";
import { onTelevision } from "./test-television.ts";

const ignore = (): void => undefined;

/** An admin's shell at path, the screen there a line of its own, with the services it runs on. */
function shellAt(
  path: string,
  currentScreen: Route["screen"],
  props: Partial<AppShellProps> = {},
): { readonly tree: JSX.Element; readonly services: ReturnType<typeof testServices> } {
  const services = testServices("token", path);
  const shell = {
    libraries: [],
    adminAccountAt: "https://account.example",
  } as unknown as ShellBody;
  const tree = withServices(
    <ShellReadContext value={{ state: "read", shell }}>
      <AppShell
        isAdmin={true}
        canHostWatchTogether={false}
        currentScreen={currentScreen}
        onSignOut={ignore}
        signedInAs={{ name: "karl", deviceName: undefined }}
        {...props}
      >
        <p className="screen">screen</p>
      </AppShell>
    </ShellReadContext>,
    services,
  );
  return { tree, services };
}

/** Where the rows of Manage's list lead, in the list's order. */
function listed(mounted: Mounted): (string | null)[] {
  const rows = mounted.container.querySelectorAll(".manage__list .manage__row");
  return Array.from(rows, (row) => row.getAttribute("href"));
}

const everyPage = [
  "/identify",
  "/libraries",
  "/users",
  "/settings",
  "/jobs",
  "/failed-files",
  "/system",
  "/network",
  "/update",
];

describe("Manage in a window with room (D722 §9)", () => {
  it("names itself over two columns: the list of its pages in order, the one shown marked, and that page beside it", async () => {
    const mounted = await mount(shellAt("/system", "system").tree);
    const frame = mounted.container.querySelector("main .manage--beside");
    expect(frame?.querySelector("p.manage__name")?.textContent).toBe("Admin");
    // The page keeps its own heading: Manage's name is no second one.
    expect(frame?.querySelector("h1")).toBeNull();
    expect(frame?.querySelector("nav.manage__list")?.getAttribute("aria-label")).toBe("Admin");
    expect(listed(mounted)).toEqual([...everyPage, "https://account.example"]);
    const current = mounted.container.querySelectorAll('.manage__list [aria-current="page"]');
    expect(Array.from(current, (row) => row.getAttribute("href"))).toEqual(["/system"]);
    expect(current[0]?.classList.contains("manage__row--current")).toBe(true);
    expect(frame?.querySelector(".manage__columns > .manage__page > .screen")).not.toBeNull();
    // One way up: no "‹ Manage" where the list stands beside the page.
    expect(mounted.container.querySelector(".up-trail")).toBeNull();
    mounted.unmount();
  });

  it("ends its list with the admin's account at the discovery, then the UI gallery for the developer audience", async () => {
    const mounted = await mount(
      shellAt("/ui-gallery", "ui-gallery", { showsDeveloperPages: true }).tree,
    );
    expect(listed(mounted).slice(-3)).toEqual([
      "/update",
      "https://account.example",
      "/ui-gallery",
    ]);
    // The gallery is one of Manage's pages for whoever has Manage: framed, and marked.
    expect(
      mounted.container.querySelector('.manage__list [aria-current="page"]')?.getAttribute("href"),
    ).toBe("/ui-gallery");
    mounted.unmount();
  });

  it("opens its first page at its own address, in that address's place in the history", async () => {
    const { tree, services } = shellAt("/about", "manage");
    services.navigation.go({ screen: "manage" });
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "identify" });
    // Back leaves Manage: its own address is no step of its own to come back to.
    expect(services.navigation.behind()).toEqual([{ screen: "about" }]);
    mounted.unmount();
  });

  it("keeps a page that is none of Manage's out of its frame", async () => {
    const mounted = await mount(shellAt("/browse?library=1", "browse").tree);
    expect(mounted.container.querySelector(".manage")).toBeNull();
    expect(mounted.container.querySelector("main .screen")).not.toBeNull();
    mounted.unmount();
    // One of the person's own stands in their frame (D724 §4), which lists none of the admin's.
    const own = await mount(shellAt("/about", "about").tree);
    expect(own.container.querySelector(".manage__name")?.textContent).toBe("Manage");
    expect(own.container.querySelector('.manage__list a[href="/jobs"]')).toBeNull();
    own.unmount();
  });

  it("leads to itself from the rail and the panel by one link, marked on any of its pages, its pages listed in neither", async () => {
    const mounted = await mount(shellAt("/libraries/1", "library").tree);
    const inRail = mounted.container.querySelector('.navigation__rail a[href="/manage"]');
    expect(inRail?.textContent).toBe("Admin");
    expect(inRail?.getAttribute("aria-current")).toBe("page");
    const inPanel = mounted.container.querySelectorAll('.navigation__panel a[href="/manage"]');
    expect(inPanel).toHaveLength(1);
    expect(inPanel[0]?.getAttribute("aria-current")).toBe("page");
    expect(mounted.container.querySelector('.navigation a[href="/jobs"]')).toBeNull();
    expect(mounted.container.querySelector(".navigation dialog")).toBeNull();
    mounted.unmount();
    const away = await mount(shellAt("/about", "about").tree);
    expect(
      away.container
        .querySelector('.navigation__rail a[href="/manage"]')
        ?.hasAttribute("aria-current"),
    ).toBe(false);
    away.unmount();
  });

  it("tells an admin away from home where they administer in the list's place, at Manage's own address", async () => {
    const { tree, services } = shellAt("/manage", "manage", {
      isAdmin: false,
      administersFromHomeAt: "",
    });
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "manage" });
    expect(mounted.container.querySelector(".manage__list")?.textContent).toContain(
      "You administer this server from home",
    );
    expect(listed(mounted)).toEqual([]);
    mounted.unmount();
  });

  it("sends whoever has no Manage on from its address, to the page the server answers for", async () => {
    const { tree, services } = shellAt("/manage", "manage", { isAdmin: false });
    const mounted = await mount(tree);
    expect(mounted.container.querySelector(".manage")).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "identify" });
    mounted.unmount();
  });
});

describe("Manage on a phone (D722 §9)", () => {
  atPhoneWidth({ vi, beforeEach, afterEach });

  it("is its list alone at its own address: its name the page's heading, each page a row with an arrow, and no tab marked", async () => {
    const { tree, services } = shellAt("/manage", "manage");
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "manage" });
    const frame = mounted.container.querySelector("main .manage--alone");
    expect(frame?.querySelector("h1.manage__name")?.textContent).toBe("Admin");
    expect(listed(mounted)).toEqual([...everyPage, "https://account.example"]);
    const arrows = mounted.container.querySelectorAll(
      ".manage__list .manage__row .manage__row-arrow svg",
    );
    expect(arrows).toHaveLength(everyPage.length + 1);
    expect(mounted.container.querySelector('.manage__list [aria-current="page"]')).toBeNull();
    expect(mounted.container.querySelector("main .screen")).toBeNull();
    expect(mounted.container.querySelector(".navigation__tab--current")).toBeNull();
    expect(mounted.container.querySelector('.navigation__tabs [aria-current="page"]')).toBeNull();
    mounted.unmount();
  });

  it("shows a page its list names whole, under a link up to Manage, and no list beside it", async () => {
    const mounted = await mount(shellAt("/system", "system").tree);
    expect(mounted.container.querySelector(".manage__list")).toBeNull();
    const up = mounted.container.querySelector("main .up-trail a");
    expect(up?.textContent).toBe("‹ Admin");
    expect(up?.getAttribute("href")).toBe("/manage");
    expect(
      up?.compareDocumentPosition(mounted.container.querySelector("main .screen") as Node),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(mounted.container.querySelector(".navigation__tab--current")).toBeNull();
    mounted.unmount();
  });

  it("leaves a page beneath one of its list's to that page's own trail: no second way up", async () => {
    for (const [path, screen] of [
      ["/libraries/1", "library"],
      ["/settings/keys", "settings"],
    ] as const) {
      const mounted = await mount(shellAt(path, screen).tree);
      expect(mounted.container.querySelector("main .screen"), path).not.toBeNull();
      expect(mounted.container.querySelector("main .up-trail"), path).toBeNull();
      expect(mounted.container.querySelector(".manage__list"), path).toBeNull();
      mounted.unmount();
    }
  });
});

describe("Manage on a phone on its side (D722 §9)", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-height: 499px)",
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("has the rail beside it and still its list alone, a short window having no room for both", async () => {
    const { tree, services } = shellAt("/manage", "manage");
    const mounted = await mount(tree);
    expect(mounted.container.querySelector(".navigation__rail")).not.toBeNull();
    expect(mounted.container.querySelector("main .manage--alone")).not.toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "manage" });
    mounted.unmount();
  });
});

describe("Manage on a television (D722 §9, §11)", () => {
  onTelevision({ vi, beforeEach, afterEach });

  it("is no page: an admin's page typed there opens as it is, and Manage's own address opens the first", async () => {
    const typed = await mount(shellAt("/system", "system").tree);
    expect(typed.container.querySelector(".manage")).toBeNull();
    expect(typed.container.querySelector("main .screen")).not.toBeNull();
    expect(typed.container.querySelector('a[href="/manage"]')).toBeNull();
    typed.unmount();
    const { tree, services } = shellAt("/manage", "manage");
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "identify" });
    mounted.unmount();
  });
});
