// SPDX-License-Identifier: MPL-2.0

/**
 * The one Play page laid out by a real browser (D555 §8–9): the page is the film's alone, none of
 * the shell's navigation drawn with it (D722 §12), and the stage fills the window only in full
 * screen; a device held upright has its controls under the picture, never hidden, and one on its
 * side, or a computer, the overlay.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { playerSkippedEvent } from "@orpheum/player";
import { act } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { page } from "vitest/browser";

import { fillsWindowClass, toggleFullScreen } from "./film-fullscreen.ts";
import { directDecision } from "./test-fixtures.ts";
import {
  filmDetail,
  mountApp,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
} from "./test-walk.tsx";
import { uprightQuery } from "./device-description.ts";

/** Film 3's page and its file's playback, whose media the walk does not serve. */
const filmToPlay: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /items/103": filmDetail(103, "Film 3"),
  "POST /playback": directDecision({
    titleName: "Film 3",
    plays: { itemId: 103, kind: "film", libraryId: 1 },
    url: "/no-such-media",
  }),
};

let walking: Walking | undefined;

afterEach(() => {
  walking?.unmount();
  walking = undefined;
  vi.restoreAllMocks();
});

/**
 * Makes the device a finger's, as a phone's is: upright wherever the window is taller than wide. Its
 * screen says nothing of how it is turned, so the window's shape is asked (device-description.ts isScreenUpright):
 * a test's screen is a computer's, on its side.
 */
function heldByAFinger(): void {
  vi.spyOn(Screen.prototype, "orientation", "get").mockReturnValue(
    undefined as unknown as ScreenOrientation,
  );
  const own = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const list = own(query);
    if (query === uprightQuery) {
      const isTall = own("(orientation: portrait)").matches;
      Object.defineProperty(list, "matches", { get: () => isTall });
    }
    return list;
  });
}

/** Grants full screen as a browser does, telling the page; returns what is full screen. */
function grantsFullScreen(): () => Element | null {
  let fullScreen: Element | null = null;
  vi.spyOn(Document.prototype, "fullscreenElement", "get").mockImplementation(() => fullScreen);
  const grant = (asked: Element): Promise<void> => {
    fullScreen = asked;
    document.dispatchEvent(new Event("fullscreenchange"));
    return Promise.resolve();
  };
  vi.spyOn(Element.prototype, "requestFullscreen").mockImplementation(function (this: Element) {
    return grant(this);
  });
  vi.spyOn(Document.prototype, "exitFullscreen").mockImplementation(() => {
    fullScreen = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    return Promise.resolve();
  });
  return () => fullScreen;
}

/**
 * The Play page opened at a screen's size, once its film's load has failed, the page has heard it,
 * and it rests. The wait is for the video's error event, at which the page reads the failure, not
 * for its error: Firefox sets the error a task before it fires the event (idiosyncrasies.md), and
 * read between the two the page still waits to play, its play button named Pause.
 */
async function playPageAt(width: number, height: number): Promise<HTMLElement> {
  await page.viewport(width, height);
  const mounted = await mountApp(walkServices(filmToPlay, "/play/1030"));
  walking = mounted;
  await expect.poll(() => mounted.isVideoFailureHeard()).toBe(true);
  expect(document.querySelector("video")?.error?.code).toBeDefined();
  const stage = document.querySelector<HTMLElement>(".film-player__stage");
  if (stage === null) {
    throw new Error("no stage drawn");
  }
  return stage;
}

/** Where the page draws part (a selector); it fails the test when there is none. */
function boxOf(part: string): DOMRect {
  const element = document.querySelector(part);
  if (element === null) {
    throw new Error(`no ${part}`);
  }
  return element.getBoundingClientRect();
}

/** Whether the shell draws any navigation with the page: a rail or a bar of tabs. */
function hasNavigation(): boolean {
  return document.querySelector(".navigation") !== null;
}

/**
 * A computer's window narrower than the rail's 600 px, whose navigation is a phone's bar of tabs
 * (D722 §1): its Play page has no bar either (D722 §12).
 */
const narrowWindow = [599, 800] as const;

