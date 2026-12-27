// SPDX-License-Identifier: MPL-2.0

/**
 * Where the Up next card sits over a television's film, as a real browser lays it out: at the film's
 * top right, in the same place with or without the rest of the overlay (D794, amending R56; the
 * owner, 2026-11-09, for its staying put).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { fromTheStart, routeHref } from "./router.ts";
import { directDecision } from "./test-fixtures.ts";
import {
  filmDetail,
  isDrawn,
  mountApp,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
} from "./test-walk.tsx";

/** File 1030's page and playback, whose media the test does not serve, and S1E3 "Bag" after it. */
const filmToPlay: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /items/103": filmDetail(103, "Film 3"),
  "POST /playback": directDecision({
    titleName: "Film 3",
    plays: { itemId: 103, kind: "film", libraryId: 1 },
    url: "/no-such-media",
  }),
  "GET /files/1030/up-next": {
    upNext: {
      episode: {
        itemId: 104,
        fileId: 1040,
        name: "Bag",
        groupNumber: 1,
        numberInGroup: 3,
        isPartway: false,
      },
      ordering: "aired",
    },
  },
};

/** A Fire TV Stick's Silk, as the owner's says itself. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

/** Presses keys as a remote does: real key events, the browser's own handling with them. */
async function press(keys: string): Promise<void> {
  await userEvent.keyboard(keys);
}

/**
 * Clicks control of the overlay, which a press has shown, showing it again by a press, as a person
 * does, where its time ran out before the click landed: the overlay hides three seconds after the
 * last press of a playing film (D407 §6), on the real clock, which a loaded run can outlast between
 * seeing it shown and the click (F30).
 */
async function clickShown(control: HTMLElement): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await userEvent.click(control, { timeout: 2000 });
      return;
    } catch (error) {
      if (shown() === "full" || attempt === 3) {
        throw error;
      }
    }
    await press("{ArrowUp}");
    await expect.poll(shown).toBe("full");
  }
}

/** The overlay's state, as it draws it. */
function shown(): string | null | undefined {
  return document.querySelector(".player-overlay")?.getAttribute("data-shown");
}

/** The page's video once its load has failed, as with no media served, standing at startPositionSeconds of 600 s. */
async function theVideoAt(
  walking: Walking,
  startPositionSeconds: number,
): Promise<HTMLVideoElement> {
  await expect.poll(() => isDrawn("video")).toBe(true);
  const video = document.querySelector("video");
  if (video === null) {
    throw new Error("the player draws no video");
  }
  await expect.poll(() => walking.isVideoFailureHeard()).toBe(true);
  expect(video.error?.code).toBeDefined();
  let positionSeconds = startPositionSeconds;
  Object.defineProperty(video, "duration", { configurable: true, get: () => 600 });
  Object.defineProperty(video, "currentTime", {
    configurable: true,
    get: () => positionSeconds,
    set: (toSeconds: number) => {
      positionSeconds = toSeconds;
    },
  });
  Object.defineProperty(video, "paused", { configurable: true, get: () => false });
  return video;
}

