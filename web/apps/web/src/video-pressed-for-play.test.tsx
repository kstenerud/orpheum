// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { Play } from "./play.tsx";
import { resumes } from "./router.ts";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import {
  followPressesOfPlay,
  forgetVideoPressedForPlay,
  isThisIos,
  pressedVideoBeside,
} from "./video-pressed-for-play.ts";

/** Presses a link to href on the page, as a finger's tap does; returns the steps of each video's. */
function pressedLink(href: string): string[] {
  const steps: string[] = [];
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => {
    steps.push("play");
    return Promise.reject(new DOMException("paused", "AbortError"));
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {
    steps.push("pause");
  });
  const link = document.createElement("a");
  link.setAttribute("href", href);
  link.textContent = "Play";
  document.body.append(link);
  link.addEventListener("click", (event) => {
    event.preventDefault(); // the app's Link follows it; here nothing does
    steps.push("followed");
  });
  link.click();
  link.remove();
  return steps;
}

/** The Play page drawn, for a film that plays its own file. */
let mounted: Mounted | undefined = undefined;

/** Whether the Play page, drawn, plays in its own video or in one kept for it. */
async function playPageVideo(): Promise<"own" | "kept" | "none"> {
  mounted?.unmount();
  mounted = await mount(
    withServices(
      <Play fileId={2} start={resumes} />,
      servedBy({
        "POST /playback": [200, directDecision()],
        "GET /files/2/waits": [200, {}],
        "GET /files/2/up-next": [200, {}],
        "GET /files/2/trickplay": [404, {}],
        "GET /files/2/availability": [200, {}],
        "PUT /playback/t/wants": [204, null],
        "POST /playback/t/report": [200, {}],
        "DELETE /playback/t": [204, null],
      }),
    ),
  );
  const stage = mounted.container.querySelector(".film-player__stage");
  if (stage?.querySelector(".film-player__kept video") instanceof HTMLVideoElement) {
    return "kept";
  }
  return stage?.querySelector("video") instanceof HTMLVideoElement ? "own" : "none";
}

describe("an iPhone's Play page, playing in the video its press readied", () => {
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    forgetVideoPressedForPlay();
    vi.restoreAllMocks();
  });

  // Chrome on an iPhone refused a start asked 0.58 s after the press (the owner, staging,
  // 2026-11-11): a video played in the press is let play later.
  it("plays and pauses two videos in the press of a link to a Play page, before the link is followed", () => {
    followPressesOfPlay(document, true);
    expect(pressedLink("/play/2")).toEqual(["play", "pause", "play", "pause", "followed"]);
  });

  // An iPhone's, whose only full screen is the video's own: inline, its page hands over to a second
  // video as every browser's does (the owner, 2026-12-11: "Yes, build both").
  it("plays and pauses two videos on an iPhone's browser too, whose only full screen is a video's own", () => {
    Object.defineProperty(HTMLVideoElement.prototype, "webkitEnterFullscreen", {
      value: () => undefined,
      configurable: true,
    });
    try {
      followPressesOfPlay(document, true);
      expect(pressedLink("/play/2")).toEqual(["play", "pause", "play", "pause", "followed"]);
    } finally {
      Reflect.deleteProperty(HTMLVideoElement.prototype, "webkitEnterFullscreen");
    }
  });

  // The next playback asked for is readied in the other while the film plays on (play-handover.ts).
  it("plays a playback in the first, and the one readied beside it in the second", () => {
    const first = document.createElement("video");
    const second = document.createElement("video");
    expect(pressedVideoBeside([first, second], undefined)).toBe(first);
    expect(pressedVideoBeside([first, second], first)).toBe(second);
    expect(pressedVideoBeside([first, second], second)).toBe(first);
  });

  it("plays its film in that video, not one of its own", async () => {
    followPressesOfPlay(document, true);
    pressedLink("/play/2");
    expect(await playPageVideo()).toBe("kept");
  });

  it("readies none for a press of a link elsewhere, nor where the browser needs none", async () => {
    followPressesOfPlay(document, true);
    expect(pressedLink("/titles/7")).toEqual(["followed"]);
    expect(await playPageVideo()).toBe("own");
    forgetVideoPressedForPlay();
    followPressesOfPlay(document, false);
    expect(pressedLink("/play/2")).toEqual(["followed"]);
    expect(await playPageVideo()).toBe("own");
  });

  it("needs it on an iPhone's or an iPad's browser, Chrome's too, and not on a Mac's or an Android's", () => {
    const chromeOnIphone =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.7462.0 Mobile/15E148 Safari/604.1";
    expect(isThisIos(chromeOnIphone)).toBe(true);
    expect(isThisIos("Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15")).toBe(
      true,
    );
    expect(
      isThisIos(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
      ),
    ).toBe(false);
    expect(isThisIos("Mozilla/5.0 (Linux; Android 14; Pixel 3a) Chrome/138.0 Mobile")).toBe(false);
  });
});
