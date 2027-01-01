// SPDX-License-Identifier: MPL-2.0

/**
 * A television's navigation laid out by a real browser (navigation-television.css, D722 §11): the
 * rail and its panel as shares of the screen's width, on a Fire TV's 960-pixel page as on a set's
 * 1920, clear of the edges a set may cut off, every row of the open panel on the screen, and the
 * dimmed page taking a press itself.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { apiPrefix } from "@orpheum/sdk/client";
import type { JSX, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { AppShell } from "./app-shell.tsx";
import type { AppShellProps } from "./app-shell-hooks.ts";
import { LiveProvider } from "./live.tsx";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { cast, filmReads, sending, welcome } from "./test-castee.tsx";
import { mount, type Answer, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";
import { computedAs } from "./test-parts.ts";
import { onTelevision } from "./test-television.ts";
import { liveAndSession } from "./test-together.ts";

onTelevision({ vi, beforeEach, afterEach });

/** Three libraries the person reaches, the first two of them favorites. */
const libraries = [
  { id: 1, name: "Films", kind: "film" },
  { id: 2, name: "Series", kind: "series" },
  { id: 3, name: "Documentaries", kind: "film" },
];

/**
 * What the server answers while this device casts film 4 to the Fire TV: the bar shows a film only
 * while a cast or a session holds one (D913 §1).
 */
const castReads: Readonly<Record<string, Answer>> = {
  "GET /me/casts": [200, { casts: [cast] }],
  "GET /files/4/up-next": [200, {}],
  ...(filmReads as Readonly<Record<string, Answer>>),
};

/**
 * The server of these tests: it lists reached each time the shell asks, what a cast reads where the
 * device casts, and answers nothing else.
 */
function answering(
  reached: readonly unknown[],
  isCasting: boolean,
): (request: Request) => Promise<Response> {
  return (request) => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/libraries")) {
      return Promise.resolve(Response.json({ libraries: reached }));
    }
    const answer = isCasting
      ? castReads[`${request.method} ${path.slice(apiPrefix.length)}`]
      : undefined;
    if (answer !== undefined) {
      return Promise.resolve(Response.json(answer[1], { status: answer[0] }));
    }
    return Promise.reject(new TypeError("Failed to fetch: a test has no network"));
  };
}

/** How many things the shell says need an admin: one, so Server carries its mark. */
const attentionCount = 1;

let pagePresses = 0;

/**
 * A television's shell at Home over reached, a button at the top left of its page, inside the page's
 * live connection: its first read as read says, the connections opened by sockets where given, as a
 * cast's test does.
 */
function shell(
  props: Partial<AppShellProps> = {},
  reached: readonly unknown[] = libraries,
  {
    read = "read",
    sockets,
    content = null,
  }: {
    readonly read?: "waiting" | "read";
    readonly sockets?: ReturnType<typeof liveAndSession>;
    readonly content?: ReactNode;
  } = {},
): JSX.Element {
  const services = testServices("token", "/", answering(reached, sockets !== undefined));
  return withInputLayer(
    <ShellReadContext
      value={
        read === "read"
          ? { state: "read", shell: { libraries: reached, attentionCount } as unknown as ShellBody }
          : { state: "waiting" }
      }
    >
      <LiveProvider>
        <AppShell
          isAdmin={false}
          currentScreen="home"
          onSignOut={() => undefined}
          signedInAs={{ name: "partner", deviceName: undefined }}
          realm="lakehouse"
          libraryOrder={{ libraryIds: [2, 1, 3], favoriteCount: 2 }}
          {...props}
        >
          <button
            type="button"
            onClick={() => {
              pagePresses += 1;
            }}
          >
            On the page
          </button>
          {content}
        </AppShell>
      </LiveProvider>
    </ShellReadContext>,
    sockets === undefined ? services : { ...services, openTogetherSocket: sockets.openSocket },
  );
}

/** The bar's transport's first control: ▶ for a film. */
const transportsFirst = ".now-playing__transport :is(button, [role=button])";

/**
 * A television's shell casting film 4 to the Fire TV, its session welcomed, content on its page: the
 * bar holds the film and the cast's transport (D913 §1).
 */
