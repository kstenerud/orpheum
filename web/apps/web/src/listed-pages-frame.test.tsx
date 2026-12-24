// SPDX-License-Identifier: MPL-2.0

// @vitest-environment happy-dom
/**
 * Admin as a page (listed-pages-frame.tsx, D722 §9): the list of an admin's pages beside the one chosen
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
  given: Partial<AppShellProps> & { readonly read?: Partial<ShellBody> } = {},
): { readonly tree: JSX.Element; readonly services: ReturnType<typeof testServices> } {
  const { read, ...props } = given;
  const services = testServices("token", path);
  const shell = {
    libraries: [],
    adminAccountOrigin: "https://account.example",
    ...read,
  } as unknown as ShellBody;
  const tree = withServices(
    <ShellReadContext value={{ state: "read", shell }}>
      <AppShell
        isAdmin={true}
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

/** Where the rows of Admin's list lead, in the list's order. */
function listed(mounted: Mounted): (string | null)[] {
  const rows = mounted.container.querySelectorAll(".listed-pages__list .listed-pages__row");
  return Array.from(rows, (row) => row.getAttribute("href"));
}

// What needs attention is the list's first row, and the page Server opens (the owner, 2026-12-16).
// Needs a match and Files with problems are beneath Libraries, not in the list (D832 §2).
const everyPage = [
  "/needs-attention",
  "/libraries",
  "/users",
  "/settings",
  "/jobs",
  "/system",
  "/network",
  "/update",
  "/developer",
];

describe("Admin in a window with room (D722 §9)", () => {
  it("says how many things need the admin on its first row, Needs attention, and nothing there while none does (the owner, 2026-12-16)", async () => {
    const pillOf = async (attentionCount: number): Promise<(string | null | undefined)[]> => {
      const mounted = await mount(shellAt("/system", "system", { read: { attentionCount } }).tree);
      const row = mounted.container.querySelector('.listed-pages__list a[href="/needs-attention"]');
      const said = [
        row?.querySelector(".listed-pages__pill--attention")?.textContent,
        row?.getAttribute("aria-label"),
      ];
      mounted.unmount();
      return said;
    };
    expect(await pillOf(4)).toEqual(["4", "Needs attention, 4 issues"]);
    expect(await pillOf(1)).toEqual(["1", "Needs attention, 1 issue"]);
    expect(await pillOf(0)).toEqual([undefined, null]);
  });

  it("names itself over two columns: the list of its pages in order, the one shown marked, and that page beside it", async () => {
    const mounted = await mount(shellAt("/system", "system").tree);
    const frame = mounted.container.querySelector("main .listed-pages--beside");
    expect(frame?.querySelector("p.listed-pages__name")?.textContent).toBe("Server");
    // The page keeps its own heading: Admin's name is no second one.
    expect(frame?.querySelector("h1")).toBeNull();
    expect(frame?.querySelector("nav.listed-pages__list")?.getAttribute("aria-label")).toBe(
      "Server",
    );
    expect(listed(mounted)).toEqual([...everyPage, "https://account.example"]);
    const current = mounted.container.querySelectorAll('.listed-pages__list [aria-current="page"]');
    expect(Array.from(current, (row) => row.getAttribute("href"))).toEqual(["/system"]);
    expect(current[0]?.classList.contains("listed-pages__row--current")).toBe(true);
    expect(
      frame?.querySelector(".listed-pages__columns > .listed-pages__page > .screen"),
    ).not.toBeNull();
    // One way up: no "‹ Admin" where the list stands beside the page.
    expect(mounted.container.querySelector(".up-trail")).toBeNull();
    mounted.unmount();
  });

  it("ends its list with the admin's account at the discovery, then the UI gallery for the developer audience", async () => {
    const mounted = await mount(
      shellAt("/ui-gallery", "ui-gallery", { showsDeveloperPages: true }).tree,
    );
    expect(listed(mounted).slice(-3)).toEqual([
      "/developer",
      "https://account.example",
      "/ui-gallery",
    ]);
    // The gallery is one of Admin's pages for whoever has Admin: framed, and marked.
    expect(
      mounted.container
        .querySelector('.listed-pages__list [aria-current="page"]')
        ?.getAttribute("href"),
    ).toBe("/ui-gallery");
    mounted.unmount();
  });

  it("opens its first page at its own address, in that address's place in the history", async () => {
    const { tree, services } = shellAt("/about", "admin");
    services.navigation.go({ screen: "admin" });
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "needs-attention" });
    // Back leaves Admin: its own address is no step of its own to come back to.
    expect(services.navigation.behind()).toEqual([{ screen: "about" }]);
    mounted.unmount();
  });

  it("keeps a page that is none of Admin's out of its frame", async () => {
    const mounted = await mount(shellAt("/browse?library=1", "browse").tree);
    expect(mounted.container.querySelector(".listed-pages")).toBeNull();
    expect(mounted.container.querySelector("main .screen")).not.toBeNull();
    mounted.unmount();
    // One of the person's own stands in their frame (D724 §4), which lists none of the admin's.
    const own = await mount(shellAt("/this-device", "this-device").tree);
    expect(own.container.querySelector(".listed-pages__name")?.textContent).toBe("You");
    expect(own.container.querySelector('.listed-pages__list a[href="/jobs"]')).toBeNull();
    own.unmount();
    // About is a page of its own, in no frame (the owner, 2026-12-16).
    const about = await mount(shellAt("/about", "about").tree);
    expect(about.container.querySelector(".listed-pages")).toBeNull();
    about.unmount();
  });

  it("leads to itself from the rail and the panel by one link, marked on any of its pages, its pages listed in neither", async () => {
    const mounted = await mount(shellAt("/libraries/1", "library").tree);
    const inRail = mounted.container.querySelector('.navigation__rail a[href="/admin"]');
    expect(inRail?.textContent).toBe("Server");
    expect(inRail?.getAttribute("aria-current")).toBe("page");
    const inPanel = mounted.container.querySelectorAll('.navigation__panel a[href="/admin"]');
    expect(inPanel).toHaveLength(1);
    expect(inPanel[0]?.getAttribute("aria-current")).toBe("page");
    // Its icon is the storage box with its status light, in the rail as in the panel.
    for (const link of [inRail, inPanel[0]]) {
      expect(link?.querySelector("svg path")?.getAttribute("d")).toContain("M7.5 15h.01");
    }
    expect(mounted.container.querySelector('.navigation a[href="/jobs"]')).toBeNull();
    expect(mounted.container.querySelector(".navigation dialog")).toBeNull();
    mounted.unmount();
    const away = await mount(shellAt("/about", "about").tree);
    expect(
      away.container
        .querySelector('.navigation__rail a[href="/admin"]')
        ?.hasAttribute("aria-current"),
    ).toBe(false);
    away.unmount();
  });

  it("tells an admin away from home where they administer in the list's place, at Admin's own address", async () => {
    const { tree, services } = shellAt("/admin", "admin", {
      isAdmin: false,
      administersFromHomeAt: "",
    });
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "admin" });
    expect(mounted.container.querySelector(".listed-pages__list")?.textContent).toContain(
      "You administer this server from home",
    );
    expect(listed(mounted)).toEqual([]);
    mounted.unmount();
  });

  it("sends whoever has no Admin on from its address, to the page the server answers for", async () => {
    const { tree, services } = shellAt("/admin", "admin", { isAdmin: false });
    const mounted = await mount(tree);
    expect(mounted.container.querySelector(".listed-pages")).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "needs-attention" });
    mounted.unmount();
  });
});

