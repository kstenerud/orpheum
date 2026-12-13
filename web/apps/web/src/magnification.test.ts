// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyMagnificationHere,
  automaticMagnificationOf,
  chooseMagnification,
  magnificationChoice,
  magnificationChoices,
  magnificationInEffect,
  magnificationKey,
  televisionPageMargin,
} from "./magnification.ts";

/** A Fire TV's Silk, a television's browser. */
const fireTvAgent =
  "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.style.fontSize = "";
});

describe("a device's magnification (the owner, 2026-12-12)", () => {
  it("offers 70% to 150%, smallest first, 100% among them", () => {
    expect(magnificationChoices).toEqual([70, 80, 90, 100, 110, 125, 150]);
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
    expect(document.documentElement.style.fontSize).toBe("80%");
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
    document.documentElement.style.fontSize = "";
    applyMagnificationHere();
    expect(document.documentElement.style.fontSize).toBe("125%");
  });

  it("draws the page at a choice at once, and goes back to the device's own as automatic is chosen", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(fireTvAgent);
    chooseMagnification(70);
    expect(document.documentElement.style.fontSize).toBe("70%");
    chooseMagnification("automatic");
    expect(localStorage.getItem(magnificationKey)).toBeNull();
    expect(magnificationChoice()).toBe("automatic");
    expect(document.documentElement.style.fontSize).toBe("80%");
  });

  it("takes a kept value it does not offer as automatic", () => {
    localStorage.setItem(magnificationKey, "300");
    expect(magnificationChoice()).toBe("automatic");
    expect(magnificationInEffect()).toBe(100);
  });
});
