// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  type BrowserWindow,
  deviceNow,
  isBrowserFullscreen,
  isTelevision,
} from "./device-description.ts";
import { sourcesHere } from "./test-sources.ts";

describe("a television's browser, by its user agent", () => {
  it("knows the owner's Fire TV stick in Silk, and televisions of other makes", () => {
    expect(
      isTelevision(
        "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36",
      ),
    ).toBe(true);
    expect(
      isTelevision(
        "Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/5.0 Chrome/94.0.4606.31 TV Safari/537.36",
      ),
    ).toBe(true);
    expect(
      isTelevision(
        "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/87.0.4280.88 Safari/537.36 WebAppManager",
      ),
    ).toBe(true);
  });

  it("takes a computer's and a phone's browser for no television", () => {
    expect(
      isTelevision("Mozilla/5.0 (X11; Linux x86_64; rv:158.0) Gecko/20100101 Firefox/158.0"),
    ).toBe(false);
    expect(
      isTelevision(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe(false);
    expect(
      isTelevision(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe(false);
  });
});

/** A page whose media queries match those given alone, as a device with those pointers answers. */
function stubMediaMatching(...matching: readonly string[]): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matching.includes(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("a television's browser, by the remote that presses it (D912)", () => {
  const desktopLinux =
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("takes a browser with no pointer and no touch for a television, though its user agent names a computer (a beta tester's Shield, Chrome sideloaded, 2027-01-01)", () => {
    vi.stubGlobal("navigator", { userAgent: desktopLinux, maxTouchPoints: 0 });
    stubMediaMatching("(any-pointer: none)");
    expect(deviceNow().kind === "television").toBe(true);
    expect(deviceNow().input).toBe("remote");
  });

  it("takes a browser with a pointer, or with touch, for no television", () => {
    vi.stubGlobal("navigator", { userAgent: desktopLinux, maxTouchPoints: 0 });
    stubMediaMatching("(pointer: fine)");
    expect(deviceNow().kind === "television").toBe(false);
    expect(deviceNow().input).toBe("mouse");
    vi.stubGlobal("navigator", { userAgent: desktopLinux, maxTouchPoints: 5 });
    stubMediaMatching("(any-pointer: none)");
    expect(deviceNow().kind === "television").toBe(false);
  });
});

describe("a browser that is itself full screen", () => {
  const sized = (
    inner: readonly [number, number],
    screen: readonly [number, number],
    more: {
      readonly isFullscreenDisplay?: boolean;
      readonly isAutomated?: boolean;
      readonly isMouse?: boolean;
      readonly isChromium?: boolean;
      readonly outer?: readonly [number, number];
      readonly top?: number;
      readonly availableHeight?: number;
    } = {},
  ): BrowserWindow => {
    const outer = more.outer ?? [inner[0], inner[1] + 80];
    const defaults = { top: 0, availableHeight: screen[1], isFullscreenDisplay: false };
    const given = { ...defaults, isAutomated: false, isMouse: true, isChromium: false, ...more };
    return {
      width: inner[0],
      height: inner[1],
      outerWidth: outer[0],
      outerHeight: outer[1],
      top: given.top,
      screenWidth: screen[0],
      screenHeight: screen[1],
      screenAvailableHeight: given.availableHeight,
      isFullscreenDisplay: given.isFullscreenDisplay,
      isAutomated: given.isAutomated,
      isMouse: given.isMouse,
      isChromium: given.isChromium,
    };
  };

  it("is known by a window exactly its screen's size, or by Chromium's fullscreen display mode", () => {
    expect(isBrowserFullscreen(sized([1920, 1080], [1920, 1080]))).toBe(true);
    // Safari full screen on a Mac without a notch, its toolbar showing over a smaller page.
    expect(isBrowserFullscreen(sized([1710, 1021], [1710, 1112], { outer: [1710, 1112] }))).toBe(
      true,
    );
    expect(
      isBrowserFullscreen(sized([1280, 700], [1920, 1080], { isFullscreenDisplay: true })),
    ).toBe(true);
  });

  it("is not a window smaller than its screen, nor a test's browser by its size alone", () => {
    expect(isBrowserFullscreen(sized([1920, 960], [1920, 1080]))).toBe(false);
    // A maximised window under a Mac's menu bar.
    expect(isBrowserFullscreen(sized([1710, 990], [1710, 1112], { outer: [1710, 1075] }))).toBe(
      false,
    );
    expect(isBrowserFullscreen(sized([1280, 800], [1280, 800], { isAutomated: true }))).toBe(false);
  });

  it("is known by Safari's window under a Mac's notch, short of the screen, and not by a window zoomed to fill what a window is given (the owner's Mac, 2026-12-26)", () => {
    const notched = { top: 39, outer: [1710, 1073], availableHeight: 1072 } as const;
    expect(isBrowserFullscreen(sized([1710, 1021], [1710, 1112], notched))).toBe(true);
    const zoomed = { top: 40, outer: [1710, 1072], availableHeight: 1072 } as const;
    expect(isBrowserFullscreen(sized([1710, 1020], [1710, 1112], zoomed))).toBe(false);
  });

  it("is not Chrome on Android TV by its size, its window's or its page's, a remote and no mouse (a beta tester's Shield, 2027-01-01, on v0.15.0 and again on v0.15.1)", () => {
    const shield = { outer: [1920, 1080], isChromium: true, isMouse: false } as const;
    expect(isBrowserFullscreen(sized([1920, 1008], [1920, 1080], shield))).toBe(false);
    // Its address bar scrolled away, the page too is the screen's size.
    expect(isBrowserFullscreen(sized([1920, 1080], [1920, 1080], shield))).toBe(false);
    expect(
      isBrowserFullscreen(
        sized([1920, 1008], [1920, 1080], { ...shield, isFullscreenDisplay: true }),
      ),
    ).toBe(true);
    // A computer's Chromium whose page is the screen's size is full screen, as F11 leaves it.
    const computer = { outer: [1920, 1080], isChromium: true } as const;
    expect(isBrowserFullscreen(sized([1920, 1080], [1920, 1080], computer))).toBe(true);
  });

  it("is not a phone's browser by its window alone, always its screen's size (the owner's S23, 2026-10-30)", () => {
    expect(
      isBrowserFullscreen(sized([412, 780], [412, 915], { outer: [412, 915], isMouse: false })),
    ).toBe(false);
    expect(
      isBrowserFullscreen(
        sized([412, 915], [412, 915], { isMouse: false, isFullscreenDisplay: true }),
      ),
    ).toBe(true);
  });
});

/**
 * What only device-description.ts reads (D912 §1, D914 §1): the user agent asked for a television, Android or a Fire
 * TV, the SDK's Fire TV taken past it, the pointer's media queries, and the touch points.
 */
const deviceReads =
  /\bisTelevision\(|\bis(?:Android|FireTv)\(\s*(?:globalThis\.)?navigator\b|\bisFireTv\b[^;]*from "@orpheum\/sdk-web"|\((?:any-)?(?:pointer|hover)\s*:\s*[a-z]+\)|\bnavigator\.maxTouchPoints\b/gu;

/** Each source but the description's that reads what the device is itself, as `file: what`. */
function ownDeviceReads(sources: readonly (readonly [string, string])[]): string[] {
  return sources
    .filter(([name]) => name !== "device-description.ts")
    .flatMap(([name, text]) =>
      [...text.matchAll(deviceReads)].map((match) => `${name}: ${match[0]}`),
    );
}

describe("one source for what the device is (interface rule 12, D538, D914 §1)", () => {
  it("leaves what the device is, its television flag, Android, Fire TV, pointer and touch, to device-description.ts alone (D912 §1)", () => {
    const sources = [...sourcesHere(".ts"), ...sourcesHere(".tsx")];
    expect(sources.map(([name]) => name)).toContain("player-overlay.tsx");
    expect(ownDeviceReads(sources)).toEqual([]);
  });

  it("finds a component asking for itself, so the check above can fail", () => {
    expect(
      ownDeviceReads([
        ["a.tsx", "const isTv = isTelevision(navigator.userAgent);"],
        ["b.tsx", 'matchMedia("(pointer: coarse)")'],
        ["c.ts", "const touch = navigator.maxTouchPoints;"],
        ["d.ts", "isFireTv(globalThis.navigator.userAgent)"],
        ["e.ts", 'import { isFireTv } from "@orpheum/sdk-web";'],
        ["f.ts", 'matchMedia("(any-pointer: none)")'],
        ["g.ts", "isFireTv(userAgent)"],
        ["device-description.ts", "isTelevision(userAgent)"],
      ]),
    ).toEqual([
      "a.tsx: isTelevision(",
      "b.tsx: (pointer: coarse)",
      "c.ts: navigator.maxTouchPoints",
      "d.ts: isFireTv(globalThis.navigator",
      'e.ts: isFireTv } from "@orpheum/sdk-web"',
      "f.ts: (any-pointer: none)",
    ]);
  });
});

/**
 * The description's readers (D914 §2): the layout's decider, and the problem report's facts, which
 * say what the device is and decide nothing from it.
 */
const descriptionReaders: ReadonlySet<string> = new Set(["layout-decision.ts", "device-facts.ts"]);

/** The description itself, as a file takes it from device-description.ts. */
const descriptionTaken =
  /import\s*(?:type\s*)?\{[^}]*\b(?:deviceNow|useDevice|watchDevice|deviceOf|DeviceDescription)\b[^}]*\}\s*from\s*"\.\/device-description\.ts"/gu;

/** Each source but the description's readers that takes the description, as `file: what`. */
function ownLayoutDecisions(sources: readonly (readonly [string, string])[]): string[] {
  return sources
    .filter(([name]) => name !== "device-description.ts" && !descriptionReaders.has(name))
    .flatMap(([name, text]) =>
      [...text.matchAll(descriptionTaken)].map((match) => `${name}: ${match[0]}`),
    );
}

describe("one decider of the layout (D914 §2)", () => {
  it("leaves what the interface makes of the device to layout-decision.ts alone, no other file deciding from its description", () => {
    const sources = [...sourcesHere(".ts"), ...sourcesHere(".tsx")];
    expect(sources.map(([name]) => name)).toContain("layout-decision.ts");
    expect(ownLayoutDecisions(sources)).toEqual([]);
  });

  it("finds a component deciding from the description for itself, so the check above can fail", () => {
    expect(
      ownLayoutDecisions([
        ["a.tsx", 'import { useDevice } from "./device-description.ts";'],
        ["b.ts", 'import {\n  deviceNow,\n  isOnAndroid,\n} from "./device-description.ts";'],
        ["c.ts", 'import type { DeviceDescription } from "./device-description.ts";'],
        ["d.ts", 'import { isOnAndroid } from "./device-description.ts";'],
        ["layout-decision.ts", 'import { useDevice } from "./device-description.ts";'],
      ]).map((found) => found.split(":")[0]),
    ).toEqual(["a.tsx", "b.ts", "c.ts"]);
  });
});