describe("Admin on a phone (D722 §9)", () => {
  atPhoneWidth({ vi, beforeEach, afterEach });

  it("is its list alone at its own address: its name the page's heading, each page a row with an arrow, and You marked, whose list holds it (R81)", async () => {
    const { tree, services } = shellAt("/admin", "admin");
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "admin" });
    const frame = mounted.container.querySelector("main .listed-pages--alone");
    expect(frame?.querySelector("h1.listed-pages__name")?.textContent).toBe("Server");
    expect(listed(mounted)).toEqual([...everyPage, "https://account.example"]);
    const arrows = mounted.container.querySelectorAll(
      ".listed-pages__list .listed-pages__row .listed-pages__row-arrow svg",
    );
    expect(arrows).toHaveLength(everyPage.length + 1);
    expect(mounted.container.querySelector('.listed-pages__list [aria-current="page"]')).toBeNull();
    expect(mounted.container.querySelector("main .screen")).toBeNull();
    expect(mounted.container.querySelector(".navigation__tab--current")?.getAttribute("href")).toBe(
      "/manage",
    );
    expect(mounted.container.querySelector('.navigation__tabs a[href="/admin"]')).toBeNull();
    mounted.unmount();
  });

  it("shows a page its list names whole, under a link up to Admin, and no list beside it, You marked (R81)", async () => {
    const mounted = await mount(shellAt("/system", "system").tree);
    expect(mounted.container.querySelector(".listed-pages__list")).toBeNull();
    const up = mounted.container.querySelector("main .up-trail a");
    expect(up?.textContent).toBe("‹ Server");
    expect(up?.getAttribute("href")).toBe("/admin");
    expect(
      up?.compareDocumentPosition(mounted.container.querySelector("main .screen") as Node),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(mounted.container.querySelector(".navigation__tab--current")?.getAttribute("href")).toBe(
      "/manage",
    );
    mounted.unmount();
  });

  it("leaves a page beneath one of its list's to that page's own trail: no second way up", async () => {
    for (const [path, screen] of [
      ["/libraries/1", "library"],
      ["/settings/advanced", "settings"],
    ] as const) {
      const mounted = await mount(shellAt(path, screen).tree);
      expect(mounted.container.querySelector("main .screen"), path).not.toBeNull();
      expect(mounted.container.querySelector("main .up-trail"), path).toBeNull();
      expect(mounted.container.querySelector(".listed-pages__list"), path).toBeNull();
      mounted.unmount();
    }
  });
});

