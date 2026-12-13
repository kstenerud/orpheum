// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MagnificationButton } from "./magnification-setting.tsx";
import { chooseMagnification, magnificationKey } from "./magnification.ts";
import {
  buttonNamed,
  buttonWithText,
  click,
  mount,
  settleUntil,
  type Mounted,
} from "./test-dom.tsx";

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

/** The open dialog's setting. */
function dialogOf(container: HTMLElement): HTMLDialogElement | null {
  return container.querySelector("dialog");
}

/** Presses the gear, and waits for its dialog's setting. */
async function opened(container: HTMLElement): Promise<void> {
  await click(buttonNamed(container, "Display"));
  await settleUntil(() => buttonNamed(container, "Smaller posters") !== undefined);
}

describe("a page of posters' gear (the owner, 2026-12-13)", () => {
  it("opens this device's poster size, whose − puts one more a row and + one fewer, the page drawn at once", async () => {
    mounted = await mount(<MagnificationButton />);
    const { container } = mounted;
    expect(dialogOf(container)).toBeNull();
    await opened(container);
    expect(localStorage.getItem(magnificationKey)).toBeNull();
    await click(buttonNamed(container, "Smaller posters"));
    expect(localStorage.getItem(magnificationKey)).toBe("4");
    expect(posterWidth()).toBe("73px");
    await click(buttonNamed(container, "Larger posters"));
    await click(buttonNamed(container, "Larger posters"));
    expect(localStorage.getItem(magnificationKey)).toBe("2");
    expect(posterWidth()).toBe("155px");
  });

  it("opens with focus on its −, where a remote's press finds it", async () => {
    mounted = await mount(<MagnificationButton />);
    await opened(mounted.container);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Smaller posters");
  });

  it("goes no further than the device's range, each step unavailable at its end", async () => {
    chooseMagnification(4);
    mounted = await mount(<MagnificationButton />);
    const { container } = mounted;
    await opened(container);
    const smaller = (): HTMLElement | undefined => buttonNamed(container, "Smaller posters");
    const larger = (): HTMLElement | undefined => buttonNamed(container, "Larger posters");
    expect([smaller(), larger()].map((step) => step?.getAttribute("aria-disabled"))).toEqual([
      null,
      null,
    ]);
    await click(smaller());
    expect(localStorage.getItem(magnificationKey)).toBe("5");
    expect(smaller()?.getAttribute("aria-disabled")).toBe("true");
    await click(smaller());
    expect(localStorage.getItem(magnificationKey)).toBe("5");
    for (const count of ["4", "3", "2"]) {
      await click(larger());
      expect(localStorage.getItem(magnificationKey)).toBe(count);
    }
    expect(localStorage.getItem(magnificationKey)).toBe("2");
    expect(larger()?.getAttribute("aria-disabled")).toBe("true");
    await click(larger());
    expect(localStorage.getItem(magnificationKey)).toBe("2");
  });

  it("says Poster size, with − + and Default beside it and no number, Default the way back to the device's own", async () => {
    mounted = await mount(<MagnificationButton />);
    const { container } = mounted;
    await opened(container);
    const dialog = dialogOf(container);
    const setting = buttonNamed(container, "Smaller posters")?.parentElement;
    expect(setting?.textContent).toBe("Poster size−+Default");
    expect(dialog?.querySelector("input, .stepper, p")).toBeNull();
    expect(dialog?.textContent).not.toMatch(/\d/u);
    const toDefault = (): HTMLElement | undefined => buttonWithText(container, "Default");
    // At the device's own it does nothing, but stays where a remote's focus finds it.
    expect(toDefault()?.getAttribute("aria-disabled")).toBe("true");
    await click(buttonNamed(container, "Larger posters"));
    expect(toDefault()?.getAttribute("aria-disabled")).toBeNull();
    await click(toDefault());
    expect(localStorage.getItem(magnificationKey)).toBeNull();
    expect(posterWidth()).toBe("100px");
    expect(toDefault()?.getAttribute("aria-disabled")).toBe("true");
  });

  it("closes by the Done at its foot", async () => {
    mounted = await mount(<MagnificationButton />);
    const { container } = mounted;
    await opened(container);
    const done = dialogOf(container)?.querySelector("footer [role='button']");
    expect(done?.textContent).toBe("Done");
    await click(done);
    await settleUntil(() => dialogOf(container) === null);
    expect(dialogOf(container)).toBeNull();
  });
});
