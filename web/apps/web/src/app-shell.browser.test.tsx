// SPDX-License-Identifier: MPL-2.0

/**
 * The shell, a poster's cues and the gallery's banners as a real browser lays them out: what only
 * their stylesheets decide, in Chromium and Firefox, with no server (vitest's browser mode). They
 * were the browser tier's shell.spec.ts, seconds each; here they take a tenth of one (the owner,
 * 2026-10-18).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { AppShell } from "./app-shell.tsx";
import { ShellReadContext } from "./shell-read.ts";
import { PosterGrid } from "./browse.tsx";
import { measuredAtRest } from "./test-at-rest.ts";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";
import { UiGallery } from "./ui-gallery.tsx";
import type { Entry } from "./items-pages.ts";

/** A Fire TV's Silk, a television's browser, which input-mode.ts knows by this. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36";

/** Where element is drawn; it fails the test when there is none. */
function boxOf(element: Element | null | undefined): DOMRect {
  if (element === null || element === undefined) {
    throw new Error("an element the test measures is not drawn");
  }
  return element.getBoundingClientRect();
}

/** Waits until the image has loaded, or failed to. */
async function loaded(image: HTMLImageElement | null): Promise<void> {
  if (image !== null && !image.complete) {
    await new Promise((resolve) => {
      image.addEventListener("load", resolve, { once: true });
      image.addEventListener("error", resolve, { once: true });
    });
  }
}

/** Runs check over what tree draws, then unmounts it. */
async function drawn(
  tree: Parameters<typeof mount>[0],
  check: (mounted: Mounted) => Promise<void> | void,
): Promise<void> {
  const mounted = await mount(withServices(tree));
  try {
    await check(mounted);
  } finally {
    mounted.unmount();
  }
}

/**
 * The places' icons on the tray's centre line and as white as its signs (the owner, 2026-10-28: "the
 * new icons are darker than the cast and watch together ones. Also the two icon sets aren't
 * vertically aligned").
 */
function expectPlacesLikeTheTray(container: Element): void {
  const sign = container.querySelector(
    ".app-shell__end .status-tray .icon-button:not(.icon-button--running)",
  );
  const centreOf = (element: Element | null | undefined): number =>
    boxOf(element).top + boxOf(element).height / 2;
  for (const place of container.querySelectorAll(".app-shell__watching a")) {
    expect(
      Math.abs(centreOf(place.querySelector("svg")) - centreOf(sign?.querySelector("svg"))),
    ).toBeLessThan(1.5);
    expect(getComputedStyle(place).color).toBe(getComputedStyle(sign ?? place).color);
  }
}

