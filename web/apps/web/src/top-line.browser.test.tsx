// SPDX-License-Identifier: MPL-2.0

/**
 * A page's top line walked with a remote's keys in a real browser (D714): Down from a tool at its far
 * right lands in the row under it however short that row is, on Home and on a listing page, at a Fire
 * TV's page in Silk and a desktop's window.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import {
  films,
  focusedName,
  isDrawn,
  isFocusIn,
  letteredFilms,
  mountApp,
  screens,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
} from "./test-walk.tsx";

/** A film partway watched, for Continue Watching. */
function partway(id: number, name: string): Record<string, unknown> {
  return { id, name, libraryId: 1, fileId: id * 10, positionMs: 500_000, durationMs: 1_000_000 };
}

/** Home with one film partway watched, over the twelve newest films: a short row over a long one. */
const oneToContinue: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /home": {
    continueWatching: [partway(201, "Metropolis")],
    newestFilms: films(12),
    newestSeries: [],
  },
};

/** A list of two films, shorter than the grid's row, each under its rail letter, in a library of films. */
const twoListed: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /home": { continueWatching: [] },
  "GET /items": { items: letteredFilms(2), nextCursor: "" },
  "GET /libraries": {
    libraries: [
      {
        id: 1,
        name: "Films",
        kind: "film",
        metadataSource: "nfoThenTmdb",
        changeDetection: "watch",
        isWritable: true,
        createdAtMs: 0,
      },
    ],
  },
};

/** The element selector names, drawn; a test's failure where there is none. */
function drawn(selector: string): HTMLElement {
  const element = [...document.querySelectorAll<HTMLElement>(selector)].find((each) =>
    each.checkVisibility(),
  );
  if (element === undefined) {
    throw new Error(`nothing drawn at ${selector}`);
  }
  return element;
}

/** The screens Home's gear is placed at: a phone's held upright beside a Fire TV's and a desktop's. */
const gearScreens = [...screens, { name: "a phone held upright", width: 390, height: 844 }];

describe.each(gearScreens)("Home's top line, on $name", ({ width, height }) => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("stands its gear at the far right of the line, its heading at the left (D714 §1)", async () => {
    await page.viewport(width, height);
    walking = await mountApp(walkServices(oneToContinue, "/"));
    await expect.poll(() => isDrawn('.home__bar [aria-label="Display"]')).toBe(true);
    const line = drawn(".home__bar").getBoundingClientRect();
    const gear = drawn('.home__bar [aria-label="Display"]').getBoundingClientRect();
    const heading = drawn(".home__heading").getBoundingClientRect();
    expect(Math.abs(line.right - gear.right)).toBeLessThanOrEqual(1);
    expect(Math.abs(heading.left - line.left)).toBeLessThanOrEqual(1);
    // On one line with it, level, however narrow the screen.
    expect(gear.top).toBeLessThan(heading.bottom);
  });
});

describe.each(screens)("a page's top line, on $name", ({ width, height }) => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
  });

  it("goes Down from Home's gear to the short row under it, not to a longer one further down (D714 §2)", async () => {
    await page.viewport(width, height);
    walking = await mountApp(walkServices(oneToContinue, "/"));
    await expect.poll(() => isDrawn(".continue-watching .poster-card__link")).toBe(true);
    drawn('.home__bar [aria-label="Display"]').focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(isFocusIn(".continue-watching")).toBe(true);
  });

  it.each(["/browse?library=1"])(
    "goes Down from %s's rightmost tool to the list of two under it, not the rail beside it (D714 §2)",
    async (path) => {
      await page.viewport(width, height);
      walking = await mountApp(walkServices(twoListed, path));
      await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
      await expect.poll(() => isDrawn(".listing-tools .list-criteria__button")).toBe(true);
      drawn(".listing-tools .list-criteria__button").focus();
      await userEvent.keyboard("{ArrowDown}");
      expect(isFocusIn(".poster-grid")).toBe(true);
    },
  );

  it.each(["/browse?library=1"])(
    "takes Left from %s's leftmost tool to the rail, never dropping to a poster (D714 §3, D722)",
    async (path) => {
      await page.viewport(width, height);
      walking = await mountApp(walkServices(twoListed, path));
      await expect.poll(() => isDrawn(".poster-grid .poster-card__link")).toBe(true);
      await expect.poll(() => isDrawn(".listing-tools .list-criteria__button")).toBe(true);
      const leftmost = drawn(".listing-tools :is(button, [role=button])");
      leftmost.focus();
      await userEvent.keyboard("{ArrowLeft}");
      expect(document.activeElement?.closest(".navigation__rail")).not.toBeNull();
      expect(focusedName()).not.toBe("");
    },
  );
});