describe("the Play page without the shell's navigation, and full screen (D555 §9, D722 §12)", () => {
  it("draws neither rail nor bar beside the film where the navigation is the rail, in the page as in full screen (D722 §12)", async () => {
    grantsFullScreen();
    const stage = await playPageAt(1280, 800);
    expect(hasNavigation()).toBe(false);
    expect(stage.classList.contains(fillsWindowClass)).toBe(false);
    toggleFullScreen(stage, document);
    await expect.poll(() => stage.classList.contains(fillsWindowClass)).toBe(true);
    expect(hasNavigation()).toBe(false);
    expect(stage.getBoundingClientRect().height).toBe(window.innerHeight);
  });

  it("draws no bar of tabs under the film where the navigation is the tabs, and fills the window only in full screen", async () => {
    const fullScreen = grantsFullScreen();
    const stage = await playPageAt(...narrowWindow);
    expect(stage.classList.contains(fillsWindowClass)).toBe(false);
    expect(hasNavigation()).toBe(false);
    // A window as narrow as a phone's has the phone's player, with a mouse as with a finger (R42).
    expect(stage.querySelector(".player-overlay")).toBeNull();
    expect(document.querySelector(".page-controls")).not.toBeNull();
    toggleFullScreen(stage, document);
    await expect.poll(() => stage.classList.contains(fillsWindowClass)).toBe(true);
    expect(fullScreen()).toBe(document.documentElement);
    expect(hasNavigation()).toBe(false);
    expect(stage.getBoundingClientRect().height).toBe(window.innerHeight);
    toggleFullScreen(stage, document);
    await expect.poll(() => stage.classList.contains(fillsWindowClass)).toBe(false);
    expect(fullScreen()).toBeNull();
  });

  it("goes back into the page as the browser leaves full screen unasked (Escape)", async () => {
    grantsFullScreen();
    const stage = await playPageAt(...narrowWindow);
    toggleFullScreen(stage, document);
    await expect.poll(() => stage.classList.contains(fillsWindowClass)).toBe(true);
    await document.exitFullscreen();
    await expect.poll(() => stage.classList.contains(fillsWindowClass)).toBe(false);
  });
});

