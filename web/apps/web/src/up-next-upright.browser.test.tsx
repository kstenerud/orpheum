// SPDX-License-Identifier: MPL-2.0

/**
 * Where the Up next card sits on a phone held upright, as a real browser lays it out: in the
 * controls' panel under the picture, all of it on the screen and inside the panel. The card ran off
 * the screen's left edge there, its words' first letters cut off (the owner, 2026-12-04).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { uprightQuery } from "./input-mode.ts";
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

/**
 * File 1030's page and playback, whose media the test does not serve, and the third episode
 * of the first season after it, named episodeName.
 */
const filmToPlay = (episodeName: string): WalkAnswers => ({
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /items/103": filmDetail(103, "Film 3"),
  "POST /playback": directDecision({
    titleName: "Film 3",
    plays: { itemId: 103, kind: "film", libraryId: 1 },
    url: "/no-such-media",
  }),
  "GET /files/1030/up-next": {
    upNext: {
      episode: {
        itemId: 104,
        fileId: 1040,
        name: episodeName,
        groupNumber: 1,
        numberInGroup: 3,
        isPartway: false,
      },
      ordering: "aired",
    },
  },
});

/** A name longer than a phone's width holds on one line, the stand-in word over and over. */
const longName = Array.from({ length: 16 }, () => "Bag").join(" ");

let walking: Walking | undefined;

afterEach(() => {
  walking?.unmount();
  walking = undefined;
  vi.restoreAllMocks();
});

/**
 * Makes the device a finger's, as a phone's is: upright wherever the window is taller than wide. Its
 * screen says nothing of how it is turned, so the window's shape is asked (input-mode.ts isUpright):
 * a test's screen is a computer's, on its side.
 */
function heldByAFinger(): void {
  vi.spyOn(Screen.prototype, "orientation", "get").mockReturnValue(
    undefined as unknown as ScreenOrientation,
  );
  const own = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const list = own(query);
    if (query === uprightQuery) {
      const isTall = own("(orientation: portrait)").matches;
      Object.defineProperty(list, "matches", { get: () => isTall });
    }
    return list;
  });
}

/** The Play page at a screen's size, its film ten seconds from its end, Up next offered. */
async function upNextOfferedAt(width: number, height: number, episodeName: string): Promise<void> {
  heldByAFinger();
  await page.viewport(width, height);
  const heard: string[] = [];
  const mounted = await mountApp(walkServices(filmToPlay(episodeName), "/play/1030", heard));
  walking = mounted;
  await expect.poll(() => isDrawn("video")).toBe(true);
  const video = document.querySelector("video");
  if (video === null) {
    throw new Error("the player draws no video");
  }
  await expect.poll(() => mounted.isVideoFailureHeard()).toBe(true);
  Object.defineProperty(video, "duration", { configurable: true, get: () => 600 });
  Object.defineProperty(video, "currentTime", { configurable: true, get: () => 590 });
  Object.defineProperty(video, "paused", { configurable: true, get: () => false });
  // What plays next is asked for once the film has played (up-next.tsx).
  await expect
    .poll(() => {
      video.dispatchEvent(new Event("playing"));
      return heard.includes("GET /files/1030/up-next");
    })
    .toBe(true);
  await expect
    .poll(() => {
      video.dispatchEvent(new Event("timeupdate"));
      return document.querySelector(".page-controls .offer-card") !== null;
    })
    .toBe(true);
}

/** Where the page draws part (a selector); it fails the test when there is none. */
function boxOf(part: string): DOMRect {
  const element = document.querySelector(part);
  if (element === null) {
    throw new Error(`no ${part}`);
  }
  return element.getBoundingClientRect();
}

describe("Up next on a phone held upright", () => {
  for (const [width, height, episodeName, named] of [
    [412, 915, "Bag", "a short name"],
    [360, 780, "Bag", "a short name"],
    [412, 915, longName, "a name longer than a line"],
  ] as const) {
    it(`lies wholly on the screen and inside the controls' panel at ${String(width)}×${String(height)}, with ${named}`, async () => {
      await upNextOfferedAt(width, height, episodeName);
      const panel = boxOf(".page-controls");
      const card = boxOf(".page-controls .offer-card");
      expect(panel.left).toBeGreaterThanOrEqual(0);
      expect(panel.right).toBeLessThanOrEqual(width);
      expect(card.left).toBeGreaterThanOrEqual(panel.left);
      expect(card.right).toBeLessThanOrEqual(panel.right);
      // Its words too: the number and the name start inside the card, none of them cut off.
      const words = boxOf(".page-controls .offer-card__offer");
      expect(words.left).toBeGreaterThanOrEqual(card.left);
      expect(words.right).toBeLessThanOrEqual(card.right);
      expect(document.querySelector(".page-controls .offer-card__offer")?.textContent).toContain(
        episodeName,
      );
    });
  }
});
