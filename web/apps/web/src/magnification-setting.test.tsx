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
  document.documentElement.style.removeProperty("--poster-magnification");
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
    expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("0.95");
    expect(localStorage.getItem(magnificationKey)).toBe("95");
    await click(buttonNamed(container, "5% larger"));
    await click(buttonNamed(container, "5% larger"));
    expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("1.05");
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
    expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("0.5");
    expect(fieldOf(container)).toBe("50");
    expect(buttonNamed(container, "5% smaller")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("says Poster magnification, with the stepper and Default beside it and nothing else, Default the way back to the device's own", async () => {
    mounted = await mount(<MagnificationButton />);
    const { container } = mounted;
    await opened(container);
    const dialog = container.querySelector("dialog");
    expect(dialog?.querySelector(".stepper__label")?.textContent).toBe("Poster magnification");
    expect(
      dialog?.querySelector("h2, p, .stepper__caption:not(.stepper__caption--unshown)"),
    ).toBeNull();
    const toDefault = (): HTMLElement | undefined => buttonWithText(container, "Default");
    // At the device's own it does nothing, but stays where a remote's focus finds it.
    expect(toDefault()?.getAttribute("aria-disabled")).toBe("true");
    expect(toDefault()?.parentElement).toBe(dialog?.querySelector(".stepper")?.parentElement);
    await click(buttonNamed(container, "5% larger"));
    expect(toDefault()?.getAttribute("aria-disabled")).toBeNull();
    await click(toDefault());
    expect(localStorage.getItem(magnificationKey)).toBeNull();
    expect(document.documentElement.style.getPropertyValue("--poster-magnification")).toBe("1");
    expect(fieldOf(container)).toBe("100");
  });
});
