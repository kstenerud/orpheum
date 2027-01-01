// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { installOffer, keepInstallOffers, takeInstallOffer } from "./install-offer.ts";
import { loadedAtStart, sources } from "./test-imports.ts";

/** The browser's offer, its prompt answering as given, as the event it comes by. */
function offerEvent(prompt: () => Promise<unknown>): Event {
  const offer = new Event("beforeinstallprompt", { cancelable: true });
  Object.defineProperty(offer, "prompt", { value: prompt });
  return offer;
}

describe("the browser's offer to install the client (install-offer.ts)", () => {
  beforeAll(() => {
    keepInstallOffers(window);
  });

  afterEach(() => {
    window.dispatchEvent(new Event("appinstalled"));
  });

  it("is kept from the page's entry, before the page's part is loaded, which it can come before", () => {
    const entry = sources["./main.tsx"] ?? "";
    const keeping = entry.indexOf("keepInstallOffers(window);");
    expect(keeping).toBeGreaterThan(-1);
    expect(keeping).toBeLessThan(entry.indexOf("loadThisPagesPart("));
    // The entry stays small: the keeping brings nothing with it.
    expect([...loadedAtStart("./install-offer.ts").keys()]).toEqual(["./install-offer.ts"]);
  });

  it("is kept, and the browser's own prompt of it held back, none shown until asked (D715 §4)", () => {
    const prompt = vi.fn(() => Promise.resolve());
    const offer = offerEvent(prompt);
    window.dispatchEvent(offer);
    expect(installOffer()).toBeDefined();
    expect(offer.defaultPrevented).toBe(true);
    expect(prompt).not.toHaveBeenCalled();
  });

  it("is used up by its prompt, which it shows on the offer it came by", () => {
    const prompt = vi.fn(function (this: unknown) {
      return Promise.resolve(this);
    });
    const offer = offerEvent(prompt);
    window.dispatchEvent(offer);
    takeInstallOffer()?.();
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(prompt.mock.contexts[0]).toBe(offer);
    expect(installOffer()).toBeUndefined();
  });

  it("is forgotten once the client is installed by any way", () => {
    window.dispatchEvent(offerEvent(() => Promise.resolve()));
    window.dispatchEvent(new Event("appinstalled"));
    expect(installOffer()).toBeUndefined();
  });
});
