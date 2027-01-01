// SPDX-License-Identifier: MPL-2.0

/**
 * A keyboard that shrinks the window leaves the page as it was (device-description.ts's isShort): TV Bro's on the
 * owner's TCL took its 540-pixel window under a phone's on its side, You's frame laid its pages out
 * again, and the field chosen lost its focus and its keyboard, and Advanced settings its warning's
 * answer (the owner, 2026-12-25). The window shrunk as the keyboard shrinks it, in a real browser.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { measuredAtRest } from "./test-at-rest.ts";
import { anAdmin, mountApp, signedIn, walkServices, type Walking } from "./test-walk.tsx";

/** A television's page in TV Bro, and the same page under its keyboard. */
const televisionWindow = { width: 960, height: 540 };
const underTheKeyboard = { width: 960, height: 300 };

/** The field found by selector once it is drawn, clicked as TV Bro's pointer clicks. */
async function clickedField(selector: string): Promise<HTMLInputElement> {
  await expect.poll(() => document.querySelector(selector)).not.toBeNull();
  const field = document.querySelector<HTMLInputElement>(selector);
  if (field === null) {
    throw new Error(`no ${selector}`);
  }
  await userEvent.click(field);
  expect(document.activeElement).toBe(field);
  return field;
}

/**
 * The window shrunk as a keyboard coming up shrinks it, and what the page shows once at rest under it:
 * whether field is still drawn and has focus, and whether a dialog is open.
 */
async function underAKeyboard(
  field: HTMLInputElement,
): Promise<{ isDrawn: boolean; isFocused: boolean; isDialogOpen: boolean }> {
  await page.viewport(underTheKeyboard.width, underTheKeyboard.height);
  await expect.poll(() => window.innerHeight).toBe(underTheKeyboard.height);
  return await measuredAtRest(expect, () => ({
    isDrawn: field.isConnected,
    isFocused: document.activeElement === field,
    isDialogOpen: document.querySelector("dialog[open]") !== null,
  }));
}

describe("a keyboard shrinking the window", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("leaves Devices' code field drawn, and focus in it", async () => {
    await page.viewport(televisionWindow.width, televisionWindow.height);
    walking = await mountApp(
      walkServices({ ...signedIn, "GET /me/devices": { devices: [] } }, "/devices"),
    );
    const field = await clickedField(".device-activation__code-field");
    expect(await underAKeyboard(field)).toEqual({
      isDrawn: true,
      isFocused: true,
      isDialogOpen: false,
    });
  });

  it("leaves Advanced settings past its warning", async () => {
    await page.viewport(televisionWindow.width, televisionWindow.height);
    walking = await mountApp(walkServices(anAdmin, "/settings/advanced"));
    const show = (): HTMLElement | undefined =>
      [...document.querySelectorAll<HTMLElement>("dialog[open] button")].find(
        (each) => each.textContent.trim() === "Show advanced settings",
      );
    await expect.poll(show).toBeDefined();
    show()?.click();
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    const search = await clickedField('main input[type="search"]');
    expect(await underAKeyboard(search)).toEqual({
      isDrawn: true,
      isFocused: true,
      isDialogOpen: false,
    });
  });
});