async function castingShell(content: ReactNode = null): Promise<Mounted> {
  const sockets = liveAndSession();
  const casting = await mount(shell({}, libraries, { sockets, content }));
  await sockets.live.accept();
  await sockets.live.say({ type: "devices", deviceIds: [1, 2] });
  await sockets.live.say({ type: "sending", sending });
  await sockets.session.accept();
  await sockets.session.say(welcome);
  await expect.poll(() => document.querySelector(".now-playing__open")).not.toBeNull();
  await expect.poll(() => document.querySelector(transportsFirst)).not.toBeNull();
  return casting;
}

let mounted: Mounted | undefined;

beforeEach(() => {
  pagePresses = 0;
});

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  window.localStorage.clear();
  window.sessionStorage.clear();
  await page.viewport(1280, 720);
});

/** Where the one element selector names is drawn; it fails the test when there is none. */
function boxOf(selector: string | Element | null | undefined): DOMRect {
  const element = typeof selector === "string" ? document.querySelector(selector) : selector;
  if (element === null || element === undefined) {
    throw new Error(
      `nothing is drawn for ${typeof selector === "string" ? selector : "the element asked for"}`,
    );
  }
  return element.getBoundingClientRect();
}

/** The rail's items, top to bottom. */
/**
 * The rail's width and each of its children's, with their classes, for a test to say when the rail's
 * width is not what it expects (flakes.md F28: the rail it measures is hidden in the screenshot).
 */
function railWidths(): string {
  const rail = document.querySelector(".navigation__rail");
  if (rail === null) {
    return "no rail";
  }
  const children = [...rail.children].map(
    (child) =>
      `${child.className === "" ? child.tagName : child.className}: ${String(child.getBoundingClientRect().width)}`,
  );
  return `rail ${String(rail.getBoundingClientRect().width)} [${children.join("; ")}]`;
}

function railItems(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(".navigation__rail .navigation__item")];
}

/** The open panel's rows, top to bottom. */
function panelRows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(".navigation__panel .navigation__row")];
}

/** Whether the panel is drawn. */
function isPanelOpen(): boolean {
  return document.querySelector<HTMLElement>(".navigation__panel")?.hidden === false;
}

/** Opens the panel as a remote does: by focus reaching the rail. */
async function openPanel(): Promise<void> {
  railItems()[0]?.focus();
  await expect.poll(isPanelOpen).toBe(true);
}

