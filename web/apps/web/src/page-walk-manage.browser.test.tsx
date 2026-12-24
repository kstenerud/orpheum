// SPDX-License-Identifier: MPL-2.0

/**
 * Every page by a remote's arrows from its arrival, as page-walk.browser.test.tsx walks them, here
 * Manage's: each control on it must be reached, or a remote cannot use it.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { anAdmin, managePages, unreachedOnThePage } from "./test-walk.tsx";
import { mountApp, walkServices, type Walking } from "./test-walk.tsx";

/** The walk's tools: vitest's own expect and keyboard. */
const tools = {
  expect,
  keyboard: async (keys: string) => {
    await userEvent.keyboard(keys);
  },
};

describe("every page by a remote's arrows, on a Fire TV's page in Silk", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    window.scrollTo({ top: 0, left: 0 });
  });

  it.each(managePages)("reaches every control of %s from its arrival", async (path) => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(anAdmin, path));
    expect(await unreachedOnThePage(tools)).toEqual([]);
  });

  it("reaches every control of /settings/advanced past its warning, shown by the remote's OK (D836 §2)", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(anAdmin, "/settings/advanced"));
    const show = (): HTMLElement | undefined =>
      [...document.querySelectorAll<HTMLElement>("dialog[open] button")].find(
        (each) => each.textContent.trim() === "Show advanced settings",
      );
    await expect.poll(show).toBeDefined();
    for (let presses = 0; presses < 4 && document.activeElement !== show(); presses += 1) {
      await userEvent.keyboard("{ArrowRight}");
    }
    expect(document.activeElement).toBe(show());
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    await expect
      .poll(() => document.activeElement?.matches('main input[type="search"]'))
      .toBe(true);
    expect(await unreachedOnThePage(tools)).toEqual([]);
  });

  it("reaches each folder the first page offers as a library, by its tick (D527 §3)", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(anAdmin, "/welcome"));
    const ticked = (): string[] =>
      [...document.querySelectorAll("main label")]
        .filter((label) => label.querySelector('input[type="checkbox"]') !== null)
        .map((label) => label.textContent.trim());
    await expect.poll(ticked).toEqual(["Movies", "TV", "Holiday videos"]);
    expect(await unreachedOnThePage(tools)).toEqual([]);
  });
});
