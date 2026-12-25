// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MagnificationSetting } from "./magnification-setting.tsx";
import { chooseMagnification, postersARowKey } from "./magnification.ts";
import { buttonNamed, buttonWithText, click, mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

/** A phone's screen and finger's pointer: two to five posters a row, three its own. */
beforeEach(() => {
  vi.stubGlobal("screen", { width: 390, height: 844 });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(pointer: coarse)",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  mounted?.unmount();
  mounted = undefined;
  localStorage.clear();
  document.documentElement.removeAttribute("style");
});

/** The width the page's posters are drawn at. */
function posterWidth(): string {
  return document.documentElement.style.getPropertyValue("--poster-width");
}

describe("this device's poster size (the owner, 2026-12-13)", () => {
  it("puts one more a row at −, and one fewer at +, the page drawn at once", async () => {
    mounted = await mount(<MagnificationSetting />);
    const { container } = mounted;
    expect(localStorage.getItem(postersARowKey)).toBeNull();
    await click(buttonNamed(container, "Smaller posters"));
    expect(localStorage.getItem(postersARowKey)).toBe("4");
    expect(posterWidth()).toBe("73px");
    await click(buttonNamed(container, "Larger posters"));
    await click(buttonNamed(container, "Larger posters"));
    expect(localStorage.getItem(postersARowKey)).toBe("2");
    expect(posterWidth()).toBe("155px");
  });

  it("goes no further than the device's range, each step unavailable at its end", async () => {
    chooseMagnification(4);
    mounted = await mount(<MagnificationSetting />);
    const { container } = mounted;
    const smaller = (): HTMLElement | undefined => buttonNamed(container, "Smaller posters");
    const larger = (): HTMLElement | undefined => buttonNamed(container, "Larger posters");
    expect([smaller(), larger()].map((step) => step?.getAttribute("aria-disabled"))).toEqual([
      null,
      null,
    ]);
    await click(smaller());
    expect(localStorage.getItem(postersARowKey)).toBe("5");
    expect(smaller()?.getAttribute("aria-disabled")).toBe("true");
    await click(smaller());
    expect(localStorage.getItem(postersARowKey)).toBe("5");
    for (const count of ["4", "3", "2"]) {
      await click(larger());
      expect(localStorage.getItem(postersARowKey)).toBe(count);
    }
    expect(localStorage.getItem(postersARowKey)).toBe("2");
    expect(larger()?.getAttribute("aria-disabled")).toBe("true");
    await click(larger());
    expect(localStorage.getItem(postersARowKey)).toBe("2");
  });

  it("says Poster size, with − + and Default beside it and no number, Default the way back to the device's own", async () => {
    mounted = await mount(<MagnificationSetting />);
    const { container } = mounted;
    const setting = buttonNamed(container, "Smaller posters")?.parentElement;
    expect(setting?.textContent).toBe("Poster size−+Default");
    expect(container.querySelector("input, .stepper, p")).toBeNull();
    expect(container.textContent).not.toMatch(/\d/u);
    const toDefault = (): HTMLElement | undefined => buttonWithText(container, "Default");
    // At the device's own it does nothing, but stays where a remote's focus finds it.
    expect(toDefault()?.getAttribute("aria-disabled")).toBe("true");
    await click(buttonNamed(container, "Larger posters"));
    expect(toDefault()?.getAttribute("aria-disabled")).toBeNull();
    await click(toDefault());
    expect(localStorage.getItem(postersARowKey)).toBeNull();
    expect(posterWidth()).toBe("100px");
    expect(toDefault()?.getAttribute("aria-disabled")).toBe("true");
  });
});