describe("the Play page upright and on its side (D555 §8)", () => {
  it("draws the controls under the picture on a phone held upright, never over it", async () => {
    heldByAFinger();
    const stage = await playPageAt(390, 844);
    expect(hasNavigation()).toBe(false);
    expect(document.querySelector(".player-overlay")).toBeNull();
    const controls = document.querySelector(".page-controls");
    expect(controls).not.toBeNull();
    expect(stage.contains(controls)).toBe(false);
    const video = stage.querySelector("video")?.getBoundingClientRect();
    expect(controls?.getBoundingClientRect().top).toBeGreaterThanOrEqual(video?.bottom ?? 0);
    expect(controls?.querySelector(':is(button, [role=button])[aria-label="Play"]')).not.toBeNull();
  });

  // P10 (D787): an upright phone's player says the time the film ends once, in the bar, its length
  // known; neither the panel nor the picture says it.
  it("says the time the film ends once, in the bar, on a phone held upright (P10)", async () => {
    heldByAFinger();
    const stage = await playPageAt(390, 844);
    const video = stage.querySelector("video")!;
    Object.defineProperty(video, "duration", { configurable: true, value: 600 });
    act(() => {
      video.dispatchEvent(new Event("durationchange"));
    });
    await expect.poll(() => document.querySelector(".page-controls .remote-pad")).not.toBeNull();
    expect(document.querySelector(".convenience-area__ends")).toBeNull();
    await expect.poll(() => (document.body.textContent.match(/Ends /gu) ?? []).length).toBe(1);
    const ends = [...document.querySelectorAll("body *")].find(
      (element) => element.children.length === 0 && element.textContent.includes("Ends "),
    );
    expect(ends?.closest(".now-playing")).not.toBeNull();
    expect(ends?.closest(".page-controls")).toBeNull();
  });

  // The owner, 2026-11-26: "The playback position and total time display should be directly under
  // the scrub bar on the right-hand side, right up close so that there's just enough clearance for
  // the position gadget to not overlap."
  it("draws the time close under the timeline's track at its end on a phone held upright", async () => {
    heldByAFinger();
    await playPageAt(390, 844);
    const range = boxOf('.page-controls input[type="range"]');
    const time = boxOf(".page-controls .remote-pad__time");
    const middle = range.top + range.height / 2;
    expect(Math.abs(time.right - (range.right - 8))).toBeLessThan(1.5);
    expect(time.left).toBeGreaterThan(range.left + range.width / 2);
    expect(time.top - middle).toBeGreaterThanOrEqual(7.5);
    expect(time.top - middle).toBeLessThanOrEqual(12);
  });

  // The owner, 2026-11-28: "On the playback page we don't need the full path back to the top
  // library, nor do we need a second copy of the title." D787 (P1, P4): the one way back in a window
  // is the bar's ‹, which names the film; none stands above the picture or over it, and the page's
  // heading is the screen reader's alone.
  for (const [layout, width, height] of [
    ["a phone held upright", 390, 844],
    ["a computer", 1280, 800],
  ] as const) {
    it(`has its one way back, the bar's ‹ up to what plays, and no trail or second name, on ${layout} (R41, P1, P4)`, async () => {
      if (width < height) {
        heldByAFinger();
      }
      await playPageAt(width, height);
      expect(document.querySelector(".up-trail")).toBeNull();
      await expect.poll(() => document.querySelectorAll(".player-back").length).toBe(1);
      const back = document.querySelector(".player-back")!;
      expect(back.closest(".now-playing")).not.toBeNull();
      expect(back.closest(".player-overlay")).toBeNull();
      expect(back.querySelector(".player-back__back")?.getAttribute("href")).toMatch(/\/103$/u);
      const headings = [...document.querySelectorAll("h1")];
      expect(headings.map((heading) => [heading.textContent, heading.className])).toEqual([
        ["Film 3", "play__title play__title--unseen"],
      ]);
      expect((document.body.textContent.match(/Film 3/gu) ?? []).length).toBe(2);
    });
  }

  // The owner, 2026-11-28: "Ideally the page should not scroll". The film's box alone gives way: on a
  // short phone the picture is drawn smaller, whole, and the pad's last row ends above the screen's
  // foot; before, the box kept the film's shape at the page's width and the page ran 35 px past it.
  it("fits the screen on a short phone held upright, the film's box giving way, nothing scrolled", async () => {
    heldByAFinger();
    const stage = await playPageAt(390, 720);
    const page = document.documentElement;
    await expect
      .poll(() => boxOf("video").height - (boxOf("video").width * 9) / 16)
      .toBeLessThan(-1);
    expect(page.scrollHeight).toBe(page.clientHeight);
    expect(boxOf(".page-controls").bottom).toBeLessThanOrEqual(page.clientHeight);
    const video = boxOf("video");
    expect(video.height).toBeGreaterThanOrEqual(120);
    expect(video.height).toBeLessThan((video.width * 9) / 16 - 1);
    expect(stage.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      boxOf(".page-controls").top + 16,
    );
  });

  // D825: before, the box kept the film's shape at the top, the spare room under it.
  it("gives the picture's box all the room above the controls where the screen has more than the film's shape needs, the film drawn whole in it, on a phone held upright (D825)", async () => {
    heldByAFinger();
    await playPageAt(390, 1100);
    const page = document.documentElement;
    expect(page.scrollHeight).toBe(page.clientHeight);
    const video = boxOf("video");
    expect(video.height).toBeGreaterThan((video.width * 9) / 16 + 1);
    expect(video.bottom).toBeCloseTo(boxOf(".page-controls").top, 0);
    expect(getComputedStyle(document.querySelector("video")!).objectFit).toBe("contain");
  });

  // The owner, 2026-11-28: "If there really isn't enough room, the page should be scrolled to the
  // bottom so that all of the controls are present."
  it("arrives at its foot, every control in sight, where the screen is too short even so", async () => {
    heldByAFinger();
    await playPageAt(390, 360);
    const page = document.documentElement;
    expect(page.scrollHeight).toBeGreaterThan(page.clientHeight);
    // Above the bar of what plays, its pill alone here, fixed over the page's foot (D766).
    await expect
      .poll(() => boxOf(".page-controls").bottom)
      .toBeLessThanOrEqual(boxOf(".now-playing").top + 0.5);
    expect(boxOf(".now-playing").bottom).toBeLessThanOrEqual(page.clientHeight + 0.5);
    expect(window.scrollY).toBeGreaterThan(0);
    expect(boxOf(".remote-pad__timeline").top).toBeGreaterThanOrEqual(0);
  });

  it("draws the overlay over the picture on a phone on its side", async () => {
    heldByAFinger();
    const stage = await playPageAt(844, 390);
    expect(stage.querySelector(".player-overlay")).not.toBeNull();
    expect(document.querySelector(".page-controls")).toBeNull();
  });

  it("draws the overlay on a phone held upright once full screen", async () => {
    heldByAFinger();
    grantsFullScreen();
    const stage = await playPageAt(390, 844);
    expect(document.querySelector(".page-controls")).not.toBeNull();
    toggleFullScreen(stage, document);
    await expect.poll(() => stage.querySelector(".player-overlay")).not.toBeNull();
    expect(document.querySelector(".page-controls")).toBeNull();
  });
});