describe("Admin on a phone on its side (D722 §9)", () => {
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
    const { tree, services } = shellAt("/admin", "admin");
    const mounted = await mount(tree);
    expect(mounted.container.querySelector(".navigation__rail")).not.toBeNull();
    expect(mounted.container.querySelector("main .listed-pages--alone")).not.toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "admin" });
    mounted.unmount();
  });
});

// The owner, 2026-12-16: a television shows "the same things the other devices do".
describe("Server and You on a television", () => {
  onTelevision({ vi, beforeEach, afterEach });

  it("frames an admin's page in Server's list and a person's own in You's, as a rail does", async () => {
    const admins = await mount(shellAt("/system", "system").tree);
    expect(admins.container.querySelector("main .listed-pages__name")?.textContent).toBe("Server");
    expect(admins.container.querySelector('.navigation__rail a[href="/admin"]')).not.toBeNull();
    admins.unmount();
    const own = await mount(shellAt("/this-device", "this-device").tree);
    expect(own.container.querySelector("main .listed-pages__name")?.textContent).toBe("You");
    own.unmount();
  });

  it("opens the first page at Server's own address", async () => {
    const { tree, services } = shellAt("/admin", "admin");
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "needs-attention" });
    mounted.unmount();
  });
});

// D725 §1: Manage, the person's own pages, has /manage; it opens their first page where the list
// has room beside a page, in the address's place in the history, and is the list alone on a phone.
describe("Manage's own address (D725 §1)", () => {
  it("opens the person's first page in their frame on a rail, Back leaving it", async () => {
    const { tree, services } = shellAt("/about", "manage", { isAdmin: false });
    services.navigation.go({ screen: "manage" });
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "account" });
    expect(services.navigation.behind()).toEqual([{ screen: "about" }]);
    expect(mounted.container.querySelector("main .listed-pages__name")?.textContent).toBe("You");
    mounted.unmount();
  });

  it("is marked on the rail and in the panel at any of the person's own pages, an admin's too", async () => {
    const mounted = await mount(shellAt("/this-device", "this-device").tree);
    const inRail = mounted.container.querySelector('.navigation__rail a[href="/manage"]');
    expect([
      inRail?.querySelector(".navigation__name")?.textContent,
      inRail?.getAttribute("aria-current"),
    ]).toEqual(["You", "page"]);
    const inPanel = mounted.container.querySelectorAll('.navigation__panel a[href="/manage"]');
    expect(inPanel).toHaveLength(1);
    expect(inPanel[0]?.getAttribute("aria-current")).toBe("page");
    expect(
      mounted.container
        .querySelector('.navigation__rail a[href="/admin"]')
        ?.hasAttribute("aria-current"),
    ).toBe(false);
    mounted.unmount();
  });
});

describe("Manage's own address on a phone (D725 §1)", () => {
  atPhoneWidth({ vi, beforeEach, afterEach });

  it("is You's list alone: Server for an admin, the person's own pages, Switch user and About, the phone having no panel (R81, R82)", async () => {
    const { tree, services } = shellAt("/manage", "manage");
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "manage" });
    const frame = mounted.container.querySelector("main .listed-pages--alone");
    expect(frame?.querySelector("h1.listed-pages__name")?.textContent).toBe("You");
    // Report a problem is a button, which leads nowhere: it opens the report over the page.
    expect(listed(mounted)).toEqual([
      "/admin",
      "/account",
      "/this-device",
      "/your-libraries",
      null,
      "/switch-user",
      "/about",
    ]);
    expect(mounted.container.querySelector("main .screen")).toBeNull();
    mounted.unmount();
  });

  it("shows a page its list names whole, under a link up to You", async () => {
    const mounted = await mount(shellAt("/this-device", "this-device").tree);
    expect(mounted.container.querySelector(".listed-pages__list")).toBeNull();
    const up = mounted.container.querySelector("main .up-trail a");
    expect([up?.textContent, up?.getAttribute("href")]).toEqual(["‹ You", "/manage"]);
    mounted.unmount();
  });
});

describe("Manage's own address on a television (D725 §1)", () => {
  onTelevision({ vi, beforeEach, afterEach });

  it("opens the person's first page", async () => {
    const { tree, services } = shellAt("/manage", "manage");
    const mounted = await mount(tree);
    expect(services.navigation.route()).toEqual({ screen: "account" });
    mounted.unmount();
  });
});
