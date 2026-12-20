// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { useState, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "./app-shell.tsx";
import type { LibraryOrder } from "./navigation-places.ts";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { buttonNamed, click, fire, mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";

const ignore = (): void => undefined;

/** Four libraries the person reaches, each with how many titles it holds, as a server before D723 §5 sent it. */
const libraries = [
  { id: 1, name: "Films", kind: "film", titleCount: 120 },
  { id: 2, name: "Series", kind: "series", titleCount: 31 },
  { id: 3, name: "Documentaries", kind: "film", titleCount: 8 },
  { id: 4, name: "Concerts", kind: "film", titleCount: 2 },
];

/** The person's order as each test begins: Series and Films the favorites. */
const orderAtStart: LibraryOrder = { libraryIds: [2, 1, 3, 4], favoriteCount: 2 };

/** What the server does with a write: keeps it, or refuses it. */
type Server = "keeps" | "refuses";

/**
 * A shell whose server is this component: it holds the person's order, and a write either becomes
 * the order the shell is next told, or is refused. Each write is told to `written`.
 */
function ShellWithServer(props: {
  readonly server: Server;
  readonly written: (order: LibraryOrder) => void;
}): JSX.Element {
  const [order, setOrder] = useState(orderAtStart);
  return (
    <AppShell
      isAdmin={false}
      canHostWatchTogether={false}
      currentScreen="browse"
      onSignOut={ignore}
      signedInAs={{ name: "partner", deviceName: undefined }}
      realm="lakehouse"
      libraryOrder={order}
      onLibraryOrderChange={(next) => {
        props.written(next);
        if (props.server === "refuses") {
          return Promise.reject(new Error("refused"));
        }
        setOrder(next);
        return Promise.resolve();
      }}
    >
      <p>screen</p>
    </AppShell>
  );
}

/** The shell at path, mounted, with what its server was written. */
async function shellAt(
  path: string,
  server: Server = "keeps",
): Promise<{
  readonly mounted: Mounted;
  readonly services: ReturnType<typeof testServices>;
  readonly written: LibraryOrder[];
}> {
  const services = testServices("token", path);
  const written: LibraryOrder[] = [];
  const shell = { libraries } as unknown as ShellBody;
  const mounted = await mount(
    withInputLayer(
      <ShellReadContext value={{ state: "read", shell }}>
        <ShellWithServer
          server={server}
          written={(order) => {
            written.push(order);
          }}
        />
      </ShellReadContext>,
      services,
    ),
  );
  return { mounted, services, written };
}

/** The open list, or undefined while it is closed. */
function openList(mounted: Mounted): HTMLElement | undefined {
  const list = mounted.container.querySelector<HTMLElement>(".libraries-list");
  return list?.hidden === false ? list : undefined;
}

/** The list's rows and its line, in the order drawn. */
function entries(mounted: Mounted): HTMLElement[] {
  return Array.from(mounted.container.querySelectorAll<HTMLElement>(".libraries-list__rows > li"));
}

/** The list as a person reads it down: each library's name, "|" where the line is. */
function listDrawn(mounted: Mounted): string {
  return entries(mounted)
    .map((entry) => {
      if (entry.classList.contains("libraries-list__line")) {
        return "|";
      }
      const name = entry.querySelector(".navigation__row-name")?.textContent ?? "";
      const isMoving = entry.classList.contains("libraries-list__row--moving");
      return isMoving ? `[${name}]` : name;
    })
    .join(" ");
}

/** The link of the row named name. */
function rowLink(mounted: Mounted, name: string): HTMLElement {
  const link = entries(mounted)
    .find((entry) => entry.querySelector(".navigation__row-name")?.textContent === name)
    ?.querySelector<HTMLElement>("a");
  if (link === undefined || link === null) {
    throw new Error(`the list has no row named ${name}`);
  }
  return link;
}

/** Opens the list at the rail's Libraries. */
async function openTheList(mounted: Mounted): Promise<HTMLElement> {
  await click(buttonNamed(mounted.container, "Libraries"));
  const list = openList(mounted);
  if (list === undefined) {
    throw new Error("the list did not open");
  }
  return list;
}

/** Presses key where focus is. */
async function press(key: string): Promise<void> {
  await fire(
    document.activeElement,
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the list of a person's libraries (D722 §5)", () => {
  it("opens beside the rail at Libraries: every library by its name and no count of its titles, the favorites above the line, the one the person is in marked", async () => {
    const { mounted } = await shellAt("/browse?library=3");
    expect(openList(mounted)).toBeUndefined();
    const libraries = buttonNamed(mounted.container, "Libraries");
    expect(libraries?.getAttribute("aria-expanded")).toBe("false");
    const list = await openTheList(mounted);
    expect(libraries?.getAttribute("aria-expanded")).toBe("true");
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    expect(list.textContent).toContain("Only in this list");
    expect(rowLink(mounted, "Films").textContent).toBe("Films");
    const here = list.querySelector('a[aria-current="page"]');
    expect(here?.getAttribute("href")).toBe("/browse?library=3");
    // Focus opens on the library the person is in; the page and the rail are out of reach, as a
    // television's (the audit of the forms' differences, N4).
    expect(document.activeElement).toBe(here);
    expect(mounted.container.querySelector("main")?.hasAttribute("inert")).toBe(true);
    expect(mounted.container.querySelector(".navigation__rail")?.hasAttribute("inert")).toBe(true);
    mounted.unmount();
  });

  it("goes to the library chosen, and closes", async () => {
    const { mounted, services } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    await click(rowLink(mounted, "Concerts"));
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 4 });
    expect(openList(mounted)).toBeUndefined();
    mounted.unmount();
  });

  it("closes at Libraries again, at a press outside it and at Escape, focus back on Libraries", async () => {
    const { mounted } = await shellAt("/browse?library=1");
    const libraries = buttonNamed(mounted.container, "Libraries");
    const isClosedWithFocusBack = (): boolean =>
      openList(mounted) === undefined &&
      document.activeElement === libraries &&
      mounted.container.querySelector("main")?.hasAttribute("inert") === false;
    await openTheList(mounted);
    await click(libraries);
    expect(isClosedWithFocusBack()).toBe(true);
    await openTheList(mounted);
    await click(mounted.container.querySelector(".libraries-list__backdrop"));
    expect(isClosedWithFocusBack()).toBe(true);
    await openTheList(mounted);
    await press("Escape");
    expect(isClosedWithFocusBack()).toBe(true);
    mounted.unmount();
  });

  it("closes at Left from a row's link, focus back on Libraries", async () => {
    const { mounted } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    rowLink(mounted, "Films").focus();
    await press("ArrowLeft");
    expect(openList(mounted)).toBeUndefined();
    expect(document.activeElement).toBe(buttonNamed(mounted.container, "Libraries"));
    mounted.unmount();
  });

  it("changes nothing itself: no row moves, and nothing tells how to move one (the owner, 2026-12-15)", async () => {
    const { mounted, written } = await shellAt("/browse?library=1");
    const list = await openTheList(mounted);
    expect(buttonNamed(list, "Move Films")).toBeUndefined();
    expect(list.querySelector('[role="switch"]')).toBeNull();
    expect(list.textContent).not.toContain("Drag to reorder.");
    const films = rowLink(mounted, "Films");
    await fire(films, new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    await fire(films, new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true }));
    expect(list.querySelector("dialog[open]")).toBeNull();
    expect(written).toEqual([]);
    mounted.unmount();
  });

  it("leads at Edit to Your libraries, and closes", async () => {
    const { mounted, services } = await shellAt("/browse?library=1");
    const list = await openTheList(mounted);
    const edit = list.querySelector<HTMLElement>('a[aria-label="Edit your libraries"]');
    expect([edit?.textContent, edit?.getAttribute("href")]).toEqual(["Edit", "/your-libraries"]);
    await click(edit);
    expect(services.navigation.route()).toEqual({ screen: "your-libraries" });
    expect(openList(mounted)).toBeUndefined();
    mounted.unmount();
  });

  it("goes straight to the one library of a person who reaches one, with no list", async () => {
    const services = testServices("token", "/");
    const shell = { libraries: libraries.slice(0, 1) } as unknown as ShellBody;
    const mounted = await mount(
      withInputLayer(
        <ShellReadContext value={{ state: "read", shell }}>
          <ShellWithServer server="keeps" written={ignore} />
        </ShellReadContext>,
        services,
      ),
    );
    expect(buttonNamed(mounted.container, "Libraries")).toBeUndefined();
    const toTheLibrary = mounted.container.querySelectorAll(
      '.navigation__rail a[href="/browse?library=1"]',
    );
    // Its favorite's own place, then Libraries, which goes to the same page.
    expect(Array.from(toTheLibrary, (link) => link.textContent)).toEqual(["Films", "Libraries"]);
    mounted.unmount();
  });
});
