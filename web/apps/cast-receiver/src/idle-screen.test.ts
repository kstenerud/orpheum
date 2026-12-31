// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import { endedCoveredAfterMs, idleScreen } from "./idle-screen.ts";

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
    expect(screen.textContent).toBe("Waiting for something to play");
    stand("blob:https://core.example/7", "loadstart");
    expect(screen.hidden).toBe(true);
    stand("blob:https://core.example/7", "pause");
    expect(screen.hidden).toBe(true);
    // The film taken off at its end, with nothing next: the TV says it waits again.
    stand("", "emptied");
    expect(screen.hidden).toBe(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("covers a film played to its end once it has stood so for 30 s, and goes as a film plays again (D821 §5)", () => {
    vi.useFakeTimers();
    const { video, stand } = aVideo();
    const screen = idleScreen(video);
    stand("blob:https://core.example/7", "loadstart");
    stand("blob:https://core.example/7", "pause");
    stand("blob:https://core.example/7", "ended");
    vi.advanceTimersByTime(endedCoveredAfterMs - 1);
    expect(screen.hidden).toBe(true);
    vi.advanceTimersByTime(1);
    expect(screen.hidden).toBe(false);
    // The caster's Up next taken: the next episode loads, and the screen goes.
    stand("blob:https://core.example/8", "loadstart");
    expect(screen.hidden).toBe(true);
    vi.advanceTimersByTime(endedCoveredAfterMs);
    expect(screen.hidden).toBe(true);
  });

  it("does not cover a film played again from its end within the 30 s (D821 §5)", () => {
    vi.useFakeTimers();
    const { video, stand } = aVideo();
    const screen = idleScreen(video);
    stand("blob:https://core.example/7", "loadstart");
    stand("blob:https://core.example/7", "ended");
    vi.advanceTimersByTime(endedCoveredAfterMs / 2);
    stand("blob:https://core.example/7", "play");
    vi.advanceTimersByTime(endedCoveredAfterMs);
    expect(screen.hidden).toBe(true);
  });
});
