// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import {
  applyDisplayCalibrationHere,
  displayInsetKey,
  displayInsetPercent,
  setDisplayInsetPercent,
  steppedInsetPercent,
} from "./display-calibration.ts";

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("style");
});

/** The root's two inset properties, x then y. */
function rootInsets(root: HTMLElement = document.documentElement): readonly string[] {
  return [
    root.style.getPropertyValue("--display-inset-x"),
    root.style.getPropertyValue("--display-inset-y"),
  ];
}

describe("this device's display calibration (the owner, 2026-12-23)", () => {
  it("is 0 where nothing is kept, and under its own key", () => {
    expect(displayInsetKey).toBe("orpheum.display.insetPercent");
    expect(displayInsetPercent()).toBe(0);
  });

  it("reads a kept inset on a step from 0 to 10, and anything else as 0", () => {
    for (const [kept, read] of [
      ["0.5", 0.5],
      ["2.5", 2.5],
      ["10", 10],
      ["10.5", 0],
      ["-1", 0],
      ["0.25", 0],
      ["0x2", 0],
      [" 2", 0],
      ["2.50", 0],
      ["much", 0],
    ] as const) {
      localStorage.setItem(displayInsetKey, kept);
      expect(displayInsetPercent(), kept).toBe(read);
    }
  });

  it("steps an inset to the nearest half percent, and keeps it from 0 to 10", () => {
    expect(steppedInsetPercent(2.4)).toBe(2.5);
    expect(steppedInsetPercent(2.2)).toBe(2);
    expect(steppedInsetPercent(-0.5)).toBe(0);
    expect(steppedInsetPercent(10.5)).toBe(10);
    expect(steppedInsetPercent(Number.NaN)).toBe(0);
  });

  it("keeps what is set, stepped and clamped, none for 0, and applies it to the root at once", () => {
    setDisplayInsetPercent(3.5);
    expect(localStorage.getItem(displayInsetKey)).toBe("3.5");
    expect(rootInsets()).toEqual(["calc(3.5 * 1vw)", "calc(3.5 * 1vh)"]);
    setDisplayInsetPercent(12);
    expect(localStorage.getItem(displayInsetKey)).toBe("10");
    expect(rootInsets()).toEqual(["calc(10 * 1vw)", "calc(10 * 1vh)"]);
    setDisplayInsetPercent(0);
    expect(localStorage.getItem(displayInsetKey)).toBeNull();
    expect(rootInsets()).toEqual(["calc(0 * 1vw)", "calc(0 * 1vh)"]);
  });

  it("sets the kept inset on the root it applies to, as a share of the viewport's width and height", () => {
    localStorage.setItem(displayInsetKey, "1.5");
    const root = document.createElement("div");
    applyDisplayCalibrationHere(root);
    expect(rootInsets(root)).toEqual(["calc(1.5 * 1vw)", "calc(1.5 * 1vh)"]);
  });
});