// D774 §9: a computer's player fills the space above the bar, the picture and its controls together,
// with no frame around it and no empty band between it and the bar. Before, the picture was a
// rounded card inside the page's margins, at most 80% of the window's height, with the page's
// ground between it and the bar.
describe("the Play page on a computer (D774 §9)", () => {
  /** The Play page at a computer's window size, the notes of its failed load put away, as playing. */
  async function playingOnAComputerAt(width: number, height: number): Promise<HTMLElement> {
    const stage = await playPageAt(width, height);
    const put = document.createElement("style");
    put.textContent = ".play > .status-line { display: none; }";
    document.head.append(put);
    onTestFinished(() => {
      put.remove();
    });
    return stage;
  }

  for (const [width, height] of [
    [1280, 800],
    [1024, 1200],
    [1440, 600],
  ] as const) {
    it(`fills the space above the bar with the picture, edge to edge, no frame and no band, at ${String(width)} × ${String(height)}`, async () => {
      const stage = await playingOnAComputerAt(width, height);
      const root = document.documentElement;
      await expect
        .poll(() => boxOf(".now-playing").top - stage.getBoundingClientRect().bottom)
        .toBe(0);
      const box = stage.getBoundingClientRect();
      expect(box.top).toBe(0);
      expect(box.left).toBe(0);
      expect(box.right).toBe(root.clientWidth);
      expect(boxOf(".now-playing").bottom).toBe(root.clientHeight);
      const video = document.querySelector("video")!;
      expect(video.getBoundingClientRect().toJSON()).toEqual(box.toJSON());
      const look = getComputedStyle(video);
      expect(look.borderRadius).toBe("0px");
      expect(look.objectFit).toBe("contain");
      expect(getComputedStyle(document.querySelector(".app-shell")!).backgroundColor).toBe(
        "rgb(0, 0, 0)",
      );
      expect(root.scrollHeight).toBe(root.clientHeight);
    });
  }

  it("draws its controls over the picture, along its foot just above the bar", async () => {
    const stage = await playingOnAComputerAt(1280, 800);
    overlayShown();
    await expect
      .poll(() => stage.querySelector(".player-overlay")?.getAttribute("data-shown"))
      .toBe("full");
    const overlay = stage.querySelector(".player-overlay")!.getBoundingClientRect();
    expect(overlay.bottom).toBe(boxOf(".now-playing").top);
    expect(overlay.left).toBe(0);
    expect(overlay.right).toBe(document.documentElement.clientWidth);
    expect(document.querySelector(".page-controls")).toBeNull();
  });
});

/** The phone's player's parts in order down the page, each part's box: picture, timeline, pad, chips. */
function phoneParts(): Record<"picture" | "timeline" | "pad" | "chips" | "play" | "skip", DOMRect> {
  return {
    picture: boxOf("video"),
    timeline: boxOf(".phone-player .remote-pad__timeline"),
    pad: boxOf(".phone-player .remote-pad"),
    chips: boxOf(".phone-player .remote-pad__menus"),
    play: boxOf('.phone-player .remote-pad [aria-label="Play"]'),
    skip: boxOf('.phone-player .remote-pad [aria-label="Back 10 s"]'),
  };
}

/** The phone's player at 360 px: its parts in R42's order, its pad R43's, nothing wider than the screen. */
async function phonePlayerAt360(): Promise<ReturnType<typeof phoneParts>> {
  await playPageAt(360, 780);
  expect(document.querySelector(".player-overlay")).toBeNull();
  const parts = phoneParts();
  expect(parts.timeline.top + parts.timeline.height / 2).toBeGreaterThanOrEqual(
    parts.picture.bottom,
  );
  expect(parts.pad.top).toBeGreaterThanOrEqual(parts.timeline.bottom - 0.5);
  expect(parts.chips.top).toBeGreaterThanOrEqual(parts.pad.bottom - 0.5);
  expect(parts.play.height).toBeCloseTo(60, 0);
  expect(parts.skip.height).toBeCloseTo(48, 0);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  return parts;
}

