// SPDX-License-Identifier: MPL-2.0

/**
 * A television's Play page laid out by a real browser: its player fills the window, whatever the
 * browser's full screen (D418 §1), the picture from edge to edge and square (D825).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { onTelevision } from "./test-television.ts";
import { directDecision } from "./test-fixtures.ts";
import {
  filmDetail,
  mountApp,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
} from "./test-walk.tsx";

onTelevision({ vi, beforeEach, afterEach });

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
});

// D825: a television's picture had the card's rounded corners at the window's, where a film of the
// screen's shape reaches them.
describe("a television's Play page (D825)", () => {
  it("fills the window with the picture, edge to edge, its corners square, the film drawn whole", async () => {
    await page.viewport(1280, 720);
    const mounted = await mountApp(walkServices(filmToPlay, "/play/1030"));
    walking = mounted;
    await expect.poll(() => mounted.isVideoFailureHeard()).toBe(true);
    const root = document.documentElement;
    const stage = document.querySelector<HTMLElement>(".film-player__stage")!;
    const video = document.querySelector("video")!;
    await expect.poll(() => stage.getBoundingClientRect().height).toBe(root.clientHeight);
    const box = video.getBoundingClientRect();
    expect(box.top).toBe(0);
    expect(box.left).toBe(0);
    expect(box.right).toBe(root.clientWidth);
    expect(box.bottom).toBe(root.clientHeight);
    expect(getComputedStyle(stage).borderRadius).toBe("0px");
    expect(getComputedStyle(video).borderRadius).toBe("0px");
    expect(getComputedStyle(video).objectFit).toBe("contain");
  });
});