describe("a television's navigation, laid out by a real browser (D722 §11)", () => {
  it.each([
    { name: "a Fire TV's page", width: 960, height: 480 },
    { name: "a set's own 1920", width: 1920, height: 1080 },
  ])(
    "draws the rail and its open panel as shares of the width on $name, clear of the screen's edges, every row on the screen",
    async ({ width, height }) => {
      await page.viewport(width, height);
      // An admin, with something needing them.
      mounted = await mount(shell({ isAdmin: true }));
      await expect.poll(() => railItems().length).toBe(6);
      // Of a screen 1920 wide, at the margins a set nobody has calibrated has: its items 80 by 64,
      // 48 from the left (D814 C2, C4) and 24 from the rail's right, the rail 152 (C16), their bars
      // standing 13 clear of an icon of 48 (the owner, 2026-12-16: "too close to the icon").
      const share = width / 1920;
      const rail = boxOf(".navigation__rail");
      expect(rail.left).toBe(0);
      expect(rail.width).toBeCloseTo(152 * share, 0);
      for (const item of railItems()) {
        const box = boxOf(item);
        expect(box.left, item.title).toBeCloseTo(48 * share, 0);
        expect(box.width, item.title).toBeCloseTo(80 * share, 0);
        expect(box.height, item.title).toBeCloseTo(64 * share, 0);
        const icon = item.querySelector("svg");
        if (icon !== null) {
          expect(boxOf(icon).left - box.left, item.title).toBeCloseTo(16 * share, 0);
        }
        // A twentieth of the height above and below is a set's to cut off.
        expect(box.top, item.title).toBeGreaterThanOrEqual(height * 0.05 - 0.5);
        expect(box.bottom, item.title).toBeLessThanOrEqual(height * 0.95 + 0.5);
      }
      const tops = railItems().map((item) => boxOf(item));
      for (const [index, box] of tops.slice(1).entries()) {
        expect(box.top).toBeGreaterThanOrEqual((tops[index]?.bottom ?? 0) - 0.5);
      }
      // The page stands beside the rail, not under it.
      expect(boxOf("main").left).toBeGreaterThanOrEqual(rail.right - 0.5);

      await openPanel();
      const panel = boxOf(".navigation__panel");
      expect(panel.left).toBe(0);
      expect(panel.width).toBeCloseTo(512 * share, 0);
      const rows = panelRows();
      expect(rows.map((row) => row.textContent)).toEqual([
        "Home",
        "Series",
        "Films",
        "Libraries",
        "!Server",
        "Ppartnerat lakehouse",
      ]);
      // On the place the person is at, with nothing of the panel scrolled away.
      expect(document.activeElement).toBe(rows[0]);
      expect(document.querySelector(".navigation__panel")?.scrollTop).toBe(0);
      const head = boxOf(".navigation__panel-head");
      expect(boxOf(".navigation__brand").top).toBeGreaterThanOrEqual(height * 0.05 - 0.5);
      // The wordmark's link is as wide as a row, what marks focus on it standing where a row's does.
      const logo = boxOf(".navigation__panel .navigation__logo");
      expect([logo.left, logo.right]).toEqual([boxOf(rows[0]).left, boxOf(rows[0]).right]);
      let floor = head.bottom;
      for (const row of rows) {
        const box = boxOf(row);
        // Moved right by the 24 the left margin adds to the rail's items (D814 C19).
        expect(box.left, row.textContent).toBeCloseTo(56 * share, 0);
        expect(box.right, row.textContent).toBeLessThanOrEqual(panel.right);
        expect(box.height, row.textContent).toBeGreaterThanOrEqual(64 * share - 0.5);
        expect(box.top, row.textContent).toBeGreaterThanOrEqual(floor - 0.5);
        expect(box.bottom, row.textContent).toBeLessThanOrEqual(height * 0.95 + 0.5);
        floor = box.bottom;
      }
    },
  );

  it.each([
    { name: "a Fire TV's page", width: 960, height: 480 },
    { name: "a set's own 1920", width: 1920, height: 1080 },
  ])(
    "draws the bar of what plays as the computer's beside the rail out to the screen's edges, what it holds inside the safe margins, on $name, in the television's unit, the page kept clear of it (D777 §2, D788)",
    async ({ width, height }) => {
      await page.viewport(width, height);
      mounted = await castingShell();
      const bar = boxOf(".now-playing--television");
      // Beside the rail, its ground out to the screen's foot and right edge as the rail's is to
      // its left (D788); what it holds inside what a set may cut off, a fortieth of the width at
      // the side and a twentieth of the height below (D722 §11).
      expect(bar.left).toBeGreaterThanOrEqual(boxOf(".navigation__rail").right - 0.5);
      expect(bar.right).toBeCloseTo(width, 0);
      expect(bar.bottom).toBeCloseTo(height, 0);
      for (const held of [".now-playing__transport", ".now-playing__end"]) {
        expect(boxOf(held).right, held).toBeLessThanOrEqual(width * 0.975 + 0.5);
        expect(boxOf(held).bottom, held).toBeLessThanOrEqual(height * 0.95 + 0.5);
      }
      // The computer's 64 and its ▶ of 44, in a unit of 20 of 1920 for the rem's 16, over the
      // margin.
      const share = width / 1920;
      expect(bar.height).toBeCloseTo(80 * share + height * 0.05, 0);
      expect(boxOf(transportsFirst).height).toBeCloseTo(55 * share, 0);
      // The page's foot stands clear of the bar, so nothing of it ends behind the bar.
      const shellElement = document.querySelector(".app-shell--television") ?? document.body;
      const room = Number.parseFloat(getComputedStyle(shellElement).paddingBottom);
      expect(room).toBeGreaterThanOrEqual(height - bar.top - 0.5);
    },
  );

  // D777 §1: the bar's controls are the arrows' as any other's, by D775's rule.
  it("reaches the bar's controls by the arrows: Down from the page into it, Right and Left along it, Up back to the page (D777 §1)", async () => {
    await page.viewport(1920, 1080);
    mounted = await castingShell();
    const bar = document.querySelector(".now-playing--television");
    const onThePage = [...document.querySelectorAll<HTMLElement>("main button")].find(
      (each) => each.textContent === "On the page",
    );
    onThePage?.focus();
    await userEvent.keyboard("{ArrowDown}");
    const entered = document.activeElement;
    expect(entered !== bar && bar?.contains(entered) === true).toBe(true);
    await userEvent.keyboard("{ArrowRight}");
    const along = document.activeElement;
    expect(along).not.toBe(entered);
    expect(bar?.contains(along)).toBe(true);
    expect(boxOf(along).left).toBeGreaterThan(boxOf(entered).left);
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(entered);
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(onThePage);
  });

  // The owner, 2026-12-22: "When it's on the bottom bar, left/right shouldn't be considering the
  // controls behind the bar in calculating the target."
  it("moves Right and Left along the bar by its own controls, never to the page's behind it", async () => {
    await page.viewport(1920, 1080);
    // A row of the page's, run on under the bar, a poster of it just right of the bar's film.
    const behind = (
      <div style={{ display: "flex", gap: "8px", paddingTop: "880px", paddingLeft: "400px" }}>
        {["Behind 1", "Behind 2", "Behind 3"].map((name) => (
          <button key={name} type="button" style={{ width: "160px", height: "240px" }}>
            {name}
          </button>
        ))}
      </div>
    );
    mounted = await castingShell(behind);
    const film = document.querySelector<HTMLElement>(".now-playing__open");
    film?.focus();
    expect(document.activeElement).toBe(film);
    const under = [...document.querySelectorAll("main button")].find(
      (each) => each.textContent === "Behind 1",
    );
    // The row stands behind the bar, its first poster level with the film, right of it and nearer
    // than the bar's ▶.
    expect(boxOf(under).top).toBeLessThan(boxOf(film).bottom);
    expect(boxOf(under).left).toBeGreaterThan(boxOf(film).right);
    expect(boxOf(under).left).toBeLessThan(boxOf(transportsFirst).left);
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(document.querySelector(transportsFirst));
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(film);
  });

  // The owner, 2026-12-21: "It goes into the bar. We already decided this a few turns ago, that we
  // don't make any special rules anymore about where focus moves on arrow key" (D775 §1, D777 §1).
  it("enters the bar by Right from the open panel's last row, level with it, the panel closing (D775 §1, D777 §1)", async () => {
    await page.viewport(1920, 1080);
    mounted = await castingShell();
    await openPanel();
    const last = panelRows().at(-1);
    for (let press = 1; press < panelRows().length; press += 1) {
      await userEvent.keyboard("{ArrowDown}");
    }
    expect(document.activeElement).toBe(last);
    await userEvent.keyboard("{ArrowRight}");
    const bar = document.querySelector(".now-playing--television");
    const entered = document.activeElement;
    expect(entered !== bar && bar?.contains(entered) === true).toBe(true);
    await expect.poll(isPanelOpen).toBe(false);
  });

  // The owner, 2026-11-13: "It shouldn't be necessary to render the admin things separately." While
  // the first read is waited on, the navigation keeps its room and shows none of its places (D476 §3).
  it("keeps the rail's room while the first read is waited on, drawing none of its places", async () => {
    await page.viewport(960, 480);
    mounted = await mount(shell());
    await expect.poll(() => railItems().length).toBe(5);
    const drawnWidth = boxOf(".navigation__rail").width;
    const drawnWidths = railWidths();
    const pageLeft = boxOf("main").left;
    mounted.unmount();
    mounted = await mount(shell({}, libraries, { read: "waiting" }));
    const home = railItems()[0];
    expect(home === undefined ? "" : getComputedStyle(home).visibility).toBe("hidden");
    expect(
      boxOf(".navigation__rail").width,
      `waiting: ${railWidths()}; drawn: ${drawnWidths}`,
    ).toBeCloseTo(drawnWidth, 0);
    expect(boxOf("main").left).toBeCloseTo(pageLeft, 0);
  });

  // The owner, 2026-10-28: "The icons on the right highlight on mouse-over while the ones on the
  // left do not." Libraries, a button by role where the person has two (button-by-role.tsx), is
  // drawn the size of the link it is with one, its ground raised under a pointer as a link's is.
  it("draws Libraries' button as any place's icon, and raises the ground behind every item a pointer is over", async () => {
    await page.viewport(960, 480);
    mounted = await mount(shell({ libraryOrder: undefined }, [libraries[0]]));
    const link = (): Element | null =>
      document.querySelector(
        '.navigation__rail a.navigation__item[aria-haspopup], .navigation__rail a.navigation__item[href="/browse?library=1"]:last-of-type',
      );
    await expect.poll(link).not.toBeNull();
    const linked = boxOf(link());
    mounted.unmount();
    mounted = await mount(shell());
    const button = (): Element | null =>
      document.querySelector('.navigation__rail [role="button"].navigation__item');
    await expect.poll(button).not.toBeNull();
    expect(boxOf(button()).width).toBeCloseTo(linked.width, 0);
    expect(boxOf(button()).height).toBeCloseTo(linked.height, 0);
    // The pointer on the page, away from the rail: one a test before left where an item is now
    // drawn raises it a frame or so after (idiosyncrasies.md, "A pointer left still hovers what is
    // drawn under it later").
    const main = document.querySelector("main");
    if (main === null) {
      throw new Error("the shell draws no page");
    }
    await userEvent.hover(main);
    // Not Home, the place the person is at, whose ground is raised at rest.
    const items = railItems().slice(1);
    expect(items).toHaveLength(4);
    let raised: string | undefined;
    for (const item of items) {
      expect(getComputedStyle(item).backgroundColor, item.title).toBe("rgba(0, 0, 0, 0)");
      await userEvent.hover(item);
      await expect
        .poll(() => getComputedStyle(item).backgroundColor, { message: item.title })
        .not.toBe("rgba(0, 0, 0, 0)");
      raised ??= getComputedStyle(item).backgroundColor;
      await expect
        .poll(() => getComputedStyle(item).backgroundColor, { message: item.title })
        .toBe(raised);
      await userEvent.unhover(item);
    }
    // A pointer over an item opens nothing: the panel is focus's to open.
    expect(isPanelOpen()).toBe(false);
  });

  // The owner, 2026-12-16: the ring "gets cut off by the other UI items"; what has focus looks as
  // where the person is does, "only white instead of salmon", and the icons are one size.
  it("marks focus and where the person is with a bar at the left, on the rail as in the panel, the icons one size", async () => {
    await page.viewport(960, 480);
    mounted = await mount(shell({ isAdmin: true }));
    await expect.poll(() => railItems().length).toBe(6);
    const [home, series] = railItems();
    const salmon = computedAs("color", "var(--color-accent)");
    // Home is where the person is: its bar on the closed rail, 3 of 960 wide, in the accent.
    // On the rail the bar is at both sides of the icon (the owner, 2026-12-16).
    expect(getComputedStyle(home as Element).boxShadow).toBe(
      `${salmon} 3px 0px 0px 0px inset, ${salmon} -3px 0px 0px 0px inset`,
    );
    expect(getComputedStyle(series as Element).boxShadow).toBe("none");
    const railIcon = boxOf(series?.querySelector("svg"));
    expect(railIcon.width).toBeCloseTo(24, 0);
    await openPanel();
    const focused = document.activeElement as HTMLElement;
    expect(focused.matches(".navigation__row--current")).toBe(true);
    await userEvent.keyboard("{ArrowDown}");
    const row = document.activeElement as HTMLElement;
    expect(row).not.toBe(focused);
    expect(row.matches(".navigation__row:focus-visible")).toBe(true);
    const drawn = getComputedStyle(row);
    expect(drawn.outlineStyle).toBe("none");
    expect(drawn.boxShadow).toBe("rgb(255, 255, 255) 3px 0px 0px 0px inset");
    expect(drawn.backgroundColor).toBe(getComputedStyle(focused).backgroundColor);
    expect(boxOf(".navigation__panel .navigation__wordmark").height).toBeCloseTo(26, 0);
    const rowIcon = boxOf(row.querySelector("svg"));
    expect(rowIcon.width).toBeCloseTo(railIcon.width, 1);
    expect(rowIcon.height).toBeCloseTo(railIcon.height, 1);
  });

  it("takes a press on the dimmed page itself, closing the panel and pressing nothing under it", async () => {
    await page.viewport(960, 480);
    mounted = await mount(shell());
    await expect.poll(() => railItems().length).toBe(5);
    await openPanel();
    const far = { x: 900, y: 400 };
    const backdrop = document.querySelector(".navigation__backdrop");
    expect(document.elementFromPoint(far.x, far.y)).toBe(backdrop);
    // The page's button is beside the rail, under the panel: a press there reaches the panel alone.
    const under = boxOf(
      [...document.querySelectorAll("main button")].find(
        (each) => each.textContent === "On the page",
      ),
    );
    const over = document.elementFromPoint(under.left + 2, under.top + 2);
    expect(over?.closest(".navigation__panel, .navigation__backdrop")).not.toBeNull();
    await userEvent.click(document.body, { position: far });
    await expect.poll(isPanelOpen).toBe(false);
    expect(pagePresses).toBe(0);
  });
});
