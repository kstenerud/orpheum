// SPDX-License-Identifier: MPL-2.0

import "./tokens.css";
import "./base.css";
import "./icon-button.css";
import "./list-box.css";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { formAttribute, inputAttribute, keepDeviceOnRoot } from "./device-on-root.ts";
import { inputModeNow } from "./input-mode.ts";

/** What the root says of the device now. */
function onRoot(): { readonly input: string | null; readonly form: string | null } {
  return {
    input: document.documentElement.getAttribute(inputAttribute),
    form: document.documentElement.getAttribute(formAttribute),
  };
}

/** An LG television's user agent, webOS's. */
const televisionAgent =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36";

describe("the device on the document's root (D734)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("says how the person presses and a desk's form in a wide window", async () => {
    await page.viewport(1024, 768);
    keepDeviceOnRoot();
    expect(onRoot()).toEqual({ input: inputModeNow(), form: "desk" });
  });

  it("follows the window across a phone's width without being asked again", async () => {
    await page.viewport(1024, 768);
    keepDeviceOnRoot();
    await page.viewport(599, 768);
    await expect.poll(() => onRoot().form).toBe("phone");
    await page.viewport(600, 768);
    await expect.poll(() => onRoot().form).toBe("desk");
  });

  it("is a television's at a phone's width too, pressed by its remote", async () => {
    await page.viewport(500, 768);
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(televisionAgent);
    keepDeviceOnRoot();
    expect(onRoot()).toEqual({ input: "remote", form: "television" });
  });

  it("fills what has focus lighter on a television alone, a coloured button keeping its colour and a list's choice filled as any (D740's boards 41–46)", async () => {
    const plain = document.createElement("button");
    plain.textContent = "Plain";
    const overFilm = document.createElement("button");
    overFilm.className = "icon-button icon-button--over-video";
    overFilm.ariaLabel = "Pause";
    const main = document.createElement("button");
    main.type = "submit";
    main.textContent = "Main";
    // A list's choice (ListOption), unfilled at rest by its own rule.
    const choice = document.createElement("button");
    choice.className = "list-box__option";
    choice.textContent = "Choice";
    // Out of the pointer's reach, so an earlier test's pointer resting where they land cannot
    // :hover them: hover follows hit testing, which skips them, and focus still reaches them.
    const outOfReach = document.createElement("div");
    outOfReach.style.pointerEvents = "none";
    outOfReach.append(plain, overFilm, main, choice);
    document.body.append(outOfReach);
    const fillOf = (button: HTMLElement): string => getComputedStyle(button).backgroundColor;
    const focusedFill = async (button: HTMLElement): Promise<string> => {
      button.focus({ focusVisible: true });
      await expect.poll(() => button.matches(":focus-visible")).toBe(true);
      // The fill eases in (base.css's transition): read it once it has.
      await Promise.all(button.getAnimations().map(async (easing) => await easing.finished));
      return fillOf(button);
    };
    try {
      await page.viewport(1024, 768);
      keepDeviceOnRoot();
      const atRest = [fillOf(plain), fillOf(overFilm), fillOf(main), fillOf(choice)];
      expect([
        await focusedFill(plain),
        await focusedFill(overFilm),
        await focusedFill(main),
        await focusedFill(choice),
      ]).toEqual(atRest);

      vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(televisionAgent);
      keepDeviceOnRoot();
      const tokens = getComputedStyle(document.documentElement);
      const probe = document.createElement("span");
      document.body.append(probe);
      const colourOf = (token: string): string => {
        probe.style.backgroundColor = tokens.getPropertyValue(token);
        return getComputedStyle(probe).backgroundColor;
      };
      const focused = [
        await focusedFill(plain),
        await focusedFill(overFilm),
        await focusedFill(main),
        await focusedFill(choice),
      ];
      const tokenFills = [colourOf("--color-focus-fill"), colourOf("--color-video-control-focus")];
      probe.remove();
      expect(focused).toEqual([...tokenFills, atRest[2], tokenFills[0]]);
      expect(focused[0]).not.toBe(atRest[0]);
    } finally {
      outOfReach.remove();
      vi.restoreAllMocks();
      keepDeviceOnRoot();
    }
  });

  it("gives a button its look under a mouse, and none under a finger, which leaves it behind (D734 §3)", async () => {
    const button = document.createElement("button");
    button.textContent = "Press";
    document.body.append(button);
    try {
      await page.viewport(1024, 768);
      keepDeviceOnRoot();
      const atRest = getComputedStyle(button).backgroundColor;
      await userEvent.hover(button);
      await expect.poll(() => getComputedStyle(button).backgroundColor).not.toBe(atRest);
      await userEvent.unhover(button);
      await expect.poll(() => getComputedStyle(button).backgroundColor).toBe(atRest);

      const ownMatchMedia = window.matchMedia.bind(window);
      vi.stubGlobal("matchMedia", (text: string) =>
        text === "(pointer: coarse)" ? { matches: true } : ownMatchMedia(text),
      );
      keepDeviceOnRoot();
      expect(onRoot().input).toBe("touch");
      await userEvent.hover(button);
      // eslint-disable-next-line no-restricted-syntax -- proves no look appears in the frames after
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(getComputedStyle(button).backgroundColor).toBe(atRest);
    } finally {
      vi.unstubAllGlobals();
      button.remove();
      keepDeviceOnRoot();
    }
  });
});
