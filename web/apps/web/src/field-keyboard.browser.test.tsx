// SPDX-License-Identifier: MPL-2.0

/**
 * A text field's keyboard comes up only when the person chooses the field (field-keyboard.ts, D846):
 * one an arrow reached holds it down, and OK, a tap or typing gives it back, in a real browser.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import { mountApp, remoteWalk, signedIn, walkServices, type Walking } from "./test-walk.tsx";

const { press, drawn } = remoteWalk({
  expect,
  keyboard: async (keys) => {
    await userEvent.keyboard(keys);
  },
});

/** A Fire TV stick's Silk, which keeps OK on a text field and never passes it to the page. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

/** Devices' code field, where the page's first arrow goes (D845). */
function codeField(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>(".device-activation__code-field");
}

describe("a text field's keyboard", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    vi.restoreAllMocks();
    walking?.unmount();
    walking = undefined;
    document.body.replaceChildren();
  });

  /** Devices mounted, the first arrow pressed into its code field. */
  async function arrowedIntoTheCode(heard: string[]): Promise<HTMLInputElement | null> {
    await page.viewport(1280, 800);
    walking = await mountApp(
      walkServices({ ...signedIn, "GET /me/devices": { devices: [] } }, "/devices", heard),
    );
    await drawn(".device-activation__code-field");
    await press("{ArrowDown}");
    const field = codeField();
    expect(document.activeElement).toBe(field);
    return field;
  }

  it("is held down in a field an arrow reached, and OK brings it up and submits nothing", async () => {
    const heard: string[] = [];
    const field = await arrowedIntoTheCode(heard);
    expect(field?.getAttribute("inputmode")).toBe("none");
    await press("{Enter}");
    expect(field?.hasAttribute("inputmode")).toBe(false);
    expect(document.activeElement).toBe(field);
    // Submitting the empty code would have said so at the field.
    expect(document.querySelector(".field__error")).toBeNull();
    expect(heard.filter((request) => request.startsWith("POST"))).toEqual([]);
  });

  it("is given back as the person types into the field", async () => {
    const field = await arrowedIntoTheCode([]);
    await userEvent.keyboard("A");
    expect(field?.value).toBe("A");
    expect(field?.hasAttribute("inputmode")).toBe(false);
  });

  it("is given back as a tap on the field", async () => {
    const field = await arrowedIntoTheCode([]);
    if (field === null) {
      throw new Error("no code field");
    }
    await userEvent.click(field);
    expect(field.hasAttribute("inputmode")).toBe(false);
  });

  it("keeps the field's own inputmode, given back as focus leaves it", () => {
    const field = document.createElement("input");
    field.type = "text";
    field.setAttribute("inputmode", "numeric");
    document.body.append(field);
    focusWithTheBrowsersRing(field);
    expect(field.getAttribute("inputmode")).toBe("none");
    // Focus leaving for another field, sent as the browser sends it: Firefox's blur() sends nothing in
    // a frame that began without the window's focus, which the frame-focus keeper cannot give back
    // (F26; idiosyncrasies.md, "A page opening in Firefox takes the focus…").
    const next = document.createElement("input");
    document.body.append(next);
    field.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: next }));
    expect(field.getAttribute("inputmode")).toBe("numeric");
  });

  it("is not held on a television, whose browser keeps OK on a field for itself (D847)", () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    const field = document.createElement("input");
    field.type = "text";
    document.body.append(field);
    focusWithTheBrowsersRing(field);
    expect(document.activeElement).toBe(field);
    expect(field.hasAttribute("inputmode")).toBe(false);
  });
});
