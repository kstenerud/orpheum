// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { PlayReporter } from "@orpheum/player";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { storageThatNeverThrows, type StringStorage } from "./browser-storage.ts";
import { noteDecisionTimes } from "./decision-times.ts";
import { reportVideoEvents } from "./play-state-video-events.ts";
import {
  keepStartNeeded,
  longestStartKeptMs,
  neededMsKey,
  seekNeededMemory,
  seekNeededMsKey,
  startNeededMemory,
} from "./start-needed.ts";

/** A storage in memory, holding what is set on it. */
function heldStorage(): {
  readonly storage: () => StringStorage;
  readonly held: Map<string, string>;
} {
  const held = new Map<string, string>();
  const storage: StringStorage = {
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => {
      held.set(key, value);
    },
    removeItem: (key) => {
      held.delete(key);
    },
  };
  return { storage: () => storage, held };
}

/** A storage the browser refuses: every call throws, as a private window's may. */
const refusedStorage: StringStorage = {
  getItem: () => {
    throw new Error("refused");
  },
  setItem: () => {
    throw new Error("refused");
  },
  removeItem: () => {
    throw new Error("refused");
  },
};

describe("this device's memory of what its starts needed (D631 §2)", () => {
  it("keeps a start's time in the browser's storage, for the device's next start", () => {
    const { storage, held } = heldStorage();
    const memory = startNeededMemory(storage);
    expect(memory.recall()).toBeUndefined();
    memory.keep(2400);
    expect(held.get(neededMsKey)).toBe("2400");
    expect(startNeededMemory(storage).recall()).toBe(2400);
  });

  it("recalls the larger of its last two starts, a third letting the first go", () => {
    const { storage, held } = heldStorage();
    const memory = startNeededMemory(storage);
    memory.keep(4300);
    memory.keep(1200);
    expect(memory.recall()).toBe(4300);
    memory.keep(1800);
    expect(held.get(neededMsKey)).toBe("1200,1800");
    expect(memory.recall()).toBe(1800);
  });

  it("reads nothing kept that is no start's, and keeps none", () => {
    const { storage, held } = heldStorage();
    const absurd = String(longestStartKeptMs + 1);
    for (const kept of ["", "-5", "3.5", absurd, "slow", "1,2,3", "2000,", "NaN"]) {
      held.set(neededMsKey, kept);
      expect(startNeededMemory(storage).recall()).toBeUndefined();
    }
    held.clear();
    const memory = startNeededMemory(storage);
    memory.keep(-1);
    memory.keep(Number.NaN);
    memory.keep(longestStartKeptMs + 1);
    expect(held.has(neededMsKey)).toBe(false);
  });

  it("keeps nothing, and fails nothing, where the browser refuses its storage", () => {
    const memory = startNeededMemory(() => storageThatNeverThrows(refusedStorage));
    expect(() => {
      memory.keep(2400);
    }).not.toThrow();
    expect(memory.recall()).toBeUndefined();
  });

  it("keeps one time for a start, though a player made again for it can play again", () => {
    const { storage, held } = heldStorage();
    const memory = startNeededMemory(storage);
    keepStartNeeded("once", 2000, memory);
    keepStartNeeded("once", 9000, memory);
    expect(held.get(neededMsKey)).toBe("2000");
  });
});

/** A reporter that hears every report and tells of the start-ups it is given. */
function hearingReporter(): { readonly reporter: PlayReporter; readonly startups: unknown[] } {
  const startups: unknown[] = [];
  const reporter = new Proxy(
    {},
    {
      get: (_target, name) =>
        name === "recordStartup"
          ? (startup: unknown) => {
              startups.push(startup);
            }
          : () => undefined,
    },
  ) as unknown as PlayReporter;
  return { reporter, startups };
}

/** A video that holds media, at 0:00, and whose seeking says what seeking.is says. */
function videoHoldingMedia(seeking: { is: boolean } = { is: false }): HTMLVideoElement {
  const video = document.createElement("video");
  Object.defineProperty(video, "readyState", { value: 4 }); // HAVE_ENOUGH_DATA
  Object.defineProperty(video, "seeking", { get: () => seeking.is });
  return video;
}

