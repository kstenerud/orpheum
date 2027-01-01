// SPDX-License-Identifier: MPL-2.0

/**
 * The trail (D367 §8) as a real browser lays it out and a press follows it: on a title's page and a
 * Play page, at a computer's, a phone's and a Fire TV's widths, nothing drawn over it, and on a Play
 * page its last part, what plays, a press away from that thing's own page (the owner, 2026-10-28).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { resumes, routeHref } from "./router.ts";
import { directDecision } from "./test-fixtures.ts";
import {
  drawnAll,
  filmDetail,
  isDrawn,
  mountApp,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
} from "./test-walk.tsx";

/** A Fire TV Stick's Silk, as the owner's says itself. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

/** The screens the trail is drawn on: a computer's window, a phone's, a Fire TV's page in Silk. */
const screens = [
  { name: "a computer's window", width: 1280, height: 800, isTelevision: false },
  { name: "a phone's screen", width: 390, height: 844, isTelevision: false },
  { name: "a Fire TV's page in Silk", width: 960, height: 480, isTelevision: true },
] as const;

/** Episode 23 of Long Run, S2E3 "Low Water": its page and its file's playback (file 230). */
const episodeToPlay: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /items/23": {
    id: 23,
    kind: "episode",
    name: "Low Water",
    identificationState: "identified",
    art: {},
    versions: [],
    extras: [],
    episode: { seriesId: 5, seriesName: "Long Run", seasonNumber: 2, episodeNumber: 3 },
  },
  "POST /playback": directDecision({
    titleName: "Low Water",
    plays: {
      itemId: 23,
      kind: "episode",
      libraryId: 1,
      libraryName: "Shows",
      episode: { seriesId: 5, seriesName: "Long Run", seasonNumber: 2, episodeNumber: 3 },
    },
    url: "/no-such-media",
  }),
};

/** The page's trail, once drawn. */
async function theTrail(): Promise<HTMLElement> {
  await expect.poll(() => isDrawn(".up-trail a")).toBe(true);
  const trail = document.querySelector<HTMLElement>(".up-trail");
  if (trail === null) {
    throw new Error("the page draws no trail");
  }
  return trail;
}

/**
 * Each point of the trail's parts that something else is drawn over, as "part at y": the banner, a
 * backdrop, a player. Each part is tried across its middle, near its top and near its bottom.
 */
function coveredPointsOf(trail: HTMLElement): string[] {
  const parts = [...trail.querySelectorAll("li, a")];
  return parts.flatMap((part) => {
    const box = part.getBoundingClientRect();
    return [0.2, 0.5, 0.8]
      .map((fraction) => box.top + box.height * fraction)
      .filter((y) => {
        const drawn = document.elementFromPoint(box.left + box.width / 2, y);
        return drawn === null || !trail.contains(drawn);
      })
      .map((y) => `${part.textContent} at ${y.toFixed(0)}`);
  });
}

/**
 * Draws a backdrop on a title's page, as WideArt does, an img of the class in its place behind the
 * title's first screen: the walk serves no art's bytes, and a backdrop that fails to load is not
 * drawn.
 */
function drawBackdrop(): void {
  const head = document.querySelector("article.title .title-head");
  if (head === null) {
    throw new Error("the page draws no title");
  }
  const backdrop = document.createElement("img");
  backdrop.className = "title-head__backdrop";
  backdrop.alt = "";
  backdrop.src = `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9"/></svg>',
  )}`;
  head.prepend(backdrop);
}

/**
 * Where the shell's frame ends on the page: a phone held upright has its bar of tabs under it, and
 * elsewhere the rail stands beside it (D722 §1). One of the two is drawn.
 */
function frameEdges(): {
  readonly railRight: number;
  readonly tabsTop: number;
} {
  const boxOf = (part: string): DOMRect | undefined =>
    document.querySelector(part)?.getBoundingClientRect();
  const frame = {
    railRight: boxOf(".navigation__rail")?.right,
    tabsTop: boxOf(".navigation__tabs")?.top,
  };
  if (Object.values(frame).every((edge) => edge === undefined)) {
    throw new Error("the shell drew neither its rail nor its tabs");
  }
  return {
    railRight: frame.railRight ?? 0,
    tabsTop: frame.tabsTop ?? Number.POSITIVE_INFINITY,
  };
}

