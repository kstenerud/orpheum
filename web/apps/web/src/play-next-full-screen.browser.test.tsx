// SPDX-License-Identifier: MPL-2.0

/**
 * The Play page's full screen across the next or previous episode in a real browser: Next and
 * Previous draw the Play page again for the other file, and full screen held by the page's own
 * stage ended as that stage went (the owner, 2026-11-05: "Pressing next or previous episode while in
 * fullscreen removes fullscreen"). The browser's full screen itself is not made here: a real
 * full-screen window outlasts its test file (idiosyncrasies.md), so what is asked to go full screen
 * is recorded instead, and it must outlive the page drawn again.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { resumes } from "./router.ts";
import { fillsWindowClass, followFillsWindow, toggleFullScreen } from "./film-fullscreen.ts";
import { directDecision } from "./test-fixtures.ts";
import {
  filmDetail,
  isDrawn,
  mountApp,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
} from "./test-walk.tsx";

/** The full-screen button, found by its name as a viewer finds it. */
const FULL_SCREEN =
  '[role=button]:is([aria-label="Full screen"], [aria-label="Leave full screen"])';

/** A film's page and its file's playback, whose media the test does not serve. */
const filmToPlay: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /items/103": filmDetail(103, "Film 3"),
  "POST /playback": directDecision({
    titleName: "Film 3",
    plays: { itemId: 103, kind: "film", libraryId: 1 },
    url: "/no-such-media",
  }),
};

/** A Fire TV's Silk, as the device names itself: a television's browser. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

/** Grants every ask for full screen, making none, and answers what was asked, in order. */
function recordFullScreenAsks(): Element[] {
  const asked: Element[] = [];
  vi.spyOn(Element.prototype, "requestFullscreen").mockImplementation(function (this: Element) {
    asked.push(this);
    return Promise.resolve();
  });
  return asked;
}

describe("the Play page in full screen, as Next or Previous plays another file", () => {
  let walking: Walking | undefined;
  let stopFollowing: (() => void) | undefined;
  afterEach(() => {
    stopFollowing?.();
    stopFollowing = undefined;
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  it("asks full screen of what the next file's Play page keeps, the page, not the stage that goes", async () => {
    const asked = recordFullScreenAsks();
    // A window narrower than the rail's 600 px, as that phone's.
    await page.viewport(599, 800);
    const services = walkServices(filmToPlay, "/play/1030");
    walking = await mountApp(services);
    // Once its load has failed, as it does with no media served, the player changes nothing more.
    await expect.poll(() => walking?.isVideoFailureHeard()).toBe(true);
    expect(document.querySelector("video")?.error?.code).toBeDefined();
    const stage = document.querySelector(".film-player__stage");
    // In the window, Full screen is the pad's under the film (D753 §1), the overlay being full screen's.
    const fullScreen = (): HTMLButtonElement | null =>
      document.querySelector<HTMLButtonElement>(`.page-controls ${FULL_SCREEN}`);
    await expect.poll(fullScreen).not.toBeNull();
    fullScreen()?.click();
    await expect.poll(() => asked.length).toBe(1);
    // Next's own move (up-next.tsx): the Play page drawn again, for the other file.
    services.navigation.replace({ screen: "play", fileId: 1040, start: resumes });
    await expect.poll(() => document.querySelector(".film-player__stage")).not.toBe(stage);
    await expect.poll(() => isDrawn("video")).toBe(true);
    expect(stage?.isConnected).toBe(false);
    expect(asked[0]?.isConnected).toBe(true);
    expect(asked[0]).toBe(document.documentElement);
  });

  it("asks full screen of the page as a television's player opens, which Up next's press then leaves full screen", async () => {
    // The owner, production, 2026-11-28: OK on a Fire TV's Up next went to the title's page. The
    // player asked its own stage full screen as it opened; Up next's press took that stage away,
    // put the next one full screen, and Silk left full screen a moment after, heard as Back.
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    const asked = recordFullScreenAsks();
    await page.viewport(1280, 720);
    walking = await mountApp(walkServices(filmToPlay, "/play/1030"));
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toBe(document.documentElement);
  });

  it("fills the window as a player opens in a window that fills the screen, asking no full screen, its button moving to the page's layout and back (D862)", async () => {
    // The owner's Mac, 2026-12-14: in a full-screen window, Esc took the film out of the page's
    // full screen instead of going Back; asked for none, Esc is Back.
    const realMatchMedia = window.matchMedia.bind(window);
    // "all" matches everywhere: the display mode's query answered as a full-screen browser does.
    vi.spyOn(window, "matchMedia").mockImplementation((query) =>
      realMatchMedia(query === "(display-mode: fullscreen)" ? "all" : query),
    );
    const asked = recordFullScreenAsks();
    await page.viewport(1280, 800);
    walking = await mountApp(walkServices(filmToPlay, "/play/1030"));
    const isFilling = (): boolean | undefined =>
      document.querySelector(".film-player__stage")?.classList.contains(fillsWindowClass);
    await expect.poll(isFilling).toBe(true);
    const button = (): HTMLElement | null => document.querySelector<HTMLElement>(FULL_SCREEN);
    await expect.poll(() => button()?.getAttribute("aria-label")).toBe("Leave full screen");
    button()?.click();
    await expect.poll(isFilling).toBe(false);
    await expect.poll(() => button()?.getAttribute("aria-label")).toBe("Full screen");
    button()?.click();
    await expect.poll(isFilling).toBe(true);
    expect(asked).toEqual([]);
  });

  it("draws none of the shell's navigation as the next file's Play page waits for its playback", async () => {
    // The owner, 2026-11-14, VQ267 on the Android phone: "whenever it switches to the next or
    // previous video I see a brief flash of the orpheum top bar". That bar is a phone's tabs now
    // (D722 §1), which no Play page draws (D722 §12): nor may the page between two.
    let fullScreen: Element | null = null;
    vi.spyOn(Document.prototype, "fullscreenElement", "get").mockImplementation(() => fullScreen);
    const grant = (asked: Element): Promise<void> => {
      fullScreen = asked;
      document.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    };
    vi.spyOn(Element.prototype, "requestFullscreen").mockImplementation(function (this: Element) {
      return grant(this);
    });
    // A window narrower than the rail's 600 px, as that phone's.
    await page.viewport(599, 800);
    const services = walkServices(filmToPlay, "/play/1030");
    walking = await mountApp(services);
    await expect.poll(() => walking?.isVideoFailureHeard()).toBe(true);
    expect(document.querySelector("video")?.error?.code).toBeDefined();
    const stage = document.querySelector(".film-player__stage");
    toggleFullScreen(stage, document);
    const isNavigationShown = (): boolean =>
      [...document.querySelectorAll(".navigation")].some(
        (part) => getComputedStyle(part).visibility !== "hidden",
      );
    expect(isNavigationShown()).toBe(false);
    // At each change of what fills the window, whether any of it showed.
    const navigationShown: boolean[] = [];
    stopFollowing = followFillsWindow(() => {
      navigationShown.push(isNavigationShown());
    });
    services.navigation.replace({ screen: "play", fileId: 1040, start: resumes });
    await expect.poll(() => stage?.isConnected).toBe(false);
    await expect.poll(() => walking?.isVideoFailureHeard()).toBe(true);
    expect(document.querySelector("video")?.error?.code).toBeDefined();
    await expect.poll(() => document.querySelectorAll(".film-player__stage").length).toBe(1);
    expect(navigationShown.length).toBeGreaterThan(0);
    expect(navigationShown).not.toContain(true);
    expect(isNavigationShown()).toBe(false);
  });
});
