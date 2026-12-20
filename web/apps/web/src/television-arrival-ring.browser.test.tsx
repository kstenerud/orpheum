// SPDX-License-Identifier: MPL-2.0

/**
 * A page's arrival on a television asks for the ring at once, whatever the browser's own rule for a
 * script's focus would say (focus-navigation.ts focusAndShow; the owner's walk of D732–D735,
 * 2026-12-18: Manage and Switch user, entered from the panel, drew no focus until an arrow). The
 * browser's rule is made to say "no ring" here as a television's browser can: the panel's row
 * holding focus unshown, and OK given as a press on it.
 *
 * What is read is the arrival's focus call, `focusVisible: true` asked, not `:focus-visible`: in the
 * full Firefox run this file's frame began without the window's focus (`document.hasFocus()` false
 * before the test did anything), a frame without it draws no ring for any script's focus, and
 * neither `window.focus()` from the frame nor the page brought to the front gave it back
 * (2026-12-18; idiosyncrasies.md, "A page opening in Firefox takes the focus from the test frame
 * opened before it"). Whether a television then draws it is VQ503's.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { page, userEvent } from "vitest/browser";

import { focusWithNoRing } from "./focus-navigation.ts";
import { onTelevision } from "./test-television.ts";
import {
  films,
  filmsLibrary,
  isFocusIn,
  mountAfterTheOpening,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
} from "./test-walk.tsx";

onTelevision({ vi, beforeEach, afterEach });

const signedIn: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /home": { continueWatching: [], newestFilms: films(6), newestSeries: [] },
  "GET /libraries": { libraries: [filmsLibrary(1, "Films")] },
  "GET /items": { items: films(6) },
  "GET /me/devices": { devices: [] },
};

/** Every focus given by script, by element and the options asked. */
let focusCalls: MockInstance<HTMLElement["focus"]> | undefined;
beforeEach(() => {
  focusCalls = vi.spyOn(HTMLElement.prototype, "focus");
});
afterEach(() => {
  focusCalls?.mockRestore();
});

/** Whether the last focus element was given asked for the ring. */
function wasLastFocusShown(element: HTMLElement): boolean {
  const calls = focusCalls?.mock.calls ?? [];
  const contexts = focusCalls?.mock.contexts ?? [];
  const last = contexts.findLastIndex((context) => context === element);
  return last >= 0 && calls[last]?.[0]?.focusVisible === true;
}

/** What has focus, as a failure shows it. */
function focused(): string {
  const element = document.activeElement;
  return `${element?.outerHTML.slice(0, 120) ?? "nothing"} shown=${String(element?.matches(":focus-visible"))}`;
}

/**
 * Opens the panel by the remote's Left, then chooses the place at href by a press on its row, the
 * row's focus first made unshown, so the browser's own rule would draw no ring for the arrival.
 */
async function chooseFromThePanel(href: string): Promise<Walking> {
  await page.viewport(960, 540);
  const services = { ...walkServices(signedIn, "/"), switchHousehold: () => undefined };
  const walking = await mountAfterTheOpening(services);
  await expect.poll(() => isFocusIn("main")).toBe(true);
  for (let presses = 0; presses < 12 && !isFocusIn(".navigation__panel"); presses++) {
    await userEvent.keyboard("{ArrowLeft}");
  }
  const row = document.querySelector<HTMLElement>(`.navigation__panel a[href="${href}"]`);
  expect(row, focused()).not.toBeNull();
  if (row !== null) {
    focusWithNoRing(row);
    await userEvent.click(row);
  }
  return walking;
}

describe("a page's arrival on a television", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("asks for the ring on You's first row at once, entered from the panel", async () => {
    walking = await chooseFromThePanel("/manage");
    await expect.poll(() => isFocusIn(".listed-pages__list"), { message: focused() }).toBe(true);
    const row = document.activeElement as HTMLElement;
    expect(row.getAttribute("aria-current"), focused()).toBe("page");
    expect(row.getAttribute("href"), focused()).toBe("/account");
    expect(wasLastFocusShown(row), focused()).toBe(true);
  });

  it("asks for the ring on Switch household at once, Switch user entered from You's list, which the panel leads to (D755 §1)", async () => {
    walking = await chooseFromThePanel("/manage");
    await expect.poll(() => isFocusIn(".listed-pages__list"), { message: focused() }).toBe(true);
    const row = document.querySelector<HTMLElement>('.listed-pages__list a[href="/switch-user"]');
    expect(row, focused()).not.toBeNull();
    if (row !== null) {
      // Entered by OK, as a remote enters it.
      focusWithNoRing(row);
      await userEvent.keyboard("{Enter}");
    }
    const switchHousehold = (): HTMLElement | undefined =>
      [...document.querySelectorAll<HTMLElement>("main button")].find(
        (button) => !button.hasAttribute("data-dangerous-action"),
      );
    await expect
      .poll(() => document.activeElement === switchHousehold(), { message: focused() })
      .toBe(true);
    const button = document.activeElement as HTMLElement;
    expect(button.hasAttribute("data-dangerous-action"), focused()).toBe(false);
    expect(wasLastFocusShown(button), focused()).toBe(true);
  });
});
