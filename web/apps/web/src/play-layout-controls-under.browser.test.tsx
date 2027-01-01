// SPDX-License-Identifier: MPL-2.0

/**
 * The Play page with its controls under the picture, laid out by a real browser: held upright, or in
 * any window under 600 px wide (R42), the picture takes all the room above the controls, edge to
 * edge and square, and the controls run from side to side (D825).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page } from "vitest/browser";

import { uprightQuery } from "./device-description.ts";
import { directDecision } from "./test-fixtures.ts";
import {
  filmDetail,
  mountApp,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
} from "./test-walk.tsx";

/** Film 3's page and its file's playback, whose media the walk does not serve. */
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

let walking: Walking | undefined;

afterEach(() => {
  walking?.unmount();
  walking = undefined;
  vi.restoreAllMocks();
});

/**
 * Makes the device a finger's, as a phone's is: upright wherever the window is taller than wide
 * (device-description.ts isScreenUpright), a test's screen being a computer's, on its side.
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

/**
 * The Play page at a screen's size once its film's load has failed and the page has heard it, the
 * notes of the failure put away, as playing; returns its stage.
 */
async function playingAt(width: number, height: number): Promise<HTMLElement> {
  await page.viewport(width, height);
  const mounted = await mountApp(walkServices(filmToPlay, "/play/1030"));
  walking = mounted;
  await expect.poll(() => mounted.isVideoFailureHeard()).toBe(true);
  const put = document.createElement("style");
  put.textContent = ".play > .status-line { display: none; }";
  document.head.append(put);
  onTestFinished(() => {
    put.remove();
  });
  return document.querySelector<HTMLElement>(".film-player__stage")!;
}

// D825: before, the picture was a rounded card in the page's margins at the film's shape, and the
// controls a rounded panel 16 px in from the sides.
describe("the Play page with its controls under the picture (D825)", () => {
  for (const [layout, width, height, isTouched] of [
    ["a phone held upright", 390, 844, true],
    ["a computer's window 420 px wide, under a mouse", 420, 900, false],
  ] as const) {
    it(`gives the picture all the room above the controls, edge to edge and square, the controls from side to side and square, on ${layout}`, async () => {
      if (isTouched) {
        heldByAFinger();
      }
      const stage = await playingAt(width, height);
      const root = document.documentElement;
      expect(document.querySelector(".player-overlay")).toBeNull();
      const controls = document.querySelector<HTMLElement>(".page-controls")!;
      await expect
        .poll(() => controls.getBoundingClientRect().top - stage.getBoundingClientRect().bottom)
        .toBe(0);
      const box = stage.getBoundingClientRect();
      expect(box.top).toBe(0);
      expect(box.left).toBe(0);
      expect(box.right).toBe(root.clientWidth);
      const video = document.querySelector("video")!;
      expect(video.getBoundingClientRect().toJSON()).toEqual(box.toJSON());
      expect(getComputedStyle(stage).borderRadius).toBe("0px");
      expect(getComputedStyle(video).borderRadius).toBe("0px");
      expect(getComputedStyle(video).objectFit).toBe("contain");
      const panel = controls.querySelector<HTMLElement>(".phone-player__panel")!;
      const panelBox = panel.getBoundingClientRect();
      expect(panelBox.left).toBe(0);
      expect(panelBox.right).toBe(root.clientWidth);
      expect(getComputedStyle(panel).borderRadius).toBe("0px");
      expect(root.scrollHeight).toBe(root.clientHeight);
    });
  }
});