describe("the phone's player (R42)", () => {
  it("one phone layout, the same under mouse and touch at 360 px", async () => {
    const underAMouse = await phonePlayerAt360();
    walking?.unmount();
    walking = undefined;
    heldByAFinger();
    const underAFinger = await phonePlayerAt360();
    // Each part's place under the timeline's top, and its size; the picture's own height is the
    // page's to give way (play.css) to the notes under the controls, which come as the film fails.
    const boxes = (parts: typeof underAMouse): string =>
      Object.entries(parts)
        .map(([part, box]) =>
          part === "picture"
            ? `${part} ${String(box.left)} ${String(box.width)}`
            : `${part} ${String(box.top - parts.timeline.top)} ${String(box.left)} ${String(box.width)}x${String(box.height)}`,
        )
        .join("\n");
    expect(boxes(underAFinger)).toBe(boxes(underAMouse));
  });
});

/** Whether the page shows any of the film's choices the menus hold (Sound timing is the Sound menu's). */
function isAChoiceShown(): boolean {
  return document.body.textContent.includes("Sound timing");
}

// The owner, 2026-11-26: the overlay's menus hold the film's choices, so under the film they showed
// twice; held upright, the controls under the film are the remote's pad.
describe("the film's choices, the menus' in every layout (the owner, 2026-11-26)", () => {
  it("are not under the film on a computer, whose overlay's menus hold them", async () => {
    await playPageAt(1280, 800);
    expect(isAChoiceShown()).toBe(false);
  });

  it("are not under the film on a phone on its side, whose controls lie over the picture", async () => {
    heldByAFinger();
    await playPageAt(844, 390);
    expect(isAChoiceShown()).toBe(false);
  });

  it("are not under the film on a phone held upright, whose pad's menus' row holds them, its ⤢ last", async () => {
    heldByAFinger();
    await playPageAt(390, 844);
    expect(isAChoiceShown()).toBe(false);
    await expect
      .poll(() => document.querySelector(".page-controls .remote-pad__menus"))
      .not.toBeNull();
    expect(document.querySelector(".page-controls .remote-pad")).not.toBeNull();
    expect(rowButtons().at(-1)?.getAttribute("aria-label")).toBe("Full screen");
  });
});

/** The buttons of the pad's menus' row under the film, in order. */
function rowButtons(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      ".page-controls .remote-pad__menus :is(button, [role=button])",
    ),
  ];
}

/** Every button of the controls under the film, by name, at its place now. */
function buttonPlaces(): string {
  return [...document.querySelectorAll<HTMLElement>(".page-controls :is(button, [role=button])")]
    .map((button) => {
      const box = button.getBoundingClientRect();
      return `${button.ariaLabel ?? ""} ${String(box.left)} ${String(box.top)}`;
    })
    .join("\n");
}

/** The middle of a box across. */
function middleOf(box: DOMRect): number {
  return box.left + box.width / 2;
}

