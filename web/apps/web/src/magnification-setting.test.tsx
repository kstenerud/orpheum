// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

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

afterEach(() => {
  vi.restoreAllMocks();
  mounted?.unmount();
  mounted = undefined;
  localStorage.clear();
  document.documentElement.style.fontSize = "";
});

/** The setting's field's value, as drawn. */
function fieldOf(container: HTMLElement): string | undefined {
  return container.querySelector<HTMLInputElement>(".stepper input")?.value;
}

/** Presses the gear, and waits for its dialog's setting. */
async function opened(container: HTMLElement): Promise<void> {
  await click(buttonNamed(container, "Display"));
  await settleUntil(() => container.querySelector("dialog .stepper") !== null);
}

describe("a page of posters' gear (the owner, 2026-12-13)", () => {
  it("opens this device's magnification, which each step of 5% draws the page at, at once", async () => {
    mounted = await mount(<MagnificationButton />);
    const { container } = mounted;
    expect(container.querySelector(".stepper")).toBeNull();
    await opened(container);
    expect(fieldOf(container)).toBe("100");
    await click(buttonNamed(container, "5% smaller"));
    expect(document.documentElement.style.fontSize).toBe("95%");
    expect(localStorage.getItem(magnificationKey)).toBe("95");
    await click(buttonNamed(container, "5% larger"));
    await click(buttonNamed(container, "5% larger"));
    expect(document.documentElement.style.fontSize).toBe("105%");
    expect(fieldOf(container)).toBe("105");
  });

  // Focus in the field brought a Fire TV's keyboard up, which took the remote's keys (2026-12-13).
  it("opens with focus on its −, not in its field, where a television would raise its keyboard", async () => {
    mounted = await mount(<MagnificationButton />);
    await opened(mounted.container);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("5% smaller");
  });

  it("goes no smaller than 50%, its − unavailable there", async () => {
    chooseMagnification(55);
    mounted = await mount(<MagnificationButton />);
    const { container } = mounted;
    await opened(container);
    await click(buttonNamed(container, "5% smaller"));
    await click(buttonNamed(container, "5% smaller"));
    expect(document.documentElement.style.fontSize).toBe("50%");
    expect(fieldOf(container)).toBe("50");
    expect(buttonNamed(container, "5% smaller")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("offers the way back to the device's own only once one is set", async () => {
    mounted = await mount(<MagnificationButton />);
    const { container } = mounted;
    await opened(container);
    const back = (): HTMLElement | undefined =>
      buttonWithText(container, "Back to this device's own, 100%");
    expect(back()).toBeUndefined();
    await click(buttonNamed(container, "5% larger"));
    await click(back());
    expect(localStorage.getItem(magnificationKey)).toBeNull();
    expect(document.documentElement.style.fontSize).toBe("100%");
    expect(back()).toBeUndefined();
  });
});
