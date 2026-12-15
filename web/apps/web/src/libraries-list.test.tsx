// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, useState, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "./app-shell.tsx";
import { dragStartsPastPx, fingerTakesAfterMs } from "./libraries-list-input.ts";
import type { LibraryOrder } from "./navigation-places.ts";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { buttonNamed, click, fire, mount, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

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

/** How tall a row of the list stands in these tests, in px, and where the first one's top is. */
const rowHeight = 40;
const listTop = 100;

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
    withServices(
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

/** The rail's favorites, by name, in its order. */
function railFavorites(mounted: Mounted): string[] {
  const links = mounted.container.querySelectorAll('.navigation__rail a[href^="/browse?library="]');
  return Array.from(links, (link) => link.textContent);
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

/** The height on the screen of the middle of the list's entry at index, as these tests lay it out. */
function middleOfEntry(index: number): number {
  return listTop + index * rowHeight + rowHeight / 2;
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

/** A pointer's event of type at height y, from a mouse or a finger. */
function pointer(type: string, y: number, pointerType: "mouse" | "touch" = "mouse"): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    isPrimary: true,
    button: 0,
    pointerId: 1,
    pointerType,
    clientX: 150,
    clientY: y,
  });
}

/** Presses key where focus is. */
async function press(key: string): Promise<void> {
  await fire(
    document.activeElement,
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
}

/**
 * Closes the row's menu that is open, as Escape does in a browser: the menu is a modal dialog, so
 * the browser sends it a cancel, and its keydown goes no further than the dialog (modal-layer.ts).
 */
async function closeRowMenu(): Promise<void> {
  await fire(document.querySelector("dialog[open]"), new Event("cancel", { cancelable: true }));
}

/** Chooses the action named label in the menu of the row named name. */
async function chooseAction(mounted: Mounted, name: string, label: string): Promise<void> {
  const row = rowLink(mounted, name).closest("li");
  await click(buttonNamed(row ?? mounted.container, `Move ${name}`));
  const options = Array.from(row?.querySelectorAll<HTMLElement>(".list-box li > *") ?? []);
  await click(options.find((option) => option.textContent === label));
}

/** The names of the actions the menu of the row named name offers. */
async function actionsOf(mounted: Mounted, name: string): Promise<string[]> {
  const row = rowLink(mounted, name).closest("li");
  await click(buttonNamed(row ?? mounted.container, `Move ${name}`));
  const options = Array.from(row?.querySelectorAll<HTMLElement>(".list-box li > *") ?? []);
  const names = options.map((option) => option.textContent);
  await closeRowMenu();
  return names;
}

beforeEach(() => {
  // The test's page lays nothing out, so each entry of the list is given its place: one under the
  // other in the order drawn, rowHeight apiece.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function placed(
    this: Element,
  ) {
    const entry = this.closest(".libraries-list__rows > li");
    const siblings = Array.from(entry?.parentElement?.children ?? []);
    const index = entry === null ? 0 : siblings.indexOf(entry);
    return new DOMRect(60, listTop + index * rowHeight, 280, rowHeight);
  });
});

