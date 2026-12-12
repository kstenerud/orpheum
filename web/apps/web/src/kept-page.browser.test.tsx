// SPDX-License-Identifier: MPL-2.0

/**
 * Home kept under the Play page a card of it opened (D637), walked with a remote's keys in a real
 * browser at a Fire TV's page in Silk: Back finds the very page it left, drawn, not drawn again
 * (1.7–2.8 s on the owner's stick), focus on the card played and the window where it was, and the
 * card at the place the film was left at.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { focusTargetsIn } from "./focus-engine.ts";
import { directDecision } from "./test-fixtures.ts";
import { films, isDrawn, mountApp, viewer, walkServices, type Walking } from "./test-walk.tsx";

/** Home's read with film 7 watched placed of a thousand milliseconds, and six films newest. */
function homeWith(placed: number): Record<string, unknown> {
  return {
    continueWatching: [
      { id: 7, name: "Film 7", libraryId: 1, fileId: 70, positionMs: placed, durationMs: 1000 },
    ],
    newestFilms: films(6),
    newestSeries: [],
  };
}

/** The card Continue watching shows film 7 by. */
const CARD = '[aria-labelledby="continue-watching-heading"] a[href^="/play/70"]';

/** How far in Continue watching's card shows film 7, as its bar's value; undefined for no bar. */
function placeShown(): string | undefined {
  const card = document.querySelector(CARD)?.closest(".poster-card");
  return card?.querySelector("progress")?.getAttribute("value") ?? undefined;
}

/** What a walk from Home to film 7's Play page is answered: Home with the film a quarter in. */
function homeAnswers(): Record<string, unknown> {
  return {
    "GET /me": viewer,
    "GET /client-settings": {},
    "GET /home": homeWith(250),
    "POST /playback": directDecision({
      titleName: "Film 7",
      plays: { itemId: 7, kind: "film", libraryId: 1 },
      url: "/no-such-media",
    }),
  };
}

/** Where the window stood as the commit that showed the kept page ended, and in the frame after. */
interface WayBack {
  readonly atCommit: number;
  readonly inFirstFrame: number;
}

/**
 * Watches card's page show again: as the commit that shows it ends (a mutation's record is told
 * once the commit's script is done), where the window stands, and where it stands in the first
 * frame drawn after, asked for then, so after any frame callback the commit asked for, and before
 * the frame is drawn.
 */
function watchTheWayBack(card: Element): Promise<WayBack> {
  return new Promise((resolve) => {
    const watching = new MutationObserver(() => {
      if (card.getClientRects().length === 0) {
        return;
      }
      watching.disconnect();
      const atCommit = window.scrollY;
      // eslint-disable-next-line no-restricted-syntax -- measures the first frame after the commit, on purpose
      requestAnimationFrame(() => {
        resolve({ atCommit, inFirstFrame: window.scrollY });
      });
    });
    watching.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    });
  });
}

describe("Home kept under Play (D637)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    window.scrollTo({ top: 0, left: 0 });
  });

  it("is the page Back finds, focus on the card played, the window where it was, the card at the film's new place", async () => {
    await page.viewport(960, 480);
    const answers = homeAnswers();
    walking = await mountApp(walkServices(answers, "/"));
    await expect.poll(() => isDrawn(CARD)).toBe(true);
    expect(placeShown()).toBe("25");
    const card = document.querySelector<HTMLElement>(CARD);
    card?.focus();
    window.scrollTo({ top: 40, left: 0 });
    const scrolled = window.scrollY;
    expect(scrolled).toBeGreaterThan(0);
    // The film is watched further while it plays: Home's next read says so.
    answers["GET /home"] = homeWith(600);
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => isDrawn("video")).toBe(true);
    // Under Play, hidden, not taken away.
    expect(card?.isConnected).toBe(true);
    expect(card?.getClientRects()).toHaveLength(0);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.activeElement).toBe(card);
    expect(document.querySelector(CARD)).toBe(card);
    expect(window.scrollY).toBe(scrolled);
    await expect.poll(placeShown).toBe("60");
  });

  // Put back in the commit, the scroll laid the whole page out at once inside it, 650 ms on a Fire
  // TV stick; in the frame, it is the frame's own layout, and still no frame shows Home at its top.
  it("puts the window back in the first frame Home shows in, not in the commit that shows it", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(homeAnswers(), "/"));
    await expect.poll(() => isDrawn(CARD)).toBe(true);
    const card = document.querySelector<HTMLElement>(CARD);
    card?.focus();
    window.scrollTo({ top: 40, left: 0 });
    const scrolled = window.scrollY;
    expect(scrolled).toBeGreaterThan(0);
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => isDrawn("video")).toBe(true);
    // Where Play left the window: its top, or where its focus moved it to.
    const atPlay = window.scrollY;
    expect(atPlay).not.toBe(scrolled);
    const wayBack = card === null ? undefined : watchTheWayBack(card);
    await userEvent.keyboard("{Escape}");
    expect(await wayBack).toEqual({ atCommit: atPlay, inFirstFrame: scrolled });
  });

  // The input layer's arrows move only to what is drawn (focus-engine.ts isFocusTarget), and the
  // kept page, hidden, draws nothing: a remote on the Play page never lands on a card of Home's.
  it("lets no arrow on the Play page reach the hidden Home's controls", async () => {
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(homeAnswers(), "/"));
    await expect.poll(() => isDrawn(CARD)).toBe(true);
    const card = document.querySelector<HTMLElement>(CARD);
    card?.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => isDrawn("video")).toBe(true);
    expect(card?.isConnected).toBe(true);
    // What an arrow may move to, as the input layer finds it: the Play page's, none of Home's.
    const targets = focusTargetsIn(document);
    expect(targets.length).toBeGreaterThan(0);
    const hidden = targets.filter((each) => !each.checkVisibility());
    expect(hidden.map((each) => each.outerHTML.slice(0, 80))).toEqual([]);
  });
});
