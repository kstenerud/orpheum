// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyMagnificationHere,
  automaticMagnificationOf,
  chooseMagnification,
  leastMagnification,
  magnificationChoice,
  magnificationInEffect,
  magnificationKey,
  magnificationStep,
  mostMagnification,
  televisionPageMargin,
} from "./magnification.ts";

/** A Fire TV's Silk, a television's browser. */
const fireTvAgent =
  "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.style.removeProperty("--poster-magnification");
});

describe("a device's magnification (the owner, 2026-12-12)", () => {
  it("is set from 50% to 200%, 5% a step (the owner, 2026-12-13)", () => {
    expect([leastMagnification, mostMagnification, magnificationStep]).toEqual([50, 200, 5]);
    for (const percent of [50, 85, 200]) {
      chooseMagnification(percent);
      expect(magnificationChoice()).toBe(percent);
      expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe(
        String(percent / 100),
      );
    }
  });

  it("is 100% on a device that is no television, its person having chosen none", () => {
    expect(magnificationChoice()).toBe("automatic");
    expect(magnificationInEffect()).toBe(100);
    expect(automaticMagnificationOf.other).toBe(100);
  });

  it("is 80% on a television, its person having chosen none", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(fireTvAgent);
    expect(magnificationInEffect()).toBe(80);
    applyMagnificationHere();
    expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("0.8");
  });

  it("gives a television's page a side margin of a share of its width, whatever its magnification (D692)", () => {
    const root = document.createElement("div");
    applyMagnificationHere(root);
    expect(root.style.getPropertyValue("--space-page")).toBe("");
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(fireTvAgent);
    applyMagnificationHere(root);
    expect(root.style.getPropertyValue("--space-page")).toBe("3vw");
    expect(televisionPageMargin).toBe("3vw");
  });

  it("keeps a choice in the browser, which the page's start draws at", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(fireTvAgent);
    chooseMagnification(125);
    expect(localStorage.getItem(magnificationKey)).toBe("125");
    // A new page, its root as yet undrawn, reads the choice at its start.
    document.documentElement.style.removeProperty("--poster-magnification");
    applyMagnificationHere();
    expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("1.25");
  });

  it("draws the page at a choice at once, and goes back to the device's own as automatic is chosen", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(fireTvAgent);
    chooseMagnification(70);
    expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("0.7");
    chooseMagnification("automatic");
    expect(localStorage.getItem(magnificationKey)).toBeNull();
    expect(magnificationChoice()).toBe("automatic");
    expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("0.8");
  });

  it("takes a kept value it does not offer as automatic", () => {
    localStorage.setItem(magnificationKey, "300");
    expect(magnificationChoice()).toBe("automatic");
    expect(magnificationInEffect()).toBe(100);
  });

  it("takes a kept value under the least, or no whole percent, as automatic, so no page is drawn too small to read", () => {
    for (const kept of ["45", "5", "0", "82.5", "small", ""]) {
      localStorage.setItem(magnificationKey, kept);
      expect(magnificationChoice()).toBe("automatic");
    }
  });
});