// P12–P14 (D787): the controls one panel by the thumb, the row balanced on the pad's columns, and a
// phone 360 wide with its browser's bars (587 px of page, the bar of what plays in it) fitting it all.
describe("the controls under the film on a phone held upright (P12–P14, D787)", () => {
  /**
   * The Play page held upright at a screen's size as while its film plays: the notes of its failed
   * load, which the walk's media gives every film and a playing one has none of, put away.
   */
  async function playingUprightAt(width: number, height: number): Promise<void> {
    heldByAFinger();
    await playPageAt(width, height);
    const put = document.createElement("style");
    put.textContent = ".play > .status-line { display: none; }";
    document.head.append(put);
    onTestFinished(() => {
      put.remove();
    });
  }

  // D825 §2 amends P12's panel, whose corners were round and which stood 16 px in from the sides.
  it("are one grey panel at the page's foot, from side to side and square, 12 above the bar, its last buttons 24 px clear of it, on a black page (D825 §2)", async () => {
    await playingUprightAt(360, 587);
    const panel = document.querySelector<HTMLElement>(".page-controls .phone-player__panel")!;
    const box = panel.getBoundingClientRect();
    expect(box.left).toBe(0);
    expect(box.right).toBe(360);
    expect(getComputedStyle(panel).borderRadius).toBe("0px");
    expect(getComputedStyle(panel).backgroundColor).toBe("rgb(38, 38, 44)");
    expect(getComputedStyle(document.querySelector(".app-shell")!).backgroundColor).toBe(
      "rgb(0, 0, 0)",
    );
    expect(panel.querySelector(".remote-pad__timeline")).not.toBeNull();
    expect(panel.querySelector(".remote-pad")).not.toBeNull();
    expect(panel.querySelector(".remote-pad__menus")).not.toBeNull();
    await expect.poll(() => boxOf(".now-playing").top - box.bottom).toBeCloseTo(12, 0);
    const lowest = Math.max(...rowButtons().map((button) => button.getBoundingClientRect().bottom));
    expect(boxOf(".now-playing").top - lowest).toBeCloseTo(24, 0);
    expect(boxOf("video").top).toBeLessThan(box.top);
  });

  it("fit a phone 360 wide with its browser's bars, nothing scrolled, no button under 44 px, the pad's 44 and its play 52, its rows 8 apart (P14)", async () => {
    await playingUprightAt(360, 587);
    const page = document.documentElement;
    expect(page.scrollHeight).toBe(page.clientHeight);
    const buttons = [
      ...document.querySelectorAll<HTMLElement>(".page-controls :is(button, [role=button])"),
    ].filter((button) => button.getBoundingClientRect().width > 0);
    expect(buttons.length).toBeGreaterThan(3);
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      expect(Math.min(box.width, box.height), button.ariaLabel ?? "").toBeGreaterThanOrEqual(43.5);
    }
    expect(boxOf('.page-controls .remote-pad [aria-label="Back 10 s"]').height).toBeCloseTo(44, 0);
    expect(boxOf('.page-controls .remote-pad [aria-label="Play"]').height).toBeCloseTo(52, 0);
    expect(getComputedStyle(document.querySelector(".page-controls .remote-pad")!).rowGap).toBe(
      "8px",
    );
    // The picture's box reaches the panel, the room above it all the picture's (D825).
    expect(boxOf("video").bottom).toBeCloseTo(boxOf(".page-controls").top, 0);
  });

  it("keep the pad's usual sizes on a taller screen (P14)", async () => {
    await playingUprightAt(390, 844);
    expect(boxOf('.page-controls .remote-pad [aria-label="Back 10 s"]').height).toBeCloseTo(48, 0);
    expect(boxOf('.page-controls .remote-pad [aria-label="Play"]').height).toBeCloseTo(60, 0);
  });

  it("make the picture smaller, its shape kept, on a screen shorter still, before anything scrolls (P14)", async () => {
    await playingUprightAt(360, 480);
    const page = document.documentElement;
    expect(page.scrollHeight).toBe(page.clientHeight);
    await expect
      .poll(() => boxOf(".now-playing").top - boxOf(".page-controls .phone-player__panel").bottom)
      .toBeCloseTo(12, 0);
    const video = boxOf("video");
    // Shorter than the film's shape at the screen's width, which the picture now spans (D825).
    expect(video.height).toBeLessThan(360 * (9 / 16) - 1);
    // The box gives way, and the picture in it is drawn whole in its shape.
    expect(getComputedStyle(document.querySelector("video")!).objectFit).toBe("contain");
  });

  it("set the row's first button under back 10 s and ⤢ under forward 10 s (P13)", async () => {
    await playingUprightAt(360, 587);
    await expect.poll(() => rowButtons().length).toBeGreaterThan(1);
    const row = rowButtons();
    const back = boxOf('.page-controls .remote-pad [aria-label="Back 10 s"]');
    const forward = boxOf('.page-controls .remote-pad [aria-label="Forward 10 s"]');
    expect(Math.abs(middleOf(row[0]!.getBoundingClientRect()) - middleOf(back))).toBeLessThan(1);
    expect(row.at(-1)?.getAttribute("aria-label")).toBe("Full screen");
    expect(
      Math.abs(middleOf(row.at(-1)!.getBoundingClientRect()) - middleOf(forward)),
    ).toBeLessThan(1);
    const tops = new Set(row.map((button) => Math.round(button.getBoundingClientRect().top)));
    expect(tops.size).toBe(1);
  });

  it("move no button as the note of a stretch skipped comes, at the panel's top (P21)", async () => {
    await playingUprightAt(360, 587);
    await expect.poll(() => rowButtons().length).toBeGreaterThan(1);
    const before = buttonPlaces();
    act(() => {
      document
        .querySelector("video")!
        .dispatchEvent(
          new CustomEvent(playerSkippedEvent, { detail: { fromMs: 60_000, toMs: 62_000 } }),
        );
    });
    const sign = document.querySelector(".phone-player__top [role=button]");
    expect(sign).not.toBeNull();
    expect(sign!.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      boxOf('.page-controls input[type="range"]').top + 0.5,
    );
    const after = buttonPlaces()
      .split("\n")
      .filter((line) => !line.startsWith("What is wrong"))
      .join("\n");
    expect(after).toBe(before);
  });
});

