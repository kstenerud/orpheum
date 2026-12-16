// SPDX-License-Identifier: MPL-2.0

import "./tokens.css";
import "./base.css";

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