describe("the shell, laid out by a real browser", () => {
  // The banner these tests lay out is a television's and a phone's: a wider window that is no
  // television's has the navigation's rail in its place (D722 §1, navigation-rail.test.tsx).
  beforeEach(() => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // The owner, 2026-11-13: "It shouldn't be necessary to render the admin things separately." While
  // the first read is waited on, the banner keeps its room and shows none of its places (D476 §3).
  it("keeps the banner's room while the first read is waited on, drawing none of its places", async () => {
    const shell = (read: "waiting" | "read") => (
      <ShellReadContext value={{ state: read, shell: undefined }}>
        <AppShell
          isAdmin={true}
          canHostWatchTogether={true}
          currentScreen="home"
          onSignOut={() => undefined}
          signedInAs={{ name: "owner", deviceName: undefined }}
        >
          <p>screen</p>
        </AppShell>
      </ShellReadContext>
    );
    let drawnHeight = 0;
    await drawn(shell("read"), ({ container }) => {
      const nav = container.querySelector("nav.app-shell__nav");
      expect(nav === null ? "" : getComputedStyle(nav).visibility).toBe("visible");
      drawnHeight = boxOf(nav).height;
    });
    await drawn(shell("waiting"), ({ container }) => {
      const nav = container.querySelector("nav.app-shell__nav");
      const link = nav?.querySelector("a");
      expect(link === null || link === undefined ? "" : getComputedStyle(link).visibility).toBe(
        "hidden",
      );
      expect(boxOf(nav).height).toBeGreaterThan(0);
      expect(boxOf(nav).height).toBeCloseTo(drawnHeight, 0);
    });
  });

  // The web audit, 2026-12-02: each write restyles the whole page, slowest on a Fire TV.
  it("writes the banner's height to the page only as it changes, not as the banner only widens", async () => {
    await page.viewport(1280, 800);
    const shell = (
      <AppShell
        isAdmin={false}
        canHostWatchTogether={false}
        currentScreen="browse"
        onSignOut={() => undefined}
        signedInAs={{ name: "owner", deviceName: undefined }}
      >
        <p>screen</p>
      </AppShell>
    );
    const root = document.documentElement.style;
    root.removeProperty("--banner-height");
    const writes = vi.spyOn(root, "setProperty");
    const heightWrites = (): number =>
      writes.mock.calls.filter(([name]) => name === "--banner-height").length;
    const frames = async (): Promise<void> => {
      for (let each = 0; each < 3; each += 1) {
        // eslint-disable-next-line no-restricted-syntax -- proves no height is written in the frames after
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    };
    try {
      await drawn(shell, async ({ container }) => {
        await expect.poll(() => root.getPropertyValue("--banner-height")).not.toBe("");
        const banner = container.querySelector("header");
        // At rest, not after a count of frames: the banner's first heights are written as it lays out.
        const { before, height } = await measuredAtRest(expect, () => ({
          before: heightWrites(),
          height: boxOf(banner).height,
        }));
        await page.viewport(1200, 800);
        await frames();
        expect(boxOf(banner).height).toBe(height);
        expect(heightWrites()).toBe(before);
      });
    } finally {
      writes.mockRestore();
    }
  });

  it("draws the logo as one link home, exactly the logo's size", async () => {
    const shell = (
      <AppShell
        isAdmin={false}
        canHostWatchTogether={true}
        currentScreen="browse"
        onSignOut={() => undefined}
        signedInAs={{ name: "owner", deviceName: undefined }}
      >
        <p>screen</p>
      </AppShell>
    );
    await drawn(shell, async ({ container }) => {
      // The image drawn at the window's width: the wordmark, or a phone's laurel.
      const logo = [...container.querySelectorAll<HTMLImageElement>("img.app-shell__logo")].find(
        (image) => getComputedStyle(image).display !== "none",
      );
      await loaded(logo ?? null);
      const [link, image] = [boxOf(container.querySelector(".app-shell__home")), boxOf(logo)];
      expect(image.height).toBeGreaterThan(0);
      // An inline link around the logo is a line of text tall, not the logo's own box.
      expect(link.height).toBeCloseTo(image.height, 0);
      expect(link.width).toBeCloseTo(image.width, 0);
    });
  });

  // D364 §12: a sign whose function is off is white and still; only one that is on breathes. The
  // IconButton batch left every sign's icon pulsing, the off ones too (check-pr, 2026-11-03).
  // Libraries, a menu where the person has two, is a button by role (button-by-role.tsx): drawn the
  // size of the link it is with one library, its ground raised under a pointer as the link's is.
  // The link is measured in a shell of its own: the banner has no other place since D722.
  it("draws Libraries' menu as a place's icon, its size and its raised ground", async () => {
    const library = (id: number, name: string): Record<string, unknown> => ({
      id,
      name,
      kind: "film",
      metadataSource: "tmdb",
      isWritable: true,
      createdAt: 0,
    });
    const shellOf = (libraries: readonly Record<string, unknown>[]): Promise<Mounted> =>
      mount(
        withServices(
          <AppShell
            isAdmin={false}
            canHostWatchTogether={true}
            currentScreen="home"
            onSignOut={() => undefined}
            signedInAs={undefined}
          >
            <p>screen</p>
          </AppShell>,
          servedBy({ "GET /libraries": [200, { libraries }] }, [], "token"),
        ),
      );
    const withOne = await shellOf([library(1, "Alpha")]);
    let linked: { width: number; height: number; raised: string };
    try {
      const link = (): HTMLElement | null =>
        withOne.container.querySelector<HTMLElement>(
          '.app-shell__watching a.app-shell__place-icon[href="/browse?library=1"]',
        );
      await expect.poll(link).not.toBeNull();
      const box = boxOf(link());
      await userEvent.hover(link() ?? document.body);
      linked = {
        width: box.width,
        height: box.height,
        raised: getComputedStyle(link() ?? document.body).backgroundColor,
      };
      expect(linked.raised).not.toBe("rgba(0, 0, 0, 0)");
    } finally {
      withOne.unmount();
    }
    const withTwo = await shellOf([library(1, "Alpha"), library(2, "Zoo")]);
    try {
      const libraries = (): HTMLElement | null =>
        withTwo.container.querySelector<HTMLElement>(
          '.app-shell__watching [role="button"].app-shell__place-icon',
        );
      await expect.poll(libraries).not.toBeNull();
      expect(boxOf(libraries()).width).toBeCloseTo(linked.width, 0);
      expect(boxOf(libraries()).height).toBeCloseTo(linked.height, 0);
      await userEvent.hover(document.body, { position: { x: 1, y: 300 } });
      await userEvent.hover(libraries() ?? document.body);
      await expect
        .poll(() => getComputedStyle(libraries() ?? document.body).backgroundColor)
        .toBe(linked.raised);
    } finally {
      withTwo.unmount();
    }
  });

  it("keeps a status sign whose function is off still, its icon unanimated", async () => {
    const shell = (
      <AppShell
        isAdmin={false}
        canHostWatchTogether={true}
        currentScreen="home"
        onSignOut={() => undefined}
        signedInAs={{ name: "owner", deviceName: undefined }}
      >
        <p>screen</p>
      </AppShell>
    );
    await drawn(shell, ({ container }) => {
      const offs = container.querySelectorAll(
        ".app-shell__end .status-tray .icon-button:not(.icon-button--running) svg",
      );
      expect(offs.length).toBeGreaterThan(0);
      for (const icon of offs) {
        expect(getComputedStyle(icon).animationName).toBe("none");
      }
    });
  });

  // The owner, 2026-10-28: "The icons on the right highlight on mouse-over while the ones on the
  // left do not."
  it("raises the ground behind every banner icon a pointer is over, the places' and the menu's as the tray's", async () => {
    const shell = (
      <AppShell
        isAdmin={false}
        canHostWatchTogether={true}
        currentScreen="home"
        onSignOut={() => undefined}
        signedInAs={{ name: "owner", deviceName: undefined }}
      >
        <p>screen</p>
      </AppShell>
    );
    await drawn(shell, async ({ container }) => {
      const hovered = async (element: Element | null): Promise<Element> => {
        if (element === null) {
          throw new Error("a banner icon the test hovers is not drawn");
        }
        await userEvent.hover(element);
        return element;
      };
      // A place's icon is a link, whose ground shows at once; the tray's signs, buttons since they
      // open their dialogs (D384 §2), fade theirs in as the menu's does.
      const place = await hovered(
        container.querySelector(".app-shell__watching a.app-shell__place-icon"),
      );
      const raised = getComputedStyle(place).backgroundColor;
      expect(raised).not.toBe("rgba(0, 0, 0, 0)");
      const icons = [
        ...container.querySelectorAll(".app-shell__watching a.app-shell__place-icon"),
        container.querySelector(
          ".app-shell__end .status-tray .icon-button:not(.icon-button--running)",
        ),
        container.querySelector(".app-shell__end .app-shell__menu-button"),
      ];
      expect(icons.length).toBeGreaterThan(1);
      for (const icon of icons) {
        const over = await hovered(icon);
        // A button's ground fades in (base.css), so its colour is read once the fade is done.
        await expect
          .poll(() => getComputedStyle(over).backgroundColor, { message: over.className })
          .toBe(raised);
      }
    });
  });

  // The owner, 2026-10-28, on a phone: "the top bar stuff is overlapping".
  for (const [width, height] of [
    [360, 740],
    [412, 915],
  ] as const) {
    it(`lays out a phone ${String(width)} wide in one row: the laurel, the places as icons, the tray and the menu, nothing overlapping`, async () => {
      await page.viewport(width, height);
      const shell = (
        <AppShell
          isAdmin={false}
          canHostWatchTogether={true}
          currentScreen="browse"
          onSignOut={() => undefined}
          signedInAs={{ name: "owner", deviceName: undefined }}
          realm="staging"
        >
          <p>screen</p>
        </AppShell>
      );
      try {
        await drawn(shell, async ({ container }) => {
          const logo = container.querySelector<HTMLImageElement>("img.app-shell__logo--mark");
          await loaded(logo);
          // The laurel alone at a phone's width, the wordmark not drawn.
          expect(
            getComputedStyle(container.querySelector(".app-shell__logo--wordmark") ?? document.body)
              .display,
          ).toBe("none");
          const [mark, end, places] = [
            boxOf(logo),
            boxOf(container.querySelector(".app-shell__end")),
            boxOf(container.querySelector(".app-shell__watching")),
          ];
          // One row: the laurel, the places for watching as icons in the room left, then the tray
          // and the menu (the owner, 2026-10-28), none over another or past the window.
          expect(places.left).toBeGreaterThanOrEqual(mark.right);
          expect(end.left).toBeGreaterThanOrEqual(places.right - 1);
          expect(end.right).toBeLessThanOrEqual(width);
          for (const box of [places, end]) {
            expect(Math.abs(box.top + box.height / 2 - (mark.top + mark.height / 2))).toBeLessThan(
              mark.height,
            );
          }
          expectPlacesLikeTheTray(container);
          // Every place for watching in view, none scrolled out of the row.
          for (const place of container.querySelectorAll(".app-shell__watching a")) {
            expect(boxOf(place).right).toBeLessThanOrEqual(places.right + 1);
          }
          // The tray's signs and the menu's icon a quarter closer than a fingertip square apart.
          const signs = [
            ...container.querySelectorAll(
              ".app-shell__end .status-tray .icon-button, .app-shell__end .app-shell__menu-button",
            ),
          ];
          expect(signs.length).toBeGreaterThanOrEqual(3);
          const centres = signs.map((sign) => boxOf(sign).left + boxOf(sign).width / 2);
          const fingertip =
            2.75 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
          for (const [index, centre] of centres.slice(1).entries()) {
            expect(centre - (centres[index] ?? 0)).toBeCloseTo(fingertip * 0.75, 0);
          }
          // The realm is the menu's to say.
          expect(
            container.querySelector(".app-shell__end .app-shell__realm")?.getBoundingClientRect()
              .width ?? 0,
          ).toBe(0);
        });
      } finally {
        await page.viewport(1280, 720);
      }
    });
  }

  // The owner's iPhone, 2026-11-11: turned upright from the Play page, the laurel showed in the
  // wordmark's box, "rpheum" an empty space under the link's line, the places under the tray.
  it("draws the way home the laurel's size when a phone is turned upright, and the wordmark's turned back", async () => {
    const shell = (
      <AppShell
        isAdmin={false}
        canHostWatchTogether={true}
        currentScreen="home"
        onSignOut={() => undefined}
        signedInAs={{ name: "owner", deviceName: undefined }}
      >
        <p>screen</p>
      </AppShell>
    );
    try {
      await page.viewport(844, 390);
      await drawn(shell, async ({ container }) => {
        const [wordmark, mark] = [
          container.querySelector<HTMLImageElement>("img.app-shell__logo--wordmark"),
          container.querySelector<HTMLImageElement>("img.app-shell__logo--mark"),
        ];
        await loaded(wordmark);
        const linkWidth = (): number => boxOf(container.querySelector(".app-shell__home")).width;
        expect(linkWidth()).toBeCloseTo(boxOf(wordmark).width, 0);
        await page.viewport(390, 844);
        await loaded(mark);
        await expect.poll(linkWidth).toBeCloseTo(boxOf(mark).width, 0);
        expect(boxOf(wordmark).width).toBe(0);
        await page.viewport(844, 390);
        await expect.poll(linkWidth).toBeCloseTo(boxOf(wordmark).width, 0);
        expect(boxOf(mark).width).toBe(0);
      });
    } finally {
      await page.viewport(1280, 720);
    }
  });

  it("draws a poster's status cues as a tray down from its top-right corner, over the poster (D301 §4)", async () => {
    // One that cannot play and is a guess: the tray holds both cues, in their order.
    const entry: Entry = {
      addedAt: 0,
      id: 1,
      identificationState: "matched",
      isGuessed: true,
      kind: "film",
      name: "A Film",
      unavailable: { reason: "nodeAway", nodeName: "devnas" },
      year: 2020,
    };
    await drawn(<PosterGrid kind="film" entries={[entry]} />, ({ container }) => {
      const item = container.querySelector(".poster-grid > .poster-card");
      const poster = boxOf(item?.querySelector(".poster"));
      const signs = item?.querySelectorAll(".poster-card__cues > .poster-cue") ?? [];
      expect(signs).toHaveLength(2);
      const [first, second] = [boxOf(signs[0]), boxOf(signs[1])];
      // In the poster's top-right corner, the second under the first, both over the poster.
      expect(poster.right - first.right).toBeLessThan(20);
      expect(first.top - poster.top).toBeLessThan(20);
      expect(first.top).toBeGreaterThanOrEqual(poster.top);
      expect(second.top).toBeGreaterThanOrEqual(first.bottom);
      expect(Math.abs(second.right - first.right)).toBeLessThan(2);
      expect(second.bottom).toBeLessThan(poster.bottom);
      // The uncertain match's disc in the owner's caution yellow (D301 §4).
      const disc = item?.querySelector(".uncertain-match-icon__disc");
      expect(disc === null || disc === undefined ? "" : getComputedStyle(disc).fill).toBe(
        "rgb(247, 206, 70)",
      );
      // Each cue the size of the warning sign's.
      expect(Math.abs(second.height - first.height)).toBeLessThan(2);
      expect(Math.abs(second.width - first.width)).toBeLessThan(2);
    });
  });

  it("draws the gallery's pause mark over a frame of a film's shape, not stretched by its row", async () => {
    await drawn(<UiGallery />, ({ container }) => {
      const frame = boxOf(container.querySelector(".ui-gallery__pause-mark"));
      expect(frame.width).toBeGreaterThan(100);
      expect(Math.abs(frame.width / frame.height - 16 / 9)).toBeLessThan(0.02);
    });
  });

  it("draws the gallery's status trays at a banner's end, in one row, as the banner does (D280)", async () => {
    await drawn(<UiGallery />, ({ container }) => {
      const banners = [...container.querySelectorAll(".ui-gallery__banner")];
      expect(banners.length).toBeGreaterThan(1);
      for (const banner of banners) {
        const box = boxOf(banner);
        // A banner's width, not the page's, so its end is where a banner's is.
        expect(box.width).toBeLessThanOrEqual(24 * 16 + 1);
        const realm = boxOf(banner.querySelector(".app-shell__realm"));
        const menu = boxOf(banner.querySelector(".ui-gallery__menu-mark"));
        // The menu last, at the banner's end inside its padding, level with the realm beside it.
        expect(box.right - menu.right).toBeLessThan(20);
        expect(menu.left).toBeGreaterThan(realm.right - 1);
        expect(Math.abs(menu.top + menu.height / 2 - (realm.top + realm.height / 2))).toBeLessThan(
          3,
        );
      }
    });
  });

  it("colours each status cue by its tokens wherever it is drawn, and every other icon as its words", async () => {
    // The cues' colours, the tokens' (tokens.css), now set by each cue's region (the owner, 2026-10-27).
    const cues: readonly (readonly [string, "fill" | "stroke", string])[] = [
      [".warning-icon__triangle", "fill", "rgb(255, 204, 0)"],
      [".warning-icon__triangle", "stroke", "rgba(0, 0, 0, 0.35)"],
      [".warning-icon__mark", "fill", "rgb(17, 17, 17)"],
      [".uncertain-match-icon__ring", "fill", "rgb(28, 29, 34)"],
      [".uncertain-match-icon__disc", "fill", "rgb(247, 206, 70)"],
      [".uncertain-match-icon__curve", "stroke", "rgb(28, 29, 34)"],
      [".uncertain-match-icon__dot", "fill", "rgb(28, 29, 34)"],
      [".still-reading-icon__ring", "fill", "rgb(4, 38, 61)"],
      [".still-reading-icon__disc", "fill", "rgb(124, 200, 255)"],
      [".still-reading-icon__glass", "stroke", "rgb(4, 38, 61)"],
      [".still-reading-icon__sand", "fill", "rgb(4, 38, 61)"],
      // The watched check, white on the tray's patch (D370 §2).
      [".watched-icon__tick", "stroke", "rgb(255, 255, 255)"],
      [".watched-icon__tick", "fill", "none"],
    ];
    await drawn(<UiGallery />, ({ container }) => {
      for (const [selector, paint, colour] of cues) {
        // Over posters, in the icons' row, and beside a note, the cannot-play one's words yellow.
        const parts = [...container.querySelectorAll(selector)];
        expect(parts.length, selector).toBeGreaterThan(1);
        for (const part of parts) {
          expect(getComputedStyle(part)[paint], `${selector} ${paint}`).toBe(colour);
        }
      }
      // The cues have their own colours, and so has the waiting sign, the film's white on its dark
      // disc at the spinner's size (film-waits.css), drawn among them since the gallery shows the
      // real spinner (the owner, 2026-11-17).
      const icons = [...container.querySelectorAll(".ui-gallery__icons svg")].filter(
        (icon) =>
          !/warning-icon|uncertain-match-icon|still-reading-icon|watched-icon|waiting-icon/u.test(
            icon.getAttribute("class") ?? "",
          ),
      );
      expect(icons.length).toBeGreaterThan(5);
      for (const icon of icons) {
        const words = getComputedStyle(icon.parentElement ?? icon).color;
        const shapes = [...icon.querySelectorAll("path, circle, rect")];
        expect(shapes.length).toBeGreaterThan(0);
        // Each at an icon's size beside the others, the blank poster's mark a share of a poster's width.
        const { width } = boxOf(icon);
        expect(width, icon.getAttribute("class") ?? "").toBeGreaterThanOrEqual(16);
        expect(width, icon.getAttribute("class") ?? "").toBeLessThanOrEqual(48);
        for (const shape of shapes) {
          const { fill, stroke } = getComputedStyle(shape);
          expect([fill, stroke], icon.getAttribute("class") ?? "").toContain(words);
        }
      }
    });
  });

  // The owner, 2026-10-28: a list opened elsewhere "feels weird"; the menu opens at its icon.
  it.each([
    { name: "a Fire TV's Silk", width: 960, height: 480 },
    { name: "a phone", width: 390, height: 740 },
  ])("opens the menu at its icon, inside the screen, on $name", async ({ width, height }) => {
    await page.viewport(width, height);
    await drawn(
      <AppShell
        isAdmin={true}
        canHostWatchTogether={true}
        currentScreen="browse"
        onSignOut={() => undefined}
        signedInAs={{ name: "owner", deviceName: undefined }}
      >
        <p>screen</p>
      </AppShell>,
      async ({ container }) => {
        await userEvent.click(page.getByRole("button", { name: "Menu" }));
        const [menu, icon] = [
          boxOf(container.querySelector("dialog")),
          boxOf(container.querySelector(".app-shell__menu-button")),
        ];
        const roundingPx = 1;
        expect(menu.left).toBeLessThanOrEqual(icon.right + roundingPx);
        expect(menu.right).toBeGreaterThanOrEqual(icon.left - roundingPx);
        expect(menu.top).toBeLessThanOrEqual(icon.bottom + roundingPx);
        expect(menu.bottom).toBeGreaterThanOrEqual(icon.top - roundingPx);
        expect(menu.left).toBeGreaterThanOrEqual(0);
        expect(menu.top).toBeGreaterThanOrEqual(0);
        expect(menu.right).toBeLessThanOrEqual(width);
        expect(menu.bottom).toBeLessThanOrEqual(height);
      },
    );
  });

  it("keeps every place of the open menu on the screen of a Fire TV's Silk, Sign out the last", async () => {
    // Silk's page on a Fire TV is 960 by 480 below its address bar: an admin's full menu ran past its
    // bottom, Sign out with it, out of the remote's sight (the owner's Fire TV, 2026-10-27).
    await page.viewport(960, 480);
    const shell = (
      <AppShell
        isAdmin={true}
        canHostWatchTogether={true}
        currentScreen="browse"
        onSignOut={() => undefined}
        signedInAs={{ name: "owner", deviceName: "Silk on Fire TV" }}
        showsDeveloperPages={true}
        onSwitchHousehold={() => undefined}
      >
        <p>screen</p>
      </AppShell>
    );
    // The menu's height is capped by the banner's, which the page keeps once a resize observer has
    // measured it (useBannerHeight): none left from another test, and none read before it is kept.
    document.documentElement.style.removeProperty("--banner-height");
    await drawn(shell, async ({ container }) => {
      await expect
        .poll(() => document.documentElement.style.getPropertyValue("--banner-height"))
        .not.toBe("");
      await userEvent.click(page.getByRole("button", { name: "Menu" }));
      const menu = container.querySelector("dialog");
      if (menu === null) {
        throw new Error("the shell's menu does not open");
      }
      // Laid out open before a place is focused: Firefox scrolls a focused place into view in the
      // layout it has, which the opening has not reached yet in the same task. Its box at rest, not a
      // frame on: however many frames the opening takes here.
      await measuredAtRest(expect, () => [boxOf(menu).top, boxOf(menu).height]);
      const places = [...menu.querySelectorAll<HTMLElement>('ul a, ul button, ul [role="button"]')];
      expect(places.at(-1)?.textContent).toBe("Sign out");
      // A pop-up, no Close of its own (the owner, 2026-11-02; D408 §2).
      expect(menu.querySelector(':is(button, [role=button])[aria-label="Close"]')).toBeNull();
      for (const place of places) {
        place.focus();
        const box = boxOf(place);
        expect(box.top, place.textContent).toBeGreaterThanOrEqual(0);
        expect(box.bottom, place.textContent).toBeLessThanOrEqual(window.innerHeight);
      }
    });
  });

  // The owner's Fire TV, 2026-10-29: "The menu opens up partially scrolled down (I see from Needs a
  // match to Device tests) rather than showing from the top of the list." A menu has no choice to lay
  // over its icon, the page it is on among its places or not.
  it.each(["browse", "jobs"] as const)(
    "opens the menu from its top on a Fire TV's Silk, its first place focused, on the %s page",
    async (currentScreen) => {
      await page.viewport(960, 480);
      document.documentElement.style.removeProperty("--banner-height");
      await drawn(
        <AppShell
          isAdmin={true}
          canHostWatchTogether={true}
          currentScreen={currentScreen}
          onSignOut={() => undefined}
          signedInAs={{ name: "owner", deviceName: "Silk on Fire TV" }}
          showsDeveloperPages={true}
          onSwitchHousehold={() => undefined}
        >
          <p>screen</p>
        </AppShell>,
        async ({ container }) => {
          await expect
            .poll(() => document.documentElement.style.getPropertyValue("--banner-height"))
            .not.toBe("");
          await userEvent.click(page.getByRole("button", { name: "Menu" }));
          const menu = container.querySelector("dialog");
          const places = menu?.querySelector<HTMLElement>(".list-box");
          const first = menu?.querySelector<HTMLElement>('ul a, ul button, ul [role="button"]');
          // Focus arrived and the list at rest, not a frame on: however many frames this takes.
          await expect.poll(() => document.activeElement).toBe(first);
          await measuredAtRest(expect, () => ({
            scrollTop: places?.scrollTop,
            menu: [boxOf(menu).top, boxOf(menu).height],
          }));
          expect(places?.scrollTop).toBe(0);
          expect(document.activeElement).toBe(first);
          expect(boxOf(menu).top).toBeGreaterThanOrEqual(0);
          expect(boxOf(first).top).toBeGreaterThanOrEqual(boxOf(places).top);
        },
      );
    },
  );

  // The owner, 2026-10-28: "the drop-down menu should be modal".
  it("takes a press outside the open menu itself, closing it and pressing nothing under it", async () => {
    await page.viewport(960, 480);
    const services = testServices("token", "/browse?library=1");
    const mounted = await mount(
      withServices(
        <AppShell
          isAdmin={true}
          canHostWatchTogether={true}
          currentScreen="browse"
          onSignOut={() => undefined}
          signedInAs={{ name: "owner", deviceName: undefined }}
        >
          <p>screen</p>
        </AppShell>,
        services,
      ),
    );
    try {
      await userEvent.click(page.getByRole("button", { name: "Menu" }));
      const series = boxOf(
        mounted.container.querySelector(".app-shell__watching .app-shell__place-icon"),
      );
      const dialog = mounted.container.querySelector("dialog");
      // What a press at the Libraries place reaches is the menu's backdrop, its own dialog.
      const pressed = document.elementFromPoint(
        series.left + series.width / 2,
        series.top + series.height / 2,
      );
      expect(pressed).toBe(dialog);
      if (pressed instanceof HTMLElement) {
        pressed.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            clientX: series.left + series.width / 2,
            clientY: series.top + series.height / 2,
          }),
        );
      }
      await expect.poll(() => mounted.container.querySelector("dialog")).toBeNull();
      expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
    } finally {
      mounted.unmount();
      await page.viewport(1280, 720);
    }
  });

  // The owner, 2026-10-30: "Selecting 'sign out' should open a confirmation." A remote answers it as
  // any other modal: focus in the question on Cancel, first, its Sign out marked dangerous (D421), and
  // Back (Escape) declining it.
  it("asks before it signs out, focus in the question, Escape keeping the person in", async () => {
    let signedOut = 0;
    await drawn(
      <AppShell
        isAdmin={false}
        canHostWatchTogether={false}
        currentScreen="browse"
        onSignOut={() => {
          signedOut += 1;
        }}
        signedInAs={{ name: "owner", deviceName: undefined }}
      >
        <p>screen</p>
      </AppShell>,
      async (mounted) => {
        const asked = (): Element | null =>
          mounted.container.querySelector('dialog[aria-label="Sign out of this device?"]');
        await userEvent.click(page.getByRole("button", { name: "Menu" }));
        await userEvent.click(page.getByRole("button", { name: "Sign out" }));
        await expect.poll(asked).not.toBeNull();
        expect(asked()?.contains(document.activeElement)).toBe(true);
        await userEvent.keyboard("{Escape}");
        await expect.poll(asked).toBeNull();
        expect(signedOut).toBe(0);
        await userEvent.click(page.getByRole("button", { name: "Menu" }));
        await userEvent.click(page.getByRole("button", { name: "Sign out" }));
        await expect.poll(asked).not.toBeNull();
        expect(document.activeElement?.textContent).toBe("Cancel");
        await userEvent.keyboard("{ArrowRight}");
        expect(document.activeElement?.textContent).toBe("Sign out");
        // Activated by click(), not by Enter: Enter's click is the browser's own, not the shell's,
        // and a loaded machine's Firefox now and then never dispatches it (idiosyncrasies.md,
        // "Firefox now and then drops the click of an Enter on a button").
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.click();
        }
        await vi.waitFor(() => {
          expect(signedOut).toBe(1);
        });
      },
    );
  });
});
