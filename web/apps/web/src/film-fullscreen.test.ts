// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  askPageFullScreen,
  fillsWindowClass,
  fillTheScreen,
  fullscreenAnswerWithinMs,
  toggleFullScreen,
} from "./film-fullscreen.ts";

describe("a player's stage in a window that already fills the screen (D862)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("moves between filling the window and the page's layout at the button, asking the browser for no full screen", () => {
    const realMatchMedia = window.matchMedia.bind(window);
    // "all" matches everywhere: the display mode's query answered as a full-screen browser does.
    vi.spyOn(window, "matchMedia").mockImplementation((query) =>
      realMatchMedia(query === "(display-mode: fullscreen)" ? "all" : query),
    );
    const stage = document.createElement("div");
    const asked = vi.fn((): Promise<void> => Promise.resolve());
    stage.requestFullscreen = asked;
    document.documentElement.requestFullscreen = asked;
    toggleFullScreen(stage, document);
    expect(stage.classList.contains(fillsWindowClass)).toBe(true);
    toggleFullScreen(stage, document);
    expect(stage.classList.contains(fillsWindowClass)).toBe(false);
    expect(asked).not.toHaveBeenCalled();
  });
});

describe("a player's stage put full screen (the owner's Mac, Safari, 2026-10-25)", () => {
  it("fills the window where the browser refuses full screen", async () => {
    const stage = document.createElement("div");
    stage.requestFullscreen = (): Promise<void> => Promise.reject(new TypeError("not in a press"));
    fillTheScreen(stage, document);
    await Promise.resolve();
    await Promise.resolve();
    expect(stage.classList.contains(fillsWindowClass)).toBe(true);
  });

  it("goes back into the page as it leaves full screen, filling the window no more (the owner's S23, 2026-10-30)", () => {
    const stage = document.createElement("div");
    stage.classList.add(fillsWindowClass);
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => stage });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: () => Promise.resolve(),
    });
    toggleFullScreen(stage, document);
    Reflect.deleteProperty(document, "fullscreenElement");
    expect(stage.classList.contains(fillsWindowClass)).toBe(false);
  });

  it("goes full screen where the browser lets it, filling nothing itself", async () => {
    const stage = document.createElement("div");
    let asked = 0;
    stage.requestFullscreen = (): Promise<void> => {
      asked += 1;
      return Promise.resolve();
    };
    fillTheScreen(stage, document);
    await Promise.resolve();
    expect(asked).toBe(1);
    expect(stage.classList.contains(fillsWindowClass)).toBe(false);
  });

  it("asks the page, not the stage, for a player opening full screen, whose stage its page has not marked yet", async () => {
    const stage = document.createElement("div");
    const asked: string[] = [];
    stage.requestFullscreen = (): Promise<void> => {
      asked.push("stage");
      return Promise.resolve();
    };
    document.documentElement.requestFullscreen = (): Promise<void> => {
      asked.push("page");
      return Promise.resolve();
    };
    try {
      fillTheScreen(stage, document, true);
      await Promise.resolve();
      expect(asked).toEqual(["page"]);
    } finally {
      Reflect.deleteProperty(document.documentElement, "requestFullscreen");
    }
  });

  it("fills the window where the browser does not answer in time", async () => {
    vi.useFakeTimers();
    try {
      const stage = document.createElement("div");
      stage.requestFullscreen = (): Promise<void> => new Promise(() => undefined);
      fillTheScreen(stage, document);
      expect(stage.classList.contains(fillsWindowClass)).toBe(false);
      await vi.advanceTimersByTimeAsync(fullscreenAnswerWithinMs);
      expect(stage.classList.contains(fillsWindowClass)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("fills the window when the wait ends after the page's globals are gone, throwing nothing (a test file torn down first, 2026-11-01)", async () => {
    vi.useFakeTimers();
    try {
      const stage = document.createElement("div");
      stage.requestFullscreen = (): Promise<void> => new Promise(() => undefined);
      fillTheScreen(stage, document);
      vi.stubGlobal("Element", undefined);
      await vi.advanceTimersByTimeAsync(fullscreenAnswerWithinMs);
      expect(stage.classList.contains(fillsWindowClass)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("asks nothing of the stage while the page asked for itself full screen, so the page holds it across every video (D364 §5)", async () => {
    let answer: () => void = () => undefined;
    document.documentElement.requestFullscreen = (): Promise<void> =>
      new Promise((resolve) => {
        answer = resolve;
      });
    try {
      const asked = askPageFullScreen(document);
      const stage = document.createElement("div");
      let stageAsked = 0;
      stage.requestFullscreen = (): Promise<void> => {
        stageAsked += 1;
        return Promise.resolve();
      };
      fillTheScreen(stage, document);
      expect(stageAsked).toBe(0);
      answer();
      await expect(asked).resolves.toBe(true);
      fillTheScreen(stage, document);
      expect(stageAsked).toBe(1); // the page's answer given, a stage asks again as before
    } finally {
      Reflect.deleteProperty(document.documentElement, "requestFullscreen");
    }
  });
});

describe("a film full screen on an iPhone, which has no element full screen (WebKit bug 206854)", () => {
  /** A stage as an iPhone's Safari has it: no requestFullscreen, its video with its own player. */
  function stageWithoutElementFullScreen(): { stage: HTMLElement; entered: () => number } {
    const stage = document.createElement("div");
    Object.defineProperty(stage, "requestFullscreen", { configurable: true, value: undefined });
    const video = document.createElement("video");
    Object.defineProperty(video, "requestFullscreen", { configurable: true, value: undefined });
    let entered = 0;
    Object.defineProperty(video, "webkitEnterFullscreen", {
      configurable: true,
      value: () => {
        entered += 1;
      },
    });
    stage.append(video);
    return { stage, entered: () => entered };
  }

  it("puts the film in iOS's own player at the full-screen press, not under Safari's bars (the owner, 2026-11-01)", () => {
    const { stage, entered } = stageWithoutElementFullScreen();
    toggleFullScreen(stage, document);
    expect(entered()).toBe(1);
    expect(stage.classList.contains(fillsWindowClass)).toBe(false);
  });

  it("puts Watch Together's film in iOS's own player too", () => {
    const { stage, entered } = stageWithoutElementFullScreen();
    // Its Full screen, as the Play page's, asks for the stage its video is in.
    toggleFullScreen(stage.querySelector("video")?.closest("div"), document);
    expect(entered()).toBe(1);
  });
});

// Chrome on Android leaves a phone upright in full screen, where Firefox turns it (the owner,
// 2026-12-22: "chrome stays in portrait mode, and you have to rotate and then hit a small gadget").
describe("a film's screen turned as it goes full screen (D801)", () => {
  /** A screen that records how it was asked to turn. */
  function turnableScreen(): string[] {
    const asked: string[] = [];
    Object.defineProperty(screen, "orientation", {
      configurable: true,
      value: {
        type: "portrait-primary",
        lock: (to: string): Promise<void> => {
          asked.push(`lock ${to}`);
          return Promise.resolve();
        },
        unlock: (): void => {
          asked.push("unlock");
        },
      },
    });
    return asked;
  }

  /** A stage holding a video width by height, which goes full screen when asked. */
  function stageOf(width: number, height: number): HTMLElement {
    const stage = document.createElement("div");
    const video = document.createElement("video");
    Object.defineProperty(video, "videoWidth", { value: width });
    Object.defineProperty(video, "videoHeight", { value: height });
    stage.append(video);
    stage.requestFullscreen = (): Promise<void> => {
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        get: () => stage,
      });
      document.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    };
    return stage;
  }

  afterEach(() => {
    Reflect.deleteProperty(document, "fullscreenElement");
    Reflect.deleteProperty(screen, "orientation");
  });

  it("turns the screen to landscape for a film wider than tall, and lets it turn again as full screen ends", async () => {
    const asked = turnableScreen();
    fillTheScreen(stageOf(1920, 1080), document);
    await Promise.resolve();
    await Promise.resolve();
    expect(asked).toEqual(["lock landscape"]);
    Reflect.deleteProperty(document, "fullscreenElement");
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(asked).toEqual(["lock landscape", "unlock"]);
  });

  it("leaves the screen as it is for a film taller than wide", async () => {
    const asked = turnableScreen();
    fillTheScreen(stageOf(1080, 1920), document);
    await Promise.resolve();
    await Promise.resolve();
    expect(asked).toEqual([]);
  });
});
