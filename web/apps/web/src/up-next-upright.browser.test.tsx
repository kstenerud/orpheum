// SPDX-License-Identifier: MPL-2.0

/**
 * Where the Up next card sits on a phone held upright, as a real browser lays it out: over the
 * picture, in its bottom-right corner (P21), all of it inside the picture. The card once ran off the
 * screen's left edge, its words' first letters cut off (the owner, 2026-12-04).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { uprightQuery } from "./device-description.ts";
import {
  forgetAutoplays,
  noteAutoplayed,
  stillWatchingAfterAutoplays,
} from "./still-watching-run.ts";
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
  forgetAutoplays();
  vi.restoreAllMocks();
});

/**
 * Makes the device a finger's, as a phone's is: upright wherever the window is taller than wide. Its
 * screen says nothing of how it is turned, so the window's shape is asked (device-description.ts isScreenUpright):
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
  const video = await nearItsEndAt(width, height, episodeName);
  await expect
    .poll(() => {
      video.dispatchEvent(new Event("timeupdate"));
      return document.querySelector(".phone-player__offers .offer-card") !== null;
    })
    .toBe(true);
}

/** The Play page at a screen's size, its film ten seconds from its end, what plays next asked for. */
async function nearItsEndAt(
  width: number,
  height: number,
  episodeName: string,
): Promise<HTMLVideoElement> {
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
  return video;
}

describe("Still watching? on a phone held upright (D787, P21)", () => {
  it("asks Still watching? wholly inside the picture, none of it in the panel", async () => {
    for (let each = 0; each < stillWatchingAfterAutoplays; each += 1) {
      noteAutoplayed();
    }
    const video = await nearItsEndAt(390, 844, "Bag");
    Object.defineProperty(video, "currentTime", { configurable: true, get: () => 600 });
    Object.defineProperty(video, "ended", { configurable: true, get: () => true });
    await expect
      .poll(() => {
        video.dispatchEvent(new Event("ended"));
        return document.querySelector(".still-watching") !== null;
      })
      .toBe(true);
    const picture = boxOf(".film-player__stage");
    const card = boxOf(".still-watching .offer-card");
    expect(card.left).toBeGreaterThanOrEqual(picture.left);
    expect(card.top).toBeGreaterThanOrEqual(picture.top);
    expect(card.right).toBeLessThanOrEqual(picture.right);
    expect(card.bottom).toBeLessThanOrEqual(picture.bottom);
    expect(document.querySelector(".phone-player__panel .still-watching")).toBeNull();
  });
});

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
    it(`lies wholly inside the picture, in its bottom-right corner, its words without the still, at ${String(width)}×${String(height)}, with ${named} (P21)`, async () => {
      await upNextOfferedAt(width, height, episodeName);
      const picture = boxOf(".film-player__stage");
      const card = boxOf(".phone-player__offers .offer-card");
      expect(picture.left).toBeGreaterThanOrEqual(0);
      expect(picture.right).toBeLessThanOrEqual(width);
      expect(card.left).toBeGreaterThanOrEqual(picture.left);
      expect(card.top).toBeGreaterThanOrEqual(picture.top);
      expect(picture.right - card.right).toBeCloseTo(12, 0);
      expect(picture.bottom - card.bottom).toBeCloseTo(12, 0);
      expect(document.querySelector(".page-controls .offer-card")).toBeNull();
      const still = document.querySelector(".phone-player__offers .offer-card__still");
      expect(still === null || still.getBoundingClientRect().width === 0).toBe(true);
      // Its words too: the number and the name start inside the card, none of them cut off.
      const words = boxOf(".phone-player__offers .offer-card__offer");
      expect(words.left).toBeGreaterThanOrEqual(card.left);
      expect(words.right).toBeLessThanOrEqual(card.right);
      expect(
        document.querySelector(".phone-player__offers .offer-card__offer")?.textContent,
      ).toContain(episodeName);
      // A press on it is its own, not the picture's under it.
      for (const each of document.querySelectorAll<HTMLElement>(
        ".phone-player__offers .offer-card :is(button, [role=button])",
      )) {
        const at = each.getBoundingClientRect();
        const hit = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
        expect(hit !== null && each.contains(hit), each.textContent).toBe(true);
      }
    });
  }
});