/** How many signs named name the page shows, wherever they are: the shell's and the page's own alike. */
function signsShown(name: string): number {
  return [...document.querySelectorAll(`[aria-label="${name}"]`)].filter(
    (sign) =>
      sign.checkVisibility({ visibilityProperty: true }) && sign.getBoundingClientRect().width > 0,
  ).length;
}

/** Shows the overlay where there is one, as a mouse moved over the page does. */
function overlayShown(): void {
  for (const screenX of [5, 50]) {
    act(() => {
      (document.querySelector(".player-overlay") ?? document.body).dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          pointerType: "mouse",
          screenX,
          screenY: 5,
        }),
      );
    });
  }
}

/** How many drawn things' names start with start: the pill's "Playing and watching: …", a chip's of old. */
function chipsShown(start: string): number {
  return [...document.querySelectorAll(`[aria-label^="${start}"]`)].filter(
    (chip) =>
      chip.checkVisibility({ visibilityProperty: true }) && chip.getBoundingClientRect().width > 0,
  ).length;
}

/**
 * That the bar's one pill shows once in full screen, the overlay's, which hides the bar (D753,
 * D772 §4), and neither the two chips it replaced nor their old signs at all.
 */
async function expectEachSignOnce(): Promise<void> {
  overlayShown();
  await expect.poll(() => chipsShown("Playing and watching: ")).toBe(1);
  expect(chipsShown("Playing on: ") + chipsShown("Watching with: ")).toBe(0);
  expect(signsShown("Play on")).toBe(0);
  expect(signsShown("Watch Together")).toBe(0);
}

/**
 * That in the window the bar's one pill shows, once, where the film plays and whether anyone else
 * watches (D766 §3, replacing R13's two chips), and the overlay draws no sign of either.
 */
async function expectThePillTheBars(stage: HTMLElement): Promise<void> {
  overlayShown();
  await expect.poll(() => chipsShown("Playing and watching: ")).toBe(1);
  expect(chipsShown("Playing on: ")).toBe(0);
  expect(chipsShown("Watching with: ")).toBe(0);
  expect(signsShown("Play on")).toBe(0);
  expect(signsShown("Watch Together")).toBe(0);
  expect(
    document.querySelector(".now-playing__end [aria-label^='Playing and watching: ']"),
  ).not.toBeNull();
  expect(stage.querySelector(".player-overlay")).not.toBeNull();
  expect(stage.querySelector(".player-overlay .session-chip")).toBeNull();
}

/** That the phone's player, its pad drawn, shows neither Cast's sign nor Watch Together's (R44). */
async function expectNoSign(): Promise<void> {
  await expect.poll(() => document.querySelector(".page-controls .remote-pad")).not.toBeNull();
  expect(signsShown("Play on")).toBe(0);
  expect(signsShown("Watch Together")).toBe(0);
}

// The owner, 2026-11-26: "Cast and watch together buttons only show once (top bar if it's visible,
// bottom bar otherwise)."
describe("Cast's and Watch Together's signs, once each (the owner, 2026-11-26)", () => {
  // D722 §12: no form of the navigation draws a bar on the Play page, so the page's own controls
  // hold the signs wherever it is drawn.
  it("are not drawn in a computer's window as narrow as a phone's, the phone's one layout (R42, R44)", async () => {
    await playPageAt(...narrowWindow);
    await expectNoSign();
  });

  // D752 §2, D766 §3: in the window the bar, on every route, carries the pill, and the overlay none.
  it("are the bar's one pill on a computer whose navigation is the rail, the overlay drawing none", async () => {
    await expectThePillTheBars(await playPageAt(1280, 800));
  });

  it("are the bar's one pill on a phone on its side, as wide as the rail's pages, the overlay drawing none", async () => {
    heldByAFinger();
    await expectThePillTheBars(await playPageAt(844, 390));
  });

  it("are not drawn on a phone held upright (R44)", async () => {
    heldByAFinger();
    await playPageAt(390, 844);
    await expectNoSign();
  });

  it("are the overlay's bottom row's in full screen too", async () => {
    grantsFullScreen();
    const stage = await playPageAt(...narrowWindow);
    toggleFullScreen(stage, document);
    await expect.poll(() => stage.classList.contains(fillsWindowClass)).toBe(true);
    await expectEachSignOnce();
    expect(
      stage.querySelector(".player-overlay__buttons [aria-label^='Playing and watching: ']"),
    ).not.toBeNull();
  });

  it("are the overlay's bottom row's on a phone held upright once full screen", async () => {
    heldByAFinger();
    grantsFullScreen();
    const stage = await playPageAt(390, 844);
    toggleFullScreen(stage, document);
    await expect.poll(() => stage.querySelector(".player-overlay")).not.toBeNull();
    await expectEachSignOnce();
    expect(
      stage.querySelector(".player-overlay__buttons [aria-label^='Playing and watching: ']"),
    ).not.toBeNull();
  });
});