const contexts = { paused: () => ({}), seeked: () => ({}), started: () => ({}) };

/** The playback mediaToken names, asked for now and started on video: its reporting. */
function startedOn(video: HTMLVideoElement, mediaToken: string, reporter: PlayReporter) {
  const askedMs = performance.now();
  noteDecisionTimes(mediaToken, { askedMs, decidedMs: askedMs + 100 });
  return reportVideoEvents(video, reporter, { mediaToken, resumePositionMs: 0, contexts });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance"] });
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a start's measure of what it needed (D631 §1)", () => {
  it("is from its ask to its video being able to play at its start, kept in the browser", () => {
    const video = videoHoldingMedia();
    const reporting = startedOn(video, "measured", hearingReporter().reporter);
    vi.advanceTimersByTime(2400);
    video.dispatchEvent(new Event("canplay"));
    vi.advanceTimersByTime(5000); // a viewer's start waits paused ahead of its group
    video.dispatchEvent(new Event("playing"));
    reporting.stop();
    expect(window.localStorage.getItem(neededMsKey)).toBe("2400");
  });

  it("is taken at its playing where the browser said nothing of being able to play first", () => {
    const video = videoHoldingMedia();
    const reporting = startedOn(video, "played at once", hearingReporter().reporter);
    vi.advanceTimersByTime(1700);
    video.dispatchEvent(new Event("playing"));
    reporting.stop();
    expect(window.localStorage.getItem(neededMsKey)).toBe("1700");
  });

  it("is not taken while its video seeks to where the start resumes", () => {
    const seeking = { is: true };
    const video = videoHoldingMedia(seeking);
    const reporting = startedOn(video, "seeking", hearingReporter().reporter);
    vi.advanceTimersByTime(300);
    video.dispatchEvent(new Event("canplay"));
    expect(window.localStorage.getItem(neededMsKey)).toBeNull();
    seeking.is = false;
    vi.advanceTimersByTime(900);
    video.dispatchEvent(new Event("canplay"));
    reporting.stop();
    expect(window.localStorage.getItem(neededMsKey)).toBe("1200");
  });

  it("keeps nothing for a start that never became able to play", () => {
    const video = videoHoldingMedia();
    const reporting = startedOn(video, "left", hearingReporter().reporter);
    vi.advanceTimersByTime(3000);
    reporting.stop(); // the page left, or the player failed, before it could play
    video.dispatchEvent(new Event("canplay"));
    expect(window.localStorage.getItem(neededMsKey)).toBeNull();
  });

  it("keeps nothing where the browser refuses its storage, and the start goes on to be told", () => {
    const refusing = vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("refused");
    });
    const video = videoHoldingMedia();
    const { reporter, startups } = hearingReporter();
    const reporting = startedOn(video, "refused", reporter);
    vi.advanceTimersByTime(2000);
    video.dispatchEvent(new Event("canplay"));
    video.dispatchEvent(new Event("playing"));
    reporting.stop();
    expect(window.localStorage.getItem(neededMsKey)).toBeNull();
    expect(startups).toHaveLength(1);
    refusing.mockRestore(); // restoreAllMocks leaves happy-dom's storage refusing the tests after
  });
});

describe("a seek's measure of what it needed (D802)", () => {
  it("is from its seeking to its video being able to play where it went, kept in the browser", () => {
    const video = videoHoldingMedia();
    const reporting = startedOn(video, "sought", hearingReporter().reporter);
    video.dispatchEvent(new Event("canplay")); // its start
    video.dispatchEvent(new Event("seeking"));
    vi.advanceTimersByTime(300);
    video.dispatchEvent(new Event("canplay"));
    reporting.stop();
    expect(window.localStorage.getItem(seekNeededMsKey)).toBe("300");
    expect(seekNeededMemory().recall()).toBe(300);
  });
});
