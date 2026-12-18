// SPDX-License-Identifier: MPL-2.0

/**
 * A page's arrival on a television is drawn at once, whatever the browser's own rule for a script's
 * focus says (focus-navigation.ts focusAndShow; the owner's walk of D732–D735, 2026-12-18: Manage and
 * Switch user, entered from the panel, drew no focus until an arrow). The browser's rule is made to
 * say "no ring" here as a television's browser can: the panel's row holding focus unshown, and OK
 * given as a press on it.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

  it("draws the ring on Manage's first row at once, entered from the panel", async () => {
    walking = await chooseFromThePanel("/manage");
    await expect.poll(() => isFocusIn(".listed-pages__list"), { message: focused() }).toBe(true);
    const row = document.activeElement as HTMLElement;
    expect(row.getAttribute("aria-current"), focused()).toBe("page");
    expect(row.matches(":focus-visible"), focused()).toBe(true);
    expect(getComputedStyle(row).outlineStyle).toBe("solid");
  });

  it("draws the ring on Switch household at once, Switch user entered from the panel", async () => {
    walking = await chooseFromThePanel("/switch-user");
    const switchHousehold = (): HTMLElement | undefined =>
      [...document.querySelectorAll<HTMLElement>("main button")].find(
        (button) => !button.hasAttribute("data-dangerous-action"),
      );
    await expect
      .poll(() => document.activeElement === switchHousehold(), { message: focused() })
      .toBe(true);
    const button = document.activeElement as HTMLElement;
    expect(button.matches(":focus-visible"), focused()).toBe(true);
    expect(getComputedStyle(button).outlineStyle).toBe("solid");
  });
});
