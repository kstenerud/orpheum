// SPDX-License-Identifier: MPL-2.0

/**
 * A phone's Play page as the phone is turned (R58), in a real browser: on its side the film fills
 * the screen, and turning it upright leaves full screen.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { fillsWindowClass, toggleFullScreen } from "./film-fullscreen.ts";
import { uprightQuery } from "./device-description.ts";
import { directDecision } from "./test-fixtures.ts";
import { filmDetail, mountApp, viewer, walkServices, type Walking } from "./test-walk.tsx";

let walking: Walking | undefined;

afterEach(() => {
  walking?.unmount();
  walking = undefined;
  vi.restoreAllMocks();
});

/**
 * Makes the device a phone's: a finger its pointer, upright wherever the window is taller than wide,
 * and turned as the window's shape changes. Its screen says nothing of how it is turned, so the
 * window's shape is asked (device-description.ts isScreenUpright).
 */
function aPhone(): void {
  vi.spyOn(Screen.prototype, "orientation", "get").mockReturnValue(
    undefined as unknown as ScreenOrientation,
  );
  const own = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    if (query === uprightQuery) {
      return own("(orientation: portrait)");
    }
    return query === "(pointer: coarse)" ? own("all") : own(query);
  });
}

/** Grants full screen as a browser does, telling the page; returns what is full screen. */
function grantsFullScreen(): () => Element | null {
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
  vi.spyOn(Document.prototype, "exitFullscreen").mockImplementation(() => {
    fullScreen = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    return Promise.resolve();
  });
  return () => fullScreen;
}

/** Film 3's Play page opened at a screen's size, once its film's load has failed; its stage. */
async function playPageAt(width: number, height: number): Promise<HTMLElement> {
  await page.viewport(width, height);
  const mounted = await mountApp(
    walkServices(
      {
        "GET /me": viewer,
        "GET /client-settings": {},
        "GET /items/103": filmDetail(103, "Film 3"),
        "POST /playback": directDecision({
          titleName: "Film 3",
          plays: { itemId: 103, kind: "film", libraryId: 1 },
          url: "/no-such-media",
        }),
      },
      "/play/1030",
    ),
  );
  walking = mounted;
  await expect.poll(() => mounted.isVideoFailureHeard()).toBe(true);
  const stage = document.querySelector<HTMLElement>(".film-player__stage");
  if (stage === null) {
    throw new Error("no stage drawn");
  }
  return stage;
}

describe("a phone's player as the phone is turned (R58)", () => {
  it("fills the screen on its side, asked nothing", async () => {
    aPhone();
    const stage = await playPageAt(844, 390);
    await expect.poll(() => stage.classList.contains(fillsWindowClass)).toBe(true);
  });

  it("fills nothing upright, until full screen is asked", async () => {
    aPhone();
    const stage = await playPageAt(390, 844);
    expect(stage.classList.contains(fillsWindowClass)).toBe(false);
  });

  it("leaves full screen as it is turned upright", async () => {
    aPhone();
    const fullScreen = grantsFullScreen();
    const stage = await playPageAt(844, 390);
    toggleFullScreen(stage, document);
    await expect.poll(fullScreen).not.toBeNull();
    await page.viewport(390, 844);
    await expect.poll(fullScreen).toBeNull();
    await expect.poll(() => stage.classList.contains(fillsWindowClass)).toBe(false);
  });

  it("keeps full screen asked upright by its button, the phone not turned", async () => {
    aPhone();
    const fullScreen = grantsFullScreen();
    const stage = await playPageAt(390, 844);
    toggleFullScreen(stage, document);
    await expect.poll(fullScreen).not.toBeNull();
    await expect.poll(() => stage.classList.contains(fillsWindowClass)).toBe(true);
    expect(fullScreen()).not.toBeNull();
  });
});
