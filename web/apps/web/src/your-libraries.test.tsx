// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, useState, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "./app-shell.tsx";
import { dragStartsPastPx, fingerTakesAfterMs } from "./library-order-input.ts";
import type { LibraryOrder } from "./navigation-places.ts";
import { parseRoute, routeHref } from "./router.ts";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { MeContext, type Me } from "./signed-in-me.ts";
import { buttonNamed, click, fire, mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";
import { YourLibraries } from "./your-libraries.tsx";

const ignore = (): void => undefined;

/** Four libraries the person reaches. */
const libraries = [
  { id: 1, name: "Films", kind: "film", titleCount: 120 },
  { id: 2, name: "Series", kind: "series", titleCount: 31 },
  { id: 3, name: "Documentaries", kind: "film", titleCount: 8 },
  { id: 4, name: "Concerts", kind: "other", titleCount: 2 },
];

/** The person's order as each test begins: Series and Films the favorites. */
const orderAtStart: LibraryOrder = { libraryIds: [2, 1, 3, 4], favoriteCount: 2 };

/** Who is signed in: Documentaries (3) left out of Home (D366 §5). */
const signedIn: Me = {
  id: 1,
  name: "partner",
  role: "user",
  isAdmin: false,
  rights: ["browse", "signOut"],
  canManageAccount: true,
  canHostWatchTogether: false,
  canLinkTrakt: false,
  hasNoLibrary: false,
  preferences: {
    isDialogueBoostOn: false,
    limitedNetworkCapKbps: 1296,
    isAutoplayOn: true,
    soundRangeMode: "full" as const,
    leftOutOfHomeLibraryIds: [3],
    libraryOrder: { libraryIds: [2, 1, 3, 4], favoriteCount: 2 },
  },
};

/** How tall a row of the list stands in these tests, in px, and where the first one's top is. */
const rowHeight = 40;
const listTop = 100;

/** What the server does with a write of the order: keeps it, or refuses it. */
type Server = "keeps" | "refuses";

/**
 * A shell at Your libraries whose server is this component: it holds the person's order, and a
 * write either becomes the order the shell is next told, or is refused. Each write is told to
 * `written`.
 */
function ShellWithServer(props: {
  readonly server: Server;
  readonly written: (order: LibraryOrder) => void;
}): JSX.Element {
  const [order, setOrder] = useState(orderAtStart);
  return (
    <AppShell
      isAdmin={false}
      currentScreen="your-libraries"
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
      <YourLibraries />
    </AppShell>
  );
}

/** The page in its shell, mounted, with the orders written and the choices put. */
async function pageShown(server: Server = "keeps"): Promise<{
  readonly mounted: Mounted;
  readonly services: ReturnType<typeof testServices>;
  readonly written: LibraryOrder[];
  readonly put: unknown[];
}> {
  const written: LibraryOrder[] = [];
  const put: unknown[] = [];
  const services = testServices("token", "/your-libraries", async (request) => {
    if (request.method === "PUT" && new URL(request.url).pathname.endsWith("/me/preferences")) {
      put.push(await request.json());
      return new Response(null, { status: 204 });
    }
    throw new Error(`this test's server answers nothing else: ${request.method} ${request.url}`);
  });
  const shell = { libraries } as unknown as ShellBody;
  const me = { state: "loaded", value: signedIn } as const;
  const mounted = await mount(
    withInputLayer(
      <MeContext value={{ me, readMeAgain: ignore, keepMe: ignore }}>
        <ShellReadContext value={{ state: "read", shell }}>
          <ShellWithServer
            server={server}
            written={(order) => {
              written.push(order);
            }}
          />
        </ShellReadContext>
      </MeContext>,
      services,
    ),
  );
  return { mounted, services, written, put };
}

/** The line over the favorites, which says what they are and is no place a row goes. */
const headLine = ".libraries-list__head-line";

/** The page's rows and the line between them, in the order drawn. */
function entries(mounted: Mounted): HTMLElement[] {
  return Array.from(
    mounted.container.querySelectorAll<HTMLElement>(
      `.your-libraries .libraries-list__rows > li:not(${headLine})`,
    ),
  );
}

/** The page as a person reads it down: each library's name, "|" where the line is. */
function listDrawn(mounted: Mounted): string {
  return entries(mounted)
    .map((entry) => {
      if (entry.classList.contains("libraries-list__line")) {
        return "|";
      }
      const name = entry.querySelector(".your-libraries__name")?.textContent ?? "";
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

/** The row named name. */
function row(mounted: Mounted, name: string): HTMLElement {
  const found = entries(mounted).find(
    (entry) => entry.querySelector(".your-libraries__name")?.textContent === name,
  );
  if (found === undefined) {
    throw new Error(`the page has no row named ${name}`);
  }
  return found;
}

/** The link of the row named name. */
function rowLink(mounted: Mounted, name: string): HTMLElement {
  const link = row(mounted, name).querySelector<HTMLElement>("a");
  if (link === null) {
    throw new Error(`the row ${name} has no link`);
  }
  return link;
}

/** The height on the screen of the middle of the list's entry at index, as these tests lay it out. */
function middleOfEntry(index: number): number {
  return listTop + index * rowHeight + rowHeight / 2;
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

/**
 * Chooses the action named label in the menu of the row named name, once the menu shows it: read at
 * once, a loaded machine's menu had not drawn its options yet (check-pr-time-2026-12-18.md §3, item 5).
 */
async function chooseAction(mounted: Mounted, name: string, label: string): Promise<void> {
  const shown = row(mounted, name);
  await click(buttonNamed(shown, `Move ${name}`));
  const option = (): HTMLElement | undefined =>
    Array.from(shown.querySelectorAll<HTMLElement>(".list-box li > *")).find(
      (each) => each.textContent === label,
    );
  await settleUntil(() => option() !== undefined);
  await click(option());
}

/** The names of the actions the menu of the row named name offers. */
async function actionsOf(mounted: Mounted, name: string): Promise<string[]> {
  const shown = row(mounted, name);
  await click(buttonNamed(shown, `Move ${name}`));
  const options = Array.from(shown.querySelectorAll<HTMLElement>(".list-box li > *"));
  const names = options.map((option) => option.textContent);
  await closeRowMenu();
  return names;
}

beforeEach(() => {
  // The test's page lays nothing out, so each entry of the list is given its place: one under the
  // other in the order drawn, rowHeight apiece, the line over the favorites above the first.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function placed(
    this: Element,
  ) {
    const entry = this.closest(".libraries-list__rows > li");
    const siblings = Array.from(entry?.parentElement?.children ?? []).filter(
      (sibling) => !sibling.matches(headLine),
    );
    const index = entry === null ? 0 : siblings.indexOf(entry);
    return new DOMRect(60, listTop + index * rowHeight, 280, rowHeight);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Your libraries (the owner, 2026-12-15)", () => {
  it("is at /your-libraries", () => {
    expect(parseRoute("/your-libraries", "")).toEqual({ screen: "your-libraries" });
    expect(routeHref({ screen: "your-libraries" })).toBe("/your-libraries");
  });

  it("shows every library by its name and its kind in words, the favorites above the line, each leading to the library", async () => {
    const { mounted, services } = await pageShown();
    expect(mounted.container.querySelector("h1")?.textContent).toBe("Library order");
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    // Two lines say what each part is, the first over the favorites (the owner, 2026-12-16).
    const page = mounted.container.querySelector(".your-libraries");
    expect(
      page?.querySelector(`.libraries-list__rows > ${headLine}:first-child`)?.textContent,
    ).toBe("Show in side bar");
    expect(page?.querySelector(".libraries-list__line")?.textContent).toBe("Only in libraries");
    expect(mounted.container.querySelector("main")?.textContent).toContain("Drag to reorder");
    const kinds = ["Series", "Films", "Documentaries", "Concerts"].map(
      (name) => row(mounted, name).querySelector(".your-libraries__kind")?.textContent,
    );
    expect(kinds).toEqual(["Series", "Films", "Films", "Other videos"]);
    // The one sentence says it: the longer one under it is gone (the owner, 2026-12-16).
    expect(mounted.container.textContent).not.toContain("Drag across the line");
    await click(rowLink(mounted, "Concerts"));
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 4 });
    mounted.unmount();
  });

  it("shows each library on Home or not by the person's own choice, and changes it at once", async () => {
    const { mounted, put } = await pageShown();
    const switchOf = (name: string): HTMLElement | undefined =>
      buttonNamed(row(mounted, name), "Show on Home");
    expect(
      ["Films", "Documentaries"].map((name) => switchOf(name)?.getAttribute("aria-checked")),
    ).toEqual(["true", "false"]);
    await click(switchOf("Films"));
    await settleUntil(() => put.length > 0);
    expect(put).toEqual([{ leftOutOfHomeLibraryIds: [3, 1] }]);
    await click(switchOf("Documentaries"));
    await settleUntil(() => put.length > 1);
    expect(put[1]).toEqual({ leftOutOfHomeLibraryIds: [] });
    mounted.unmount();
  });
});

describe("moving a library on Your libraries by a pointer (D722 §5)", () => {
  it("drags a row by a mouse, shown as it goes and in the rail at once, and writes the order where it is dropped", async () => {
    const { mounted, services, written } = await pageShown();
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
    expect(services.navigation.route()).toEqual({ screen: "your-libraries" });
    expect(mounted.container.querySelector("h1")?.textContent).toBe("Library order");
    mounted.unmount();
  });

  it("puts a row on the side of the line the pointer is on, where it is dropped at the line", async () => {
    const { mounted, written } = await pageShown();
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
    const { mounted, services, written } = await pageShown();
    await fire(rowLink(mounted, "Films"), pointer("pointerdown", middleOfEntry(1)));
    await fire(document.body, pointer("pointermove", middleOfEntry(1) + dragStartsPastPx + 2));
    expect(listDrawn(mounted)).toBe("Series [Films] | Documentaries Concerts");
    await fire(document.body, pointer("pointerup", middleOfEntry(1) + dragStartsPastPx + 2));
    expect(written).toEqual([]);
    await fire(rowLink(mounted, "Concerts"), pointer("pointerdown", middleOfEntry(4)));
    await fire(document.body, pointer("pointerup", middleOfEntry(4)));
    await click(rowLink(mounted, "Concerts"));
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 4 });
    mounted.unmount();
  });

  it("carries a row a finger has pressed and held, and scrolls for one that travels first", async () => {
    const { mounted, written } = await pageShown();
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
    const { mounted, services, written } = await pageShown();
    await fire(rowLink(mounted, "Concerts"), pointer("pointerdown", middleOfEntry(4)));
    await fire(document.body, pointer("pointermove", middleOfEntry(0) - 5));
    expect(listDrawn(mounted)).toBe("[Concerts] Series Films | Documentaries");
    await fire(document.body, pointer("pointercancel", middleOfEntry(0)));
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    await fire(rowLink(mounted, "Concerts"), pointer("pointerdown", middleOfEntry(4)));
    await fire(document.body, pointer("pointermove", middleOfEntry(0) - 5));
    await press("Escape");
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    expect(services.navigation.route()).toEqual({ screen: "your-libraries" });
    expect(written).toEqual([]);
    mounted.unmount();
  });
});

describe("moving a library on Your libraries without a pointer (D722 §5)", () => {
  it("hands a row to the arrow keys at its menu's Move: they step it, across the line as a step, and Enter drops it", async () => {
    const { mounted, services, written } = await pageShown();
    await chooseAction(mounted, "Documentaries", "Move");
    expect(listDrawn(mounted)).toBe("Series Films | [Documentaries] Concerts");
    expect(document.activeElement).toBe(rowLink(mounted, "Documentaries"));
    expect(mounted.container.textContent).toContain(
      "Up and Down move it. OK drops it, Back puts it back.",
    );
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
    expect(services.navigation.route()).toEqual({ screen: "your-libraries" });
    mounted.unmount();
  });

  it("puts a row the keys moved back where it was at Escape, the page still shown", async () => {
    const { mounted, services, written } = await pageShown();
    await chooseAction(mounted, "Series", "Move");
    await press("ArrowDown");
    await press("ArrowDown");
    expect(listDrawn(mounted)).toBe("Films | [Series] Documentaries Concerts");
    await press("Escape");
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    expect(services.navigation.route()).toEqual({ screen: "your-libraries" });
    expect(written).toEqual([]);
    mounted.unmount();
  });

  it("moves a row by its menu's named actions, each written at once, and offers no step a row has no room for", async () => {
    const { mounted, written } = await pageShown();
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
    const { mounted } = await pageShown();
    const films = rowLink(mounted, "Films");
    const more = buttonNamed(row(mounted, "Films"), "Move Films");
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
    const { mounted, written } = await pageShown("refuses");
    expect(mounted.container.querySelector('[role="alert"]')).toBeNull();
    await chooseAction(mounted, "Concerts", "Add to favorites");
    expect(written).toEqual([{ libraryIds: [2, 1, 4, 3], favoriteCount: 3 }]);
    expect(listDrawn(mounted)).toBe("Series Films | Documentaries Concerts");
    expect(railFavorites(mounted)).toEqual(["Series", "Films"]);
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain(
      "The order was not kept.",
    );
    mounted.unmount();
  });
});
