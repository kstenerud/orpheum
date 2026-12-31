// SPDX-License-Identifier: MPL-2.0

/**
 * The skip over a television's film, as a real browser draws it and a remote presses it (b1.md
 * Phase C): shown alone in the overlay's convenience area as its segment plays, focused, so OK
 * skips to the segment's end.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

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
import { HAVE_CURRENT_DATA } from "@orpheum/sdk/media-element";

/** File 1030's page and playback, its intro from 60 s to 90 s, whose media the test does not serve. */
const filmWithAnIntro: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /items/103": filmDetail(103, "Film 3"),
  "POST /playback": directDecision({
    titleName: "Film 3",
    plays: { itemId: 103, kind: "film", libraryId: 1 },
    url: "/no-such-media",
    segments: [{ type: "intro", startMs: 60_000, endMs: 90_000 }],
  }),
  "GET /files/1030/up-next": {},
};

/** A Fire TV Stick's Silk, as the owner's says itself. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

/** The overlay's state, as it draws it. */
function shown(): string | null | undefined {
  return document.querySelector(".player-overlay")?.getAttribute("data-shown");
}

/**
 * The page's video once its load has failed, as with no media served, standing at startPositionSeconds of 600 s with
 * a frame there.
 */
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
  // A frame where it stands, as a playing film has: the skip waits for one (segments.tsx).
  Object.defineProperty(video, "readyState", {
    configurable: true,
    get: () => HAVE_CURRENT_DATA,
  });
  return video;
}

describe("the skip over a television's film", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  it("shows alone over the film inside its segment, focused, and OK seeks to the segment's end", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    vi.spyOn(Element.prototype, "requestFullscreen").mockRejectedValue(new Error("refused"));
    await page.viewport(960, 480);
    const services = walkServices(filmWithAnIntro, "/play/1030", []);
    walking = await mountApp(services);
    const video = await theVideoAt(walking, 70);
    await expect
      .poll(() => {
        video.dispatchEvent(new Event("timeupdate"));
        return shown();
      })
      .toBe("convenience");
    const skip = document.querySelector(".player-overlay .offer-card__take");
    expect(skip?.textContent).toBe("Skip intro");
    await expect.poll(() => document.activeElement === skip).toBe(true);
    const card = document.querySelector(".player-overlay .offer-card");
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    // As tall as an Up next card, its still's 4.5rem and the card's padding; as wide as its words and
    // button with the card's room at each side, far short of an Up next card's 26rem.
    const box = card?.getBoundingClientRect();
    const padding = Number.parseFloat(getComputedStyle(card ?? document.body).paddingInlineStart);
    expect(box?.height).toBeCloseTo(6 * rem, 0);
    expect(padding).toBe(rem);
    // The button reaches half a step into the card's room (offer-card.css), so its words sit a step in.
    const reach = Number.parseFloat(getComputedStyle(skip ?? document.body).marginInlineStart);
    const button = skip?.getBoundingClientRect().width ?? 0;
    expect(box?.width).toBeCloseTo(button + 2 * (padding + reach), 0);
    expect(box?.width).toBeLessThan(13 * rem);
    await userEvent.keyboard("{Enter}");
    expect(video.currentTime).toBe(90);
    video.dispatchEvent(new Event("seeked"));
    // Gone from the document, not only hidden: the skip is not drawn at all once it seeks.
    await expect.poll(() => document.querySelector(".offer-card__take")).toBeNull();
    await expect.poll(shown).toBe("hidden");
  });
});

/** Makes the device's pointer a finger, as a phone's is, for what asks (pointer: coarse). */
function heldByAFinger(): void {
  const own = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const list = own(query);
    if (query === "(pointer: coarse)") {
      Object.defineProperty(list, "matches", { get: () => true });
    }
    return list;
  });
}

/** Waits ms of the real clock, as a finger's lift and a browser's click take. */
async function after(ms: number): Promise<void> {
  // eslint-disable-next-line no-restricted-syntax -- a real finger's timing and the product's timers waited out, never a guess at the machine
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** What a finger's tap at x, y in the window makes its events with. */
function touchAt(x: number, y: number): PointerEventInit {
  const at = { clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true };
  return { ...at, pointerType: "touch", pointerId: 7, isPrimary: true };
}

/**
 * A finger's tap at x, y as a phone's browser gives it: the pointer's down and up on what lies under
 * it then, and its click a moment after, on what lies there by then, React's answer to the lift
 * drawn between.
 */
async function tapAt(x: number, y: number): Promise<void> {
  const tap = touchAt(x, y);
  document.elementFromPoint(x, y)?.dispatchEvent(new PointerEvent("pointerdown", tap));
  await after(50);
  document.elementFromPoint(x, y)?.dispatchEvent(new PointerEvent("pointerup", tap));
  // eslint-disable-next-line no-restricted-syntax -- the frame a browser takes between a touch's lift and its click
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await after(20);
  document.elementFromPoint(x, y)?.dispatchEvent(new MouseEvent("click", { ...tap, detail: 1 }));
}

/** File 1030's page and playback, its intro from its start to 59 s, so the skip shows as it opens. */
const filmOpeningOnItsIntro: WalkAnswers = {
  ...filmWithAnIntro,
  "POST /playback": directDecision({
    titleName: "Film 3",
    plays: { itemId: 103, kind: "film", libraryId: 1 },
    url: "/no-such-media",
    segments: [{ type: "intro", startMs: 0, endMs: 59_000 }],
  }),
};

describe("the skip over a phone's film, tapped (the owner, 2026-12-04)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  /** A phone on its side, laid out as a phone's, the skip shown alone over its film at 5 s. */
  async function skipShownAlone(): Promise<HTMLVideoElement> {
    heldByAFinger();
    await page.viewport(851, 393);
    walking = await mountApp(walkServices(filmOpeningOnItsIntro, "/play/1030", []));
    const video = await theVideoAt(walking, 5);
    await expect
      .poll(() => {
        video.dispatchEvent(new Event("timeupdate"));
        return shown();
      })
      .toBe("convenience");
    expect(document.querySelector(".player-overlay")?.getAttribute("data-layout")).toBe("phone");
    return video;
  }

  /** The skip's card, where it is drawn. */
  function card(): DOMRect {
    const drawn = document.querySelector(".player-overlay .offer-card");
    if (drawn === null) {
      throw new Error("no skip over the film");
    }
    return drawn.getBoundingClientRect();
  }

  // The tap opened the overlay, whose shield came up over the card at once and took the tap's click.
  it("skips at a tap on the card shown alone", async () => {
    const video = await skipShownAlone();
    const box = card();
    await tapAt(box.left + box.width / 2, box.top + box.height / 2);
    await expect.poll(() => video.currentTime).toBe(59);
  });

  // The card's room around its button was the picture's: a tap there hid the controls and the card.
  it("skips at a tap on the card's room around its button, the controls shown staying", async () => {
    const video = await skipShownAlone();
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(shown).toBe("full");
    await after(800); // past the shield's hold of the controls just shown
    const box = card();
    await tapAt(box.left + 4, box.top + box.height / 2);
    await expect.poll(() => video.currentTime).toBe(59);
    await after(500); // past a side's wait for a second tap
    expect(shown()).toBe("full");
  });
});