describe.each(screens)("the trail, on $name", ({ width, height, isTelevision }) => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  // The backdrop rose into the trail's space and, a layer of its own by its mask, was drawn over
  // the trail's lower half (the owner, 2026-10-28: "covers half of the trail text").
  it("sits below the banner, beside the rail or above the tabs on a title's page, its backdrop below it, nothing drawn over it", async () => {
    if (isTelevision) {
      vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    }
    await page.viewport(width, height);
    walking = await mountApp(
      walkServices(
        {
          "GET /me": viewer,
          "GET /client-settings": {},
          "GET /items/103": filmDetail(103, "Metropolis"),
        },
        "/titles/103",
      ),
    );
    const trail = await theTrail();
    await expect.poll(() => isDrawn(".title-head__body")).toBe(true);
    drawBackdrop();
    const frame = frameEdges();
    const backdrop = document.querySelector(".title-head__backdrop")?.getBoundingClientRect();
    const box = trail.getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.left).toBeGreaterThanOrEqual(frame.railRight);
    expect(box.bottom).toBeLessThanOrEqual(frame.tabsTop);
    expect(backdrop?.top).toBeGreaterThanOrEqual(box.bottom);
    expect(coveredPointsOf(trail)).toEqual([]);
  });
});

describe.each(screens.filter((screen) => !screen.isTelevision))(
  "a Play page's way up, on $name",
  ({ width, height }) => {
    let walking: Walking | undefined;
    afterEach(() => {
      walking?.unmount();
      walking = undefined;
    });

    /**
     * The Play page's one ← (R41), once the film plays and a press has shown its controls: the
     * overlay's over the picture in a computer's window as in full screen, and the panel's where the
     * controls lie under the picture, a phone held upright; never a bar's, none being drawn on a
     * Play page (D913 §2). Each label of the ←s drawn, which is one: a way back parted from its
     * film's poster and lines (D789, D793) is its ‹ link.
     */
    async function theOneBack(): Promise<HTMLAnchorElement | undefined> {
      await expect.poll(() => isDrawn("video")).toBe(true);
      await userEvent.keyboard("{ArrowUp}");
      const backs = (): HTMLAnchorElement[] =>
        drawnAll(".player-back").map(
          (each) =>
            (each.querySelector<HTMLAnchorElement>(".player-back__back") ??
              each) as HTMLAnchorElement,
        );
      await expect
        .poll(() => backs().map((each) => each.getAttribute("aria-label")))
        .toEqual(["Back to S2E3 Low Water"]);
      const back = backs()[0];
      expect(back?.closest(width < height ? ".page-controls" : ".player-overlay")).not.toBeNull();
      expect(back?.closest(".now-playing")).toBeNull();
      return back;
    }

    // The owner, 2026-10-28: "When I play a video, there's no way to go directly back to the info
    // page", then: "it always leaves a trail that goes back to the info page before going any
    // further back". The Play page's way there is now its one ← alone, no trail (R41, D753 §2):
    // the player's own (D913 §2).
    it("draws no trail, its one ← naming what plays' page, and goes there in its place", async () => {
      await page.viewport(width, height);
      walking = await mountApp(walkServices(episodeToPlay, "/play/230"));
      const { navigation } = walking.services;
      const back = await theOneBack();
      expect(drawnAll(".up-trail")).toEqual([]);
      back?.click();
      await expect
        .poll(() => routeHref(navigation.route()))
        .toBe(routeHref({ screen: "title", itemId: 23 }));
      // Opened from outside: the episode's page in the Play page's place, nothing added.
      expect(navigation.behind()).toEqual([]);
    });

    it("goes back to the episode's page behind it, adding nothing", async () => {
      await page.viewport(width, height);
      walking = await mountApp(walkServices(episodeToPlay, "/titles/23"));
      const { navigation } = walking.services;
      await expect.poll(() => isDrawn(".title-head__body")).toBe(true);
      navigation.go({ screen: "play", fileId: 230, start: resumes });
      // The Play page's one ←, not the title page's trail left showing while Play's code loads.
      const back = await theOneBack();
      expect(drawnAll(".up-trail")).toEqual([]);
      back?.click();
      await expect
        .poll(() => routeHref(navigation.route()))
        .toBe(routeHref({ screen: "title", itemId: 23 }));
      expect(navigation.behind()).toEqual([]);
    });
  },
);