/** That the overlay's bottom row ends with its last button, and no button of its end group sits at the row's start. */
function expectRowAtTheEnd(stage: HTMLElement): void {
  const row = stage.querySelector<HTMLElement>(".player-overlay__buttons")!;
  const trailing = row.querySelector<HTMLElement>(".player-controls__trailing")!;
  const rowBox = row.getBoundingClientRect();
  const end = rowBox.right - Number.parseFloat(getComputedStyle(row).paddingRight);
  const start = rowBox.left + Number.parseFloat(getComputedStyle(row).paddingLeft);
  const buttons = [...trailing.querySelectorAll<HTMLElement>("[role=button], button")];
  expect(Math.abs(buttons.at(-1)!.getBoundingClientRect().right - end)).toBeLessThan(1.5);
  for (const button of buttons) {
    expect(button.getBoundingClientRect().left - start, button.ariaLabel ?? "").toBeGreaterThan(
      1.5,
    );
  }
}

// The owner, 2026-11-26: "For the bottom button row, always right-aligned".
describe("the overlay's bottom row, at its end in every layout (the owner, 2026-11-26)", () => {
  for (const [width, height] of [
    [1280, 800],
    [440, 800],
  ] as const) {
    it(`ends with its last button on a computer ${String(width)} wide, none wrapped to the start`, async () => {
      grantsFullScreen();
      const stage = await playPageAt(width, height);
      toggleFullScreen(stage, document);
      await expect.poll(() => stage.querySelector(".player-overlay__buttons")).not.toBeNull();
      overlayShown();
      expectRowAtTheEnd(stage);
    });
  }

  it("ends with its last button on a phone on its side, none wrapped to the start", async () => {
    heldByAFinger();
    const stage = await playPageAt(844, 390);
    overlayShown();
    await expect.poll(() => stage.querySelector(".player-overlay__buttons")).not.toBeNull();
    expectRowAtTheEnd(stage);
  });
});

// The owner, staging, 2026-12-15, a phone about 412 wide held upright: "whenever I start a watch
// together session, there's a bunch of text on top of the UI such that I can't tap anything".
describe("a Watch Together host's Play page on a phone held upright (the owner, 2026-12-15)", () => {
  afterEach(() => {
    window.sessionStorage.removeItem("orpheum.together.host");
  });

  it("draws no panel of the session's, every one of the player's controls tappable (D782 §2)", async () => {
    window.sessionStorage.setItem(
      "orpheum.together.host",
      JSON.stringify({ sessionId: 3, credential: "host-credential" }),
    );
    heldByAFinger();
    // A phone's width; its height, short of a phone's, stands in for the film this page cannot
    // load, whose picture is drawn at its least.
    await playPageAt(412, 600);
    await expect
      .poll(
        () =>
          document.querySelectorAll(
            '.page-controls :is(button, [role=button], input[type="range"])',
          ).length,
      )
      .toBeGreaterThan(5);
    // The session's place is the bar's pill and Talk, its panel under the film gone (the owner,
    // 2026-12-21).
    expect(document.querySelector(".together-panel")).toBeNull();
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        '.page-controls :is(button, [role=button], input[type="range"])',
      ),
    ];
    // Each control is what a tap at its middle reaches.
    const untappable = controls
      .filter((control) => {
        const box = control.getBoundingClientRect();
        const reached = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2,
        );
        return reached === null || !control.contains(reached);
      })
      .map((control) => control.getAttribute("aria-label") ?? control.tagName);
    expect(untappable).toEqual([]);
  });
});
