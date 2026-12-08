// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as laterScreens from "./later-screens.tsx";
import {
  aheadSteps,
  isFilmAndSeriesLoaded,
  isPlayLoaded,
  playAheadOfAListAfterMs,
  resetLazyScreensForTests,
} from "./later-screens.tsx";
import { loadsWhenIdle } from "./later-screens-ahead.ts";
import { mount } from "./test-dom.tsx";

/** Every screen's exported name, read fresh each time so a snapshot is the reference at that call. */
const screenNames = ["Title", "Series", "Play", "TogetherViewer", "Settings", "UiGallery"] as const;

describe("resetLazyScreensForTests (the shared module state note, test-architecture-2026-10-26.md)", () => {
  it("gives every screen a fresh React.lazy wrapper, not the one an earlier test already resolved", () => {
    const before = screenNames.map((name) => laterScreens[name]);
    resetLazyScreensForTests();
    const after = screenNames.map((name) => laterScreens[name]);
    for (const [index, name] of screenNames.entries()) {
      expect(after[index], `${name} should be a new wrapper`).not.toBe(before[index]);
    }
  });

  it("is called by test-dom's mount(), so a test never passes only because an earlier one in its file warmed the same screen", async () => {
    const before = laterScreens.Title;
    const mounted = await mount(createElement("div"));
    expect(laterScreens.Title).not.toBe(before);
    mounted.unmount();
  });
});

// A Play pressed on a list drew its page at once and asked for its playback 290 ms later: React
// shows a page that waited on its code no sooner than 300 ms after its placeholder (2026-12-06).
describe("the code a list of films and series loads ahead (D623 §3)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is its pages' first, then Play's once its posters have had their time", async () => {
    resetLazyScreensForTests();
    const [pages, playLater, ...more] = aheadSteps("film-and-series");
    expect(more).toEqual([]);
    expect(pages?.afterMs).toBeLessThan(playAheadOfAListAfterMs);
    expect(playLater?.afterMs).toBe(playAheadOfAListAfterMs);
    await Promise.all(pages?.screens.map((screen) => screen.preload()) ?? []);
    expect([isFilmAndSeriesLoaded(), isPlayLoaded()]).toEqual([true, false]);
    await Promise.all(playLater?.screens.map((screen) => screen.preload()) ?? []);
    expect(isPlayLoaded()).toBe(true);
  });

  it("asks for a step's code once its time has passed, and never for a page left before", () => {
    vi.useFakeTimers();
    const preload = vi.fn(() => Promise.resolve());
    const step = {
      screens: [{ isLoaded: () => false, preload }],
      afterMs: playAheadOfAListAfterMs,
    };
    loadsWhenIdle(step);
    vi.advanceTimersByTime(playAheadOfAListAfterMs - 1);
    expect(preload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(preload).toHaveBeenCalledTimes(1);

    const stop = loadsWhenIdle(step);
    stop();
    vi.advanceTimersByTime(60_000);
    expect(preload).toHaveBeenCalledTimes(1);
  });
});
