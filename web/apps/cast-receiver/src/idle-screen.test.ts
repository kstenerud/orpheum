// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";

import { idleScreen, waitingWords } from "./idle-screen.ts";

/** A video whose source the test sets, telling its watchers by the event a browser would. */
function aVideo(): {
  readonly video: HTMLVideoElement;
  readonly stand: (source: string, event: string) => void;
} {
  const video = document.createElement("video");
  let source = "";
  Object.defineProperty(video, "currentSrc", { get: () => source });
  Object.defineProperty(video, "readyState", { get: () => (source === "" ? 0 : 4) });
  return {
    video,
    stand: (now, event) => {
      source = now;
      video.dispatchEvent(new Event(event));
    },
  };
}

describe("the receiver's idle screen (D821)", () => {
  it("shows Orpheum's wordmark and that it waits while nothing is on the video, and hides while a film is", () => {
    const { video, stand } = aVideo();
    const screen = idleScreen(video);
    expect(screen.hidden).toBe(false);
    expect(screen.querySelector("img")?.getAttribute("alt")).toBe("Orpheum");
    expect(screen.querySelector("img")?.getAttribute("src")).toMatch(/orpheum-logo/u);
    expect(screen.textContent).toBe(waitingWords);
    stand("blob:https://core.example/7", "loadstart");
    expect(screen.hidden).toBe(true);
    stand("blob:https://core.example/7", "pause");
    expect(screen.hidden).toBe(true);
    // The film taken off at its end, with nothing next: the TV says it waits again.
    stand("", "emptied");
    expect(screen.hidden).toBe(false);
  });
});
