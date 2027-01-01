// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { act, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mount, type Mounted } from "./test-dom.tsx";
import { useHasControlsOverThePicture } from "./upright.ts";

/** Where the player's controls lie, as the Play page draws them by this hook. */
function ControlsPlace(): JSX.Element {
  return <p>{useHasControlsOverThePicture() ? "over the picture" : "under the picture"}</p>;
}

/**
 * A phone: a finger's pointer, its screen turned as screenType says, and its window as tall as
 * isWindowTall says, each changed by what it returns; the window's orientation query answers by
 * the window, as a browser's does.
 */
function phone(): {
  readonly turnScreen: (type: OrientationType) => void;
  readonly setWindowTall: (isTall: boolean) => void;
} {
  let screenType: OrientationType = "portrait-primary";
  let isWindowTall = true;
  const orientation = new EventTarget();
  Object.defineProperty(orientation, "type", { get: () => screenType });
  vi.stubGlobal("screen", { orientation });
  const queryListeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    // Asked afresh at each read (device-description.ts matchesMedia), so a value, not a getter.
    matches:
      query === "(pointer: coarse)" || (query.includes("orientation: portrait") && isWindowTall),
    media: query,
    addEventListener: (_type: string, listener: () => void) => {
      queryListeners.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      queryListeners.delete(listener);
    },
  }));
  return {
    turnScreen: (type) => {
      screenType = type;
      act(() => {
        orientation.dispatchEvent(new Event("change"));
      });
    },
    setWindowTall: (isTall) => {
      isWindowTall = isTall;
      act(() => {
        for (const listener of queryListeners) {
          listener();
        }
      });
    },
  };
}

describe("a phone held upright, whose player's controls lie under the picture (D555 §8)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.unstubAllGlobals();
  });

  // The test phone, 2026-12-11: ⚙'s Report a problem focused its words, Chrome's keyboard came up and
  // shrank the window (D566) to 392×383, wider than tall; the controls moved over the picture, the
  // menus were drawn again there, and the dialog they had opened went with them, 160 ms after it
  // opened.
  it("keeps them under the picture as its keyboard leaves its window wider than tall", async () => {
    const held = phone();
    mounted = await mount(<ControlsPlace />);
    expect(mounted.container.textContent).toBe("under the picture");
    held.setWindowTall(false);
    expect(mounted.container.textContent).toBe("under the picture");
  });

  it("lays them over the picture as the phone is turned on its side, and under it turned back", async () => {
    const held = phone();
    mounted = await mount(<ControlsPlace />);
    held.setWindowTall(false);
    held.turnScreen("landscape-primary");
    expect(mounted.container.textContent).toBe("over the picture");
    held.setWindowTall(true);
    held.turnScreen("portrait-primary");
    expect(mounted.container.textContent).toBe("under the picture");
  });
});

describe("a window as narrow as a phone's, pressed by a mouse (R42)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.unstubAllGlobals();
  });

  /** A computer's window: a mouse's pointer, the window as narrow as a phone's where isNarrow. */
  function computerWindow(isNarrow: boolean): void {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: isNarrow && query === "(max-width: 599px)",
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  }

  it("has them under the picture, the phone's one layout, as a finger's phone held upright has", async () => {
    computerWindow(true);
    mounted = await mount(<ControlsPlace />);
    expect(mounted.container.textContent).toBe("under the picture");
  });

  it("has them over the picture in a computer's wider window", async () => {
    computerWindow(false);
    mounted = await mount(<ControlsPlace />);
    expect(mounted.container.textContent).toBe("over the picture");
  });
});
