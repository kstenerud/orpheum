// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyDisplayCalibrationHere,
  defaultMargins,
  displayMarginBelowHere,
  displayMargins,
  fullScreenHeightKey,
  listenToDisplayMargins,
  marginTipsPx,
  marginsKey,
  marginsOf,
  marginsPx,
  setDisplayMargins,
  steppedMargin,
} from "./display-calibration.ts";

/** A Fire TV's Silk, a television's browser. */
const fireTvAgent =
  "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute("style");
  Reflect.deleteProperty(document, "fullscreenElement");
});

/** Makes the page full screen, or not. */
function fullScreen(element: Element | null): void {
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => element });
}

/** The root's four margin properties: left, right, top, bottom. */
function rootMargins(): readonly string[] {
  const style = document.documentElement.style;
  return ["left", "right", "top", "bottom"].map((edge) =>
    style.getPropertyValue(`--display-margin-${edge}`),
  );
}

/** Makes this browser a Fire TV's, its page 960 × 540, as a Fire TV's Silk is. */
function onAFireTv(): void {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(fireTvAgent);
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(960);
  vi.spyOn(globalThis, "innerHeight", "get").mockReturnValue(540);
}

describe("a television's four margins (D814)", () => {
  it("are C2's careful 2, 2, 4 and 4 where nothing is kept, under their own key", () => {
    expect(marginsKey).toBe("orpheum.display.margins");
    expect(displayMargins()).toEqual({ left: 2, right: 2, top: 4, bottom: 4 });
  });

  it("are read as kept where each is on its edge's step from 0 to 8, else all four are C2's", () => {
    expect(marginsOf('{"left":0,"right":8,"top":3,"bottom":0}')).toEqual({
      left: 0,
      right: 8,
      top: 3,
      bottom: 0,
    });
    expect(marginsOf('{"left":1.5,"right":0.5,"top":8,"bottom":1}')).toEqual({
      left: 1.5,
      right: 0.5,
      top: 8,
      bottom: 1,
    });
    for (const kept of [
      null,
      "much",
      "3",
      "null",
      '{"left":1,"right":1,"top":1}',
      '{"left":8.5,"right":1,"top":1,"bottom":1}',
      '{"left":-0.5,"right":1,"top":1,"bottom":1}',
      '{"left":1,"right":1,"top":1.5,"bottom":1}',
      '{"left":0.25,"right":1,"top":1,"bottom":1}',
      '{"left":"1","right":1,"top":1,"bottom":1}',
    ]) {
      expect(marginsOf(kept), String(kept)).toBe(defaultMargins);
    }
  });

  it("step by half a percent across and a whole one up and down, from 0 to 8 (C3)", () => {
    expect(steppedMargin("left", 2.4)).toBe(2.5);
    expect(steppedMargin("right", 2.2)).toBe(2);
    expect(steppedMargin("top", 2.4)).toBe(2);
    expect(steppedMargin("bottom", 2.6)).toBe(3);
    expect(steppedMargin("left", -0.5)).toBe(0);
    expect(steppedMargin("top", 9)).toBe(8);
    expect(steppedMargin("bottom", Number.NaN)).toBe(0);
  });

  it("stand what is drawn 0.5% of the width or 1% of the height inside each, none at 0 (C4)", () => {
    const size = { width: 1920, height: 1080 };
    // C2's: 48 from the left and right and 54 from the top and bottom, as the spec says.
    expect(marginsPx(defaultMargins, size)).toEqual({
      left: 48,
      right: 48,
      top: 54,
      bottom: 54,
    });
    const some = marginsPx({ left: 0, right: 4, top: 0, bottom: 4 }, size);
    expect([some.left, some.top, some.bottom]).toEqual([0, 0, 54]);
    expect(some.right).toBeCloseTo(86.4);
  });

  it("put an arrow's tip on the margin itself (C8)", () => {
    expect(marginTipsPx(defaultMargins, { width: 1920, height: 1080 })).toEqual({
      left: 38.4,
      right: 38.4,
      top: 43.2,
      bottom: 43.2,
    });
  });

  it("are of the screen's whole height, the bar above a page not full screen taken off the top (the owner, 2026-12-23)", () => {
    // A page 500 tall under a bar 40 tall, of a screen 540 tall as the page measured full screen.
    const size = { width: 960, height: 500, fullScreenHeight: 540 };
    const px = marginsPx({ left: 0, right: 0, top: 9 - 1, bottom: 4 }, size);
    // The top's 9% of 540 less the bar's 40, the bottom's 5% of 540.
    expect(px.top).toBeCloseTo(8.6);
    expect(px.bottom).toBeCloseTo(27);
    // A bar taller than the top margin leaves it none.
    expect(marginsPx(defaultMargins, { ...size, height: 400 }).top).toBe(0);
  });

  it("are set on a television's root, in px of its page, and none elsewhere (D814 §1, §2)", () => {
    applyDisplayCalibrationHere();
    expect(rootMargins()).toEqual(["", "", "", ""]);
    onAFireTv();
    applyDisplayCalibrationHere();
    // C2's of a page 960 × 540: 24, 24, 27, 27.
    expect(rootMargins()).toEqual(["24px", "24px", "27px", "27px"]);
    expect(displayMarginBelowHere()).toBe(27);
  });

  it("keep the page's height full screen, so the bar is known once it leaves (the owner, 2026-12-23)", () => {
    onAFireTv();
    fullScreen(document.documentElement);
    applyDisplayCalibrationHere();
    expect(localStorage.getItem(fullScreenHeightKey)).toBe("540");
    fullScreen(null);
    vi.spyOn(globalThis, "innerHeight", "get").mockReturnValue(500);
    applyDisplayCalibrationHere();
    // The top's 5% of 540, 27, less the bar's 40: none.
    expect(rootMargins()).toEqual(["24px", "24px", "0px", "27px"]);
  });

  it("are kept stepped, none for C2's, applied at once and told to who listens", () => {
    onAFireTv();
    const told = vi.fn();
    const stop = listenToDisplayMargins(told);
    setDisplayMargins({ left: 0, right: 1.4, top: 8, bottom: 2 });
    expect(localStorage.getItem(marginsKey)).toBe('{"left":0,"right":1.5,"top":8,"bottom":2}');
    // 0; 2% of 960; 9% of 540; 3% of 540.
    expect(rootMargins()).toEqual(["0px", "19px", "49px", "16px"]);
    expect(told).toHaveBeenCalledTimes(1);
    setDisplayMargins(defaultMargins);
    expect(localStorage.getItem(marginsKey)).toBeNull();
    stop();
  });
});
