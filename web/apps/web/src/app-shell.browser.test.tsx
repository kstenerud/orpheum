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
import { PosterGrid } from "./browse.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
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

describe("the shell, laid out by a real browser", () => {
  // On a television, as these were first laid out; its navigation's own layout is
  // navigation-television.browser.test.tsx's.
  beforeEach(() => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
  });
  afterEach(() => {
    vi.restoreAllMocks();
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
});

describe("the shell's Sign out, in a real browser", () => {
  // The owner, 2026-10-30: "Selecting 'sign out' should open a confirmation." A remote answers it as
  // any other modal: focus in the question on Cancel, first, its Sign out marked dangerous (D421), and
  // Back (Escape) declining it.
  it("asks before it signs out, focus in the question, Escape keeping the person in", async () => {
    await page.viewport(1280, 720);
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
        await userEvent.click(page.getByRole("button", { name: "Account" }));
        await userEvent.click(page.getByRole("menuitem", { name: "Sign out" }));
        await expect.poll(asked).not.toBeNull();
        expect(asked()?.contains(document.activeElement)).toBe(true);
        await userEvent.keyboard("{Escape}");
        await expect.poll(asked).toBeNull();
        expect(signedOut).toBe(0);
        await userEvent.click(page.getByRole("button", { name: "Account" }));
        await userEvent.click(page.getByRole("menuitem", { name: "Sign out" }));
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
