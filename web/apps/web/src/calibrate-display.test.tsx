// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CalibrateDisplay, isAtTheEnd, steppedOnce } from "./calibrate-display.tsx";
import { defaultMargins, displayMargins, marginsKey } from "./display-calibration.ts";
import { click, mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";
import type { Services } from "./services.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  localStorage.clear();
  Reflect.deleteProperty(document, "fullscreenElement");
  vi.restoreAllMocks();
});

/** Makes the page full screen, or not. */
function fullScreen(element: Element | null): void {
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => element });
}

/** Services whose history has This device and, on it, Calibrate display. */
function fromThisDevice(): Services {
  const services = testServices("token", "/this-device");
  services.navigation.go({ screen: "calibrate-display" });
  return services;
}

/** The page drawn, full screen or not, under services. */
async function drawn(services: Services, isFullScreen = true): Promise<HTMLElement> {
  fullScreen(isFullScreen ? document.documentElement : null);
  mounted = await mount(withInputLayer(<CalibrateDisplay />, services));
  return mounted.container;
}

/** The button whose label or text is words. */
function button(container: HTMLElement, words: string): HTMLElement | undefined {
  return [...container.querySelectorAll<HTMLElement>('[role="button"]')].find(
    (each) => each.getAttribute("aria-label") === words || each.textContent === words,
  );
}

/** The inside's distance from each edge of the page, as its style says. */
function insideOf(container: HTMLElement): readonly string[] {
  const style = container.querySelector<HTMLElement>(".calibrate-display__inside")?.style;
  return [style?.left, style?.right, style?.top, style?.bottom].map(String);
}

describe("an edge's step (D814 C10)", () => {
  it("moves its margin in or out by its edge's step, never past 0 nor 8", () => {
    expect(steppedOnce(defaultMargins, "left", "in")).toEqual({ ...defaultMargins, left: 2.5 });
    expect(steppedOnce(defaultMargins, "top", "out")).toEqual({ ...defaultMargins, top: 3 });
    const most = { left: 8, right: 0, top: 8, bottom: 0 };
    expect(steppedOnce(most, "left", "in")).toEqual(most);
    expect(steppedOnce(most, "bottom", "out")).toEqual(most);
    expect([isAtTheEnd(most, "top", "in"), isAtTheEnd(most, "top", "out")]).toEqual([true, false]);
    expect([isAtTheEnd(most, "right", "out"), isAtTheEnd(most, "right", "in")]).toEqual([
      true,
      false,
    ]);
  });
});

describe("Calibrate display (D814)", () => {
  it("draws the inside at C2's margins until set, focus on Accept, with two buttons at each edge", async () => {
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1000);
    vi.spyOn(globalThis, "innerHeight", "get").mockReturnValue(500);
    const container = await drawn(fromThisDevice());
    expect(insideOf(container)).toEqual(["20px", "20px", "20px", "20px"]);
    expect(container.querySelectorAll(".calibrate-display__step")).toHaveLength(8);
    expect(container.querySelectorAll(".calibrate-display__arrow")).toHaveLength(4);
    expect(container.querySelector(".calibrate-display__main-choice")?.textContent).toBe("Accept");
    expect(container.textContent).not.toMatch(/whole screen/u);
  });

  it("moves an edge a step at a press, and keeps the four at Accept, back on This device", async () => {
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1000);
    vi.spyOn(globalThis, "innerHeight", "get").mockReturnValue(500);
    const services = fromThisDevice();
    const container = await drawn(services);
    await click(button(container, "Move the left edge right"));
    await click(button(container, "Move the top edge up"));
    expect(insideOf(container)).toEqual(["25px", "20px", "15px", "20px"]);
    expect(localStorage.getItem(marginsKey)).toBeNull();
    await click(button(container, "Accept"));
    expect(displayMargins()).toEqual({ left: 2.5, right: 2, top: 3, bottom: 4 });
    expect(services.navigation.route()).toEqual({ screen: "this-device" });
  });

  it("greys a button at the end of its edge's range, which keeps its focus and does nothing", async () => {
    localStorage.setItem(marginsKey, JSON.stringify({ left: 0, right: 2, top: 8, bottom: 4 }));
    const container = await drawn(fromThisDevice());
    const leftOut = button(container, "Move the left edge left");
    const topIn = button(container, "Move the top edge down");
    expect([leftOut?.getAttribute("aria-disabled"), topIn?.getAttribute("aria-disabled")]).toEqual([
      "true",
      "true",
    ]);
    expect(button(container, "Move the left edge right")?.getAttribute("aria-disabled")).toBeNull();
    const before = insideOf(container);
    await click(leftOut);
    await click(topIn);
    expect(insideOf(container)).toEqual(before);
  });

  it("puts the trial back to C2's at Default, and keeps nothing at Cancel", async () => {
    localStorage.setItem(marginsKey, JSON.stringify({ left: 0, right: 2, top: 8, bottom: 4 }));
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1000);
    vi.spyOn(globalThis, "innerHeight", "get").mockReturnValue(500);
    const services = fromThisDevice();
    const container = await drawn(services);
    await click(button(container, "Default"));
    expect(insideOf(container)).toEqual(["20px", "20px", "20px", "20px"]);
    await click(button(container, "Cancel"));
    expect(displayMargins()).toEqual({ left: 0, right: 2, top: 8, bottom: 4 });
    expect(services.navigation.route()).toEqual({ screen: "this-device" });
  });

  it("goes back, keeping nothing, as the browser leaves full screen unasked (the owner, 2026-12-23)", async () => {
    const services = fromThisDevice();
    const container = await drawn(services);
    await click(button(container, "Move the left edge right"));
    act(() => {
      fullScreen(null);
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    await settleUntil(() => services.navigation.route().screen === "this-device");
    expect(localStorage.getItem(marginsKey)).toBeNull();
  });

  it("out of full screen draws no controls, only that it needs the whole screen, Full screen and Back (the owner, 2026-12-24)", async () => {
    const asked = vi.fn(() => Promise.reject(new TypeError("refused")));
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: asked,
    });
    const services = fromThisDevice();
    const container = await drawn(services, false);
    expect(container.querySelector("p")?.textContent).toMatch(/whole screen/u);
    expect(container.querySelectorAll(".calibrate-display__step")).toHaveLength(0);
    expect(container.querySelector(".calibrate-display__inside")).toBeNull();
    expect(button(container, "Accept")).toBeUndefined();
    await click(button(container, "Full screen"));
    expect(asked).toHaveBeenCalled();
    await settleUntil(
      () => container.querySelector("p")?.textContent.includes("kept its bar") === true,
    );
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
    await click(button(container, "Back"));
    expect(services.navigation.route()).toEqual({ screen: "this-device" });
  });
});