describe("Up next over a television's film", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  /** The offer's card and the film's stage, as the browser lays them out. */
  function boxes(): { readonly card: DOMRect; readonly stage: DOMRect } {
    const card = document.querySelector(".player-overlay .offer-card");
    const stage = document.querySelector(".film-player__stage");
    if (card === null || stage === null) {
      throw new Error("no Up next card over the film's stage");
    }
    return { card: card.getBoundingClientRect(), stage: stage.getBoundingClientRect() };
  }

  /**
   * Expects the card at the stage's top right (D794, amending R56): its end within 5 % of the stage's,
   * all of it in the stage's top-right quarter, and where it first stood (first), whatever of the
   * overlay shows. Returns its box.
   */
  function expectsTheTopRightCorner(first?: DOMRect): DOMRect {
    const { card, stage } = boxes();
    expect(stage.right - card.right).toBeLessThanOrEqual(stage.width * 0.05);
    expect(card.bottom).toBeLessThanOrEqual(stage.top + stage.height / 2);
    expect(card.left).toBeGreaterThanOrEqual(stage.left + stage.width / 2);
    if (first !== undefined) {
      expect(Math.abs(card.top - first.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(card.right - first.right)).toBeLessThanOrEqual(1);
    }
    return card;
  }

  // At the film's top right (D794, amending R56): it moves with nothing the overlay shows.
  it("sits at the film's top right, there through a seek's scrub bar and the whole overlay, and OK still plays it", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    vi.spyOn(Element.prototype, "requestFullscreen").mockRejectedValue(new Error("refused"));
    await page.viewport(960, 480);
    const heard: string[] = [];
    const services = walkServices(filmToPlay, "/play/1030", heard);
    walking = await mountApp(services);
    const video = await theVideoAt(walking, 590); // ten seconds from the end, within Up next's lead
    // What plays next is asked for once the film has played (up-next.tsx).
    await expect
      .poll(() => {
        video.dispatchEvent(new Event("playing"));
        return heard.includes("GET /files/1030/up-next");
      })
      .toBe(true);
    await expect
      .poll(() => {
        video.dispatchEvent(new Event("timeupdate"));
        return shown();
      })
      .toBe("convenience");
    const first = expectsTheTopRightCorner();
    // A seek shows the scrub bar along the film's bottom, and the offer stays in its corner (Q3).
    await press("{ArrowLeft}");
    await expect.poll(shown).toBe("scrub");
    expectsTheTopRightCorner(first);
    const { stage } = boxes();
    const scrub = document.querySelector(".player-overlay .timeline__range");
    expect(scrub?.getBoundingClientRect().top).toBeGreaterThan(stage.top + stage.height / 2);
    // All of the overlay shown, the card stays in its corner (the owner, 2026-11-09), and the rows
    // are along the film's bottom, clear of it.
    await press("{ArrowUp}");
    await expect.poll(shown).toBe("full");
    expectsTheTopRightCorner(first);
    const buttons = document.querySelector(".player-overlay__buttons");
    expect(buttons?.getBoundingClientRect().top).toBeGreaterThan(stage.top + stage.height / 2);
    // Back hides the overlay and leaves the offer in its corner, where a remote's OK presses it.
    await press("{Escape}");
    await expect.poll(shown).toBe("convenience");
    expectsTheTopRightCorner(first);
    await press("{Enter}");
    await expect
      .poll(() => routeHref(services.navigation.route()))
      .toBe(routeHref({ screen: "play", fileId: 1040, itemId: 104, start: fromTheStart }));
  });

  /** A Fire TV's film ten seconds from its end, Up next shown in its corner alone. */
  async function offerShown(): Promise<ReturnType<typeof walkServices>> {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    vi.spyOn(Element.prototype, "requestFullscreen").mockRejectedValue(new Error("refused"));
    await page.viewport(960, 480);
    const heard: string[] = [];
    const services = walkServices(filmToPlay, "/play/1030", heard);
    walking = await mountApp(services);
    const video = await theVideoAt(walking, 590);
    await expect
      .poll(() => {
        video.dispatchEvent(new Event("playing"));
        return heard.includes("GET /files/1030/up-next");
      })
      .toBe(true);
    await expect
      .poll(() => {
        video.dispatchEvent(new Event("timeupdate"));
        return shown();
      })
      .toBe("convenience");
    return services;
  }

  /** The Up next card's own button, the one that plays it. */
  function upNextPlay(): Element | null {
    return document.querySelector(".player-overlay .offer-card .offer-card__take");
  }

  // Up landed on the card's ✕, so OK put the offer away rather than playing the next episode (the
  // owner, 2026-11-23): the card has no ✕, and Up reaches its play first.
  it("has no ✕, and a remote's Up from the overlay's buttons reaches its play first, which OK plays", async () => {
    const services = await offerShown();
    expect(document.querySelectorAll(".player-overlay .offer-card button")).toHaveLength(1);
    await press("{ArrowUp}");
    await expect.poll(shown).toBe("full");
    document
      .querySelector<HTMLElement>(
        '.player-overlay :is(button, [role=button])[aria-label="Full screen"]',
      )
      ?.focus();
    const walked: string[] = [];
    for (let step = 0; step < 4 && document.activeElement !== upNextPlay(); step += 1) {
      await press("{ArrowUp}");
      walked.push(document.activeElement?.className ?? "");
    }
    expect(document.activeElement, walked.join(", ")).toBe(upNextPlay());
    await press("{Enter}");
    await expect
      .poll(() => routeHref(services.navigation.route()))
      .toBe(routeHref({ screen: "play", fileId: 1040, itemId: 104, start: fromTheStart }));
  });

  it("is put away by a remote's Back, the film playing on, and the next Back leaves the film", async () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause");
    const services = await offerShown();
    pause.mockClear(); // the film as it came to its end; from here it plays on
    await press("{Escape}");
    await expect.poll(upNextPlay).toBeNull();
    expect(services.navigation.route().screen).toBe("play");
    expect(pause).not.toHaveBeenCalled();
    await press("{Escape}");
    await expect.poll(() => services.navigation.route().screen).not.toBe("play");
  });

  // On a device with no Back key the player's own Back does it (the owner, 2026-11-23).
  it("is put away by the player's own Back, the film playing on, whose next press leaves the film", async () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause");
    const services = await offerShown();
    pause.mockClear();
    await press("{ArrowUp}");
    await expect.poll(shown).toBe("full");
    const up = document.querySelector<HTMLElement>(".player-overlay .player-overlay__up");
    await clickShown(up!);
    await expect.poll(upNextPlay).toBeNull();
    expect(services.navigation.route().screen).toBe("play");
    expect(pause).not.toHaveBeenCalled();
    // The film plays on, so the overlay hides three seconds after the last press (D407 §6), its Back
    // with it: a press shows it again first, as a person does, however long the run took to here.
    await press("{ArrowUp}");
    await expect.poll(shown).toBe("full");
    await clickShown(up!);
    await expect.poll(() => services.navigation.route().screen).not.toBe("play");
  });
});