afterEach(() => {
  vi.useRealTimers();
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
    // Focus opens on the library the person is in; the page is out of reach and the rail is not.
    expect(document.activeElement).toBe(here);
    expect(mounted.container.querySelector("main")?.hasAttribute("inert")).toBe(true);
    expect(mounted.container.querySelector(".navigation__rail")?.hasAttribute("inert")).toBe(false);
    expect(list.textContent).toContain(
      "Drag to reorder. Drag across the line to add to or remove from the menu.",
    );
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

  it("closes at Left from a row's link, focus back on Libraries, and not from a row's menu button", async () => {
    const { mounted } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    const row = rowLink(mounted, "Films").closest("li");
    buttonNamed(row ?? mounted.container, "Move Films")?.focus();
    await press("ArrowLeft");
    expect(openList(mounted)).toBeDefined();
    rowLink(mounted, "Films").focus();
    await press("ArrowLeft");
    expect(openList(mounted)).toBeUndefined();
    expect(document.activeElement).toBe(buttonNamed(mounted.container, "Libraries"));
    mounted.unmount();
  });

  it("goes straight to the one library of a person who reaches one, with no list", async () => {
    const services = testServices("token", "/");
    const shell = { libraries: libraries.slice(0, 1) } as unknown as ShellBody;
    const mounted = await mount(
      withServices(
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

describe("moving a library in the list by a pointer (D722 §5)", () => {
  it("drags a row by a mouse, shown as it goes and in the rail at once, and writes the order where it is dropped", async () => {
    const { mounted, services, written } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    // Entries: Series 0, Films 1, the line 2, Documentaries 3, Concerts 4.
    await fire(rowLink(mounted, "Concerts"), pointer("pointerdown", middleOfEntry(4)));
    await fire(document.body, pointer("pointermove", middleOfEntry(4) - dragStartsPastPx));
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    // Over the upper half of Films: after Series alone, above the line.
    await fire(document.body, pointer("pointermove", middleOfEntry(1) - 5));
    expect(listDrawn(mounted)).toBe("Series [Concerts] Films | Documentaries");
    expect(railFavorites(mounted)).toEqual(["Series", "Concerts", "Films"]);
    expect(written).toEqual([]);
    // The release's click, which a browser sends in the release's own task, is the drop's and no
    // choice of the library.
    await act(async () => {
      window.dispatchEvent(pointer("pointerup", middleOfEntry(1) - 5));
      rowLink(mounted, "Concerts").click();
      await Promise.resolve();
    });
    expect(written).toEqual([{ libraryIds: [2, 4, 1, 3], favoriteCount: 3 }]);
    expect(listDrawn(mounted)).toBe("Series Concerts Films | Documentaries");
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(openList(mounted)).toBeDefined();
    mounted.unmount();
  });

  it("puts a row on the side of the line the pointer is on, where it is dropped at the line", async () => {
    const { mounted, written } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    await fire(rowLink(mounted, "Concerts"), pointer("pointerdown", middleOfEntry(4)));
    // Below Documentaries nothing; just under the line: after the two favorites, below the line.
    await fire(document.body, pointer("pointermove", middleOfEntry(2) + 5));
    expect(listDrawn(mounted)).toBe("Series Films | [Concerts] Documentaries");
    // Just over it: the same place, a favorite.
    await fire(document.body, pointer("pointermove", middleOfEntry(2) - 5));
    expect(listDrawn(mounted)).toBe("Series Films [Concerts] | Documentaries");
    await fire(document.body, pointer("pointerup", middleOfEntry(2) - 5));
    expect(written).toEqual([{ libraryIds: [2, 1, 4, 3], favoriteCount: 3 }]);
    mounted.unmount();
  });

  it("leaves a press that does not travel as the link's own click, and writes nothing for a row dropped where it was", async () => {
    const { mounted, services, written } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    await fire(rowLink(mounted, "Concerts"), pointer("pointerdown", middleOfEntry(4)));
    await fire(document.body, pointer("pointerup", middleOfEntry(4)));
    await click(rowLink(mounted, "Concerts"));
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 4 });
    await openTheList(mounted);
    await fire(rowLink(mounted, "Films"), pointer("pointerdown", middleOfEntry(1)));
    await fire(document.body, pointer("pointermove", middleOfEntry(1) + dragStartsPastPx + 2));
    expect(listDrawn(mounted)).toBe("Series [Films] | Documentaries Concerts");
    await fire(document.body, pointer("pointerup", middleOfEntry(1) + dragStartsPastPx + 2));
    expect(written).toEqual([]);
    mounted.unmount();
  });

  it("carries a row a finger has pressed and held, and scrolls for one that travels first", async () => {
    const { mounted, written } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    // With the timers the test's, nothing waits on the page's own settling (test-dom.tsx's fire).
    const fireNow = async (target: EventTarget, event: Event): Promise<void> => {
      await act(async () => {
        target.dispatchEvent(event);
        await Promise.resolve();
      });
    };
    const hold = async (ms: number): Promise<void> => {
      await act(async () => {
        vi.advanceTimersByTime(ms);
        await Promise.resolve();
      });
    };
    const finger = (type: string, y: number): PointerEvent => pointer(type, y, "touch");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      // A finger that travels before it has held is scrolling the list: the row stays.
      await fireNow(rowLink(mounted, "Series"), finger("pointerdown", middleOfEntry(0)));
      await hold(fingerTakesAfterMs - 1);
      await fireNow(window, finger("pointermove", middleOfEntry(3)));
      await hold(fingerTakesAfterMs);
      expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
      await fireNow(window, finger("pointerup", middleOfEntry(3)));
      // One that rests takes the row, which then follows it.
      await fireNow(rowLink(mounted, "Series"), finger("pointerdown", middleOfEntry(0)));
      await hold(fingerTakesAfterMs - 1);
      expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
      await hold(1);
      expect(listDrawn(mounted)).toBe("[Series] Films | Documentaries Concerts");
      const scroll = new Event("touchmove", { bubbles: true, cancelable: true });
      await fireNow(rowLink(mounted, "Series"), scroll);
      expect(scroll.defaultPrevented).toBe(true);
      const pressedLink = rowLink(mounted, "Series");
      await fireNow(window, finger("pointermove", middleOfEntry(4) + 5));
      expect(listDrawn(mounted)).toBe("Films | Documentaries Concerts [Series]");
      // Across the line the row is the element the finger pressed, still in the list: a touch tells
      // its moves to the element it began on, and one gone from the page no longer reaches the
      // list, so the browser scrolls and takes the gesture back (a Pixel's Chrome, 2026-12-15).
      expect(rowLink(mounted, "Series")).toBe(pressedLink);
      const scrollAcross = new Event("touchmove", { bubbles: true, cancelable: true });
      await fireNow(pressedLink, scrollAcross);
      expect(scrollAcross.defaultPrevented).toBe(true);
      await fireNow(window, finger("pointerup", middleOfEntry(4) + 5));
      await hold(1);
    } finally {
      vi.useRealTimers();
    }
    expect(written).toEqual([{ libraryIds: [1, 3, 4, 2], favoriteCount: 1 }]);
    mounted.unmount();
  });

  it("puts a carried row back where it was at a gesture the browser takes back, and at Escape", async () => {
    const { mounted, written } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    await fire(rowLink(mounted, "Concerts"), pointer("pointerdown", middleOfEntry(4)));
    await fire(document.body, pointer("pointermove", middleOfEntry(0) - 5));
    expect(listDrawn(mounted)).toBe("[Concerts] Series Films | Documentaries");
    await fire(document.body, pointer("pointercancel", middleOfEntry(0)));
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    await fire(rowLink(mounted, "Concerts"), pointer("pointerdown", middleOfEntry(4)));
    await fire(document.body, pointer("pointermove", middleOfEntry(0) - 5));
    await press("Escape");
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    expect(openList(mounted)).toBeDefined();
    expect(written).toEqual([]);
    mounted.unmount();
  });
});

describe("moving a library in the list without a pointer (D722 §5)", () => {
  it("hands a row to the arrow keys at its menu's Move: they step it, across the line as a step, and Enter drops it", async () => {
    const { mounted, written } = await shellAt("/browse?library=1");
    const list = await openTheList(mounted);
    await chooseAction(mounted, "Documentaries", "Move");
    expect(listDrawn(mounted)).toBe("Series Films | [Documentaries] Concerts");
    expect(document.activeElement).toBe(rowLink(mounted, "Documentaries"));
    expect(list.textContent).toContain("Up and Down move it. OK drops it, Back puts it back.");
    await press("ArrowUp");
    expect(listDrawn(mounted)).toBe("Series Films [Documentaries] | Concerts");
    await press("ArrowUp");
    expect(listDrawn(mounted)).toBe("Series [Documentaries] Films | Concerts");
    expect(document.activeElement).toBe(rowLink(mounted, "Documentaries"));
    expect(railFavorites(mounted)).toEqual(["Series", "Documentaries", "Films"]);
    expect(written).toEqual([]);
    await press("Enter");
    expect(written).toEqual([{ libraryIds: [2, 3, 1, 4], favoriteCount: 3 }]);
    expect(listDrawn(mounted)).toBe("Series Documentaries Films | Concerts");
    expect(openList(mounted)).toBeDefined();
    mounted.unmount();
  });

  it("puts a row the keys moved back where it was at Escape, the list still open", async () => {
    const { mounted, written } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    await chooseAction(mounted, "Series", "Move");
    await press("ArrowDown");
    await press("ArrowDown");
    expect(listDrawn(mounted)).toBe("Films | [Series] Documentaries Concerts");
    await press("Escape");
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    expect(openList(mounted)).toBeDefined();
    expect(written).toEqual([]);
    mounted.unmount();
  });

  it("moves a row by its menu's named actions, each written at once, and offers no step a row has no room for", async () => {
    const { mounted, written } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    expect(await actionsOf(mounted, "Series")).toEqual([
      "Move",
      "Move down",
      "Remove from favorites",
    ]);
    expect(await actionsOf(mounted, "Concerts")).toEqual(["Move", "Move up", "Add to favorites"]);
    await chooseAction(mounted, "Concerts", "Add to favorites");
    expect(listDrawn(mounted)).toBe("Series Films Concerts | Documentaries");
    await chooseAction(mounted, "Series", "Remove from favorites");
    expect(listDrawn(mounted)).toBe("Films Concerts | Series Documentaries");
    await chooseAction(mounted, "Concerts", "Move up");
    expect(listDrawn(mounted)).toBe("Concerts Films | Series Documentaries");
    await chooseAction(mounted, "Films", "Move down");
    expect(listDrawn(mounted)).toBe("Concerts | Films Series Documentaries");
    expect(written).toEqual([
      { libraryIds: [2, 1, 4, 3], favoriteCount: 3 },
      { libraryIds: [1, 4, 2, 3], favoriteCount: 2 },
      { libraryIds: [4, 1, 2, 3], favoriteCount: 2 },
      { libraryIds: [4, 1, 2, 3], favoriteCount: 1 },
    ]);
    expect(railFavorites(mounted)).toEqual(["Concerts"]);
    mounted.unmount();
  });

  it("opens a row's menu at a mouse's secondary button and at the Menu key, and not at a finger's long press", async () => {
    const { mounted } = await shellAt("/browse?library=1");
    await openTheList(mounted);
    const films = rowLink(mounted, "Films");
    const more = buttonNamed(films.closest("li") ?? mounted.container, "Move Films");
    const asked = (): MouseEvent =>
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    const byMouse = asked();
    await fire(films, pointer("pointerdown", middleOfEntry(1)));
    await fire(document.body, pointer("pointerup", middleOfEntry(1)));
    await fire(films, byMouse);
    expect([byMouse.defaultPrevented, more?.getAttribute("aria-expanded")]).toEqual([true, "true"]);
    await closeRowMenu();
    expect(more?.getAttribute("aria-expanded")).toBe("false");
    await fire(films, new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true }));
    expect(more?.getAttribute("aria-expanded")).toBe("true");
    await closeRowMenu();
    const byFinger = asked();
    await fire(films, pointer("pointerdown", middleOfEntry(1), "touch"));
    await fire(films, byFinger);
    expect([byFinger.defaultPrevented, more?.getAttribute("aria-expanded")]).toEqual([
      true,
      "false",
    ]);
    mounted.unmount();
  });
});

describe("a change to the order the server refuses (D722 §5)", () => {
  it("puts the library back where it was, and says the order was not kept", async () => {
    const { mounted, written } = await shellAt("/browse?library=1", "refuses");
    const list = await openTheList(mounted);
    expect(list.querySelector('[role="alert"]')).toBeNull();
    await chooseAction(mounted, "Concerts", "Add to favorites");
    expect(written).toEqual([{ libraryIds: [2, 1, 4, 3], favoriteCount: 3 }]);
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    expect(railFavorites(mounted)).toEqual(["Series", "Films"]);
    expect(list.querySelector('[role="alert"]')?.textContent).toContain("The order was not kept.");
    mounted.unmount();
  });
});
