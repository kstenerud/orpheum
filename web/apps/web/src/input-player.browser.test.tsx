// SPDX-License-Identifier: MPL-2.0

/**
 * The player walked with a remote's keys in a real browser at a Fire TV's page in Silk and a
 * desktop's window (controller-input-2026-10-25.md §6.1 item 4): every control under the video
 * reached by arrows, the video seeked by Left and Right and played and paused by OK, and Back
 * leaving the page for the film's, focus where it was.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { fillsWindowClass, toggleFullScreen } from "./film-fullscreen.ts";
import { focusTargetsIn } from "./focus-engine.ts";
import { fromTheStart, routeHref } from "./router.ts";
import { seekStepMs } from "./seek-ahead.ts";
import { directDecision } from "./test-fixtures.ts";
import { reachedFrom } from "./test-reach.ts";
import {
  drawnAll,
  filmDetail,
  isDrawn,
  mountApp,
  viewer,
  walkServices,
  type Walking,
  type WalkAnswers,
  pressesUntil,
} from "./test-walk.tsx";

/** The screens the walks are made at: a Fire TV's page in Silk, and a desktop's window. */
/** The full-screen button, found by its name as a viewer finds it (it takes no class of its own). */
const FULL_SCREEN = '[role]:is([aria-label="Full screen"], [aria-label="Leave full screen"])';

const screens = [
  { name: "a Fire TV's page in Silk", width: 960, height: 480 },
  { name: "a desktop's window", width: 1280, height: 800 },
] as const;

/** Film 3's page and its file's playback, whose media the walk does not serve. */
const filmToPlay: WalkAnswers = {
  "GET /me": viewer,
  "GET /client-settings": {},
  "GET /items/103": filmDetail(103, "Film 3"),
  "POST /playback": directDecision({
    titleName: "Film 3",
    plays: { itemId: 103, kind: "film", libraryId: 1 },
    url: "/no-such-media",
    subtitles: [
      {
        streamId: 5,
        language: "en",
        isDefault: false,
        isForced: false,
        isHearingImpaired: false,
        assUrl: "/no-such-subtitle.ass",
        vttUrl: "/no-such-subtitle.vtt",
      },
    ],
    audioTracks: [
      { streamId: 80, audioTrackIndex: 0, language: "en", kind: "plain" },
      { streamId: 81, audioTrackIndex: 1, language: "fr", kind: "commentary" },
    ],
  }),
};

/** Presses keys as a remote does: real key events, the browser's own handling with them. */
async function press(keys: string): Promise<void> {
  await userEvent.keyboard(keys);
}

const pressUntil = pressesUntil(press); // a key until a test holds, at most 12 times

/** The page's video, once drawn. */
async function theVideo(): Promise<HTMLVideoElement> {
  await expect.poll(() => isDrawn("video")).toBe(true);
  const video = document.querySelector("video");
  if (video === null) {
    throw new Error("the player draws no video");
  }
  return video;
}

/**
 * The page's video, once its load has failed, as it does with no media served: the player then
 * says so under it and changes nothing more, so a walk from it meets the page as it stays. A walk
 * begun before, on a loaded machine, met a page the failure's words then moved (2026-10-25).
 */
async function theFailedVideo(walking: Walking): Promise<HTMLVideoElement> {
  const video = await theVideo();
  await expect.poll(() => walking.isVideoFailureHeard()).toBe(true);
  expect(video.error?.code).toBeDefined();
  return video;
}

/**
 * Expects the Play page's film to fill the window, its controls over the picture, the page under it
 * neither drawn nor scrolled (ui-audit-2026-11-04.md §3, the player: "Full window on every device,
 * controls over the picture").
 */
async function expectsTheWholeWindow(width: number, height: number): Promise<void> {
  const stage = document.querySelector(".film-player__stage");
  await expect.poll(() => stage?.classList.contains(fillsWindowClass)).toBe(true);
  expect([window.innerWidth, window.innerHeight]).toEqual([width, height]);
  const box = stage?.getBoundingClientRect();
  expect([box?.left, box?.top, box?.width, box?.height]).toEqual([0, 0, width, height]);
  const overlay = document.querySelector(".player-overlay");
  expect(overlay).not.toBeNull();
  expect(stage?.contains(overlay)).toBe(true);
  expect(document.querySelector(".page-controls")).toBeNull();
  expect(getComputedStyle(document.body).visibility).toBe("hidden");
  expect(getComputedStyle(document.documentElement).overflowY).toBe("hidden");
}

/**
 * Puts the Play page's film full screen, as ⤢ does, its overlay left as it is: refused, the stage
 * fills the window. Out of full screen the film lies in the page under its top bar (D555 §9).
 */
function putFullScreen(): void {
  toggleFullScreen(document.querySelector(".film-player__stage"), document);
}

/** The overlay's state, as it draws it. */
function shown(): string | null | undefined {
  return document.querySelector(".player-overlay")?.getAttribute("data-shown");
}

/** The screens the whole window is checked at beside the walks': a large television's, a phone's. */
const wholeWindowScreens = [
  { name: "a 1920 × 1080 screen", width: 1920, height: 1080 },
  { name: "a phone's screen", width: 390, height: 844 },
] as const;

describe.each(wholeWindowScreens)(
  "the player as the whole window, on $name",
  ({ width, height }) => {
    let walking: Walking | undefined;
    afterEach(() => {
      walking?.unmount();
      walking = undefined;
      vi.restoreAllMocks();
    });

    it("draws its controls over the film, which fills the window with no page to scroll", async () => {
      vi.spyOn(Element.prototype, "requestFullscreen").mockRejectedValue(new Error("refused"));
      await page.viewport(width, height);
      walking = await mountApp(walkServices(filmToPlay, "/play/1030"));
      await theFailedVideo(walking);
      putFullScreen();
      await expectsTheWholeWindow(width, height);
      expect(shown()).toBe("hidden");
    });

    // The first Back after pausing showed the page under the player (ui-audit-2026-11-04.md §3, plan
    // item 8): Back hides the controls where they show, else leaves, and has no third state.
    it("hides the paused film's controls by the first Back and leaves the film by the next", async () => {
      vi.spyOn(Element.prototype, "requestFullscreen").mockRejectedValue(new Error("refused"));
      await page.viewport(width, height);
      const services = walkServices(filmToPlay, "/play/1030");
      walking = await mountApp(services);
      const video = await theFailedVideo(walking);
      putFullScreen();
      Object.defineProperty(video, "paused", { configurable: true, get: () => false });
      const pause = vi
        .spyOn(HTMLMediaElement.prototype, "pause")
        .mockImplementation(() => undefined);
      video.focus();
      await press("{Enter}"); // all of it, focus on the scrub bar, nothing paused (D574)
      await expect.poll(shown).toBe("full");
      expect(pause).toHaveBeenCalledTimes(0);
      await press("{Enter}");
      expect(pause).toHaveBeenCalledTimes(1);
      expect(shown()).toBe("full"); // all of it stays as OK pauses (D655)
      await press("{Escape}");
      await expect.poll(shown).toBe("hidden");
      await expectsTheWholeWindow(width, height);
      expect(routeHref(services.navigation.route())).toBe("/play/1030");
      await press("{Escape}");
      await expect
        .poll(() => routeHref(services.navigation.route()))
        .toBe(routeHref({ screen: "title", itemId: 103 }));
    });
  },
);

describe.each(screens)("the player by a remote's keys, on $name", ({ width, height }) => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  // The controls are over the picture, hidden as the film opens (ui-audit-2026-11-04.md §3, the
  // player); Up shows them, focus on the scrub bar (D410), and the arrows reach every one of them.
  it("reaches every control over the film by arrows, once Up from the video shows them", async () => {
    await page.viewport(width, height);
    walking = await mountApp(walkServices(filmToPlay, "/play/1030"));
    const video = await theFailedVideo(walking);
    video.focus();
    expect(document.activeElement).toBe(video);
    await press("{ArrowUp}");
    const scrub = document.querySelector<HTMLElement>(".player-overlay .timeline__range");
    await expect.poll(() => document.activeElement).toBe(scrub);
    const reached = await reachedFrom(scrub ?? video, press);
    const overlay = document.querySelector(".player-overlay");
    const controls = focusTargetsIn(overlay ?? document.body);
    // This film's: ‹ Film 3, the scrub bar, ⏪ ▶ ⏩, the subtitle and audio menus, ⁝ and ⤢.
    expect(controls.map((control) => control.getAttribute("aria-label"))).toEqual(
      expect.arrayContaining(["Back 10 s", "Play", "Forward 10 s", "Full screen"]),
    );
    // The tracks' menu is a pop-up chooser (the toolkit batch's step 6, D538 §8), no longer selects:
    // an opener of its pop-up, named by what it holds, "Audio & subtitles" (R61), beside ⚙.
    expect(controls.some((control) => control.tagName === "SELECT")).toBe(false);
    const menus = controls.filter(
      (control) =>
        /^(?:Audio & subtitles|Settings)$/u.test(control.getAttribute("aria-label") ?? "") &&
        control.getAttribute("aria-haspopup") === "dialog",
    );
    expect(menus).toHaveLength(2);
    expect(video.closest(".film-player__stage")?.contains(overlay ?? null)).toBe(true);
    const unreached = controls.filter((control) => !reached.has(control));
    expect(unreached.map((control) => control.outerHTML.slice(0, 80))).toEqual([]);
  });

  it("seeks by Left and Right, and plays by the OK after the one that shows its controls (D652)", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    await page.viewport(width, height);
    walking = await mountApp(walkServices(filmToPlay, "/play/1030"));
    const video = await theFailedVideo(walking);
    video.focus();
    expect(document.activeElement).toBe(video);
    // The walk serves no media, so the browser's own position comes and goes as the load fails: the
    // video stands where the player last moved it, 30 s into a ten-minute film.
    let positionSeconds = 30;
    Object.defineProperty(video, "duration", { configurable: true, get: () => 600 });
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      get: () => positionSeconds,
      set: (toSeconds: number) => {
        positionSeconds = toSeconds;
      },
    });
    await press("{ArrowRight}"); // each seek is made once the presses rest (seek-ahead.ts)
    await expect.poll(() => video.currentTime).toBeCloseTo(30 + seekStepMs / 1000, 1);
    await press("{ArrowLeft}{ArrowLeft}");
    await expect.poll(() => video.currentTime).toBeCloseTo(30 - seekStepMs / 1000, 1);
    expect(document.activeElement).toBe(video);
    const playsBefore = play.mock.calls.length;
    await press("{Enter}"); // shows the controls, focus on the scrub bar, whose OK plays
    expect(play.mock.calls.length).toBe(playsBefore);
    await press("{Enter}");
    expect(play.mock.calls.length).toBe(playsBefore + 1);
  });

  // The player is the whole window in full screen, its controls over the picture
  // (ui-audit-2026-11-04.md §3, the player; D555 §9: only in full screen).
  it("draws its controls over the film, which fills the window with no page to scroll", async () => {
    vi.spyOn(Element.prototype, "requestFullscreen").mockRejectedValue(new Error("refused"));
    await page.viewport(width, height);
    walking = await mountApp(walkServices(filmToPlay, "/play/1030"));
    await theFailedVideo(walking);
    putFullScreen();
    await expectsTheWholeWindow(width, height);
  });

  it("goes back to the film's page by Back, to its Play", async () => {
    await page.viewport(width, height);
    walking = await mountApp(walkServices(filmToPlay, "/titles/103"));
    await expect.poll(() => isDrawn(".title__play-link")).toBe(true);
    document.querySelector<HTMLElement>(".title__play-link")?.focus();
    await press("{Enter}");
    await theVideo();
    await press("{Escape}");
    await expect.poll(() => document.activeElement?.matches(".title__play-link")).toBe(true);
  });
});

describe("a Play page opened with no page of this app behind it", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  // A Fire TV reloaded a playing film's page: no history behind it, no Back button on a television,
  // and its remote's Back went nowhere (the owner, 2026-10-27). Back goes up to the film's page, the
  // one it plays from ("Would it be better to go back to the non-fullscreen page?"), there as on a
  // computer.
  for (const [name, userAgent] of [
    [
      "a Fire TV's Silk",
      "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36",
    ],
    ["a computer's browser", navigator.userAgent],
  ] as const) {
    it(`goes up to the film's page by Back, on ${name}`, async () => {
      vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(userAgent);
      // Full screen refused, the player fills the window instead (film-fullscreen.ts): a browser in
      // full screen takes Escape for its own leaving, which Firefox's does before the page hears it.
      vi.spyOn(Element.prototype, "requestFullscreen").mockRejectedValue(new Error("refused"));
      await page.viewport(960, 480);
      const services = walkServices(filmToPlay, "/play/1030");
      walking = await mountApp(services);
      await theVideo();
      // The player opens hidden on every device, the film the whole window (ui-audit-2026-11-04.md
      // §3); Up shows its controls, which the first Back hides (D407 §5), and the next leaves.
      await expect.poll(shown).toBe("hidden");
      const overlay = document.querySelector(".player-overlay");
      expect(overlay).not.toBeNull();
      await press("{ArrowUp}");
      await expect.poll(shown).toBe("full");
      await expect.poll(() => overlay?.contains(document.activeElement)).toBe(true);
      await press("{Escape}");
      await expect.poll(shown).toBe("hidden");
      await press("{Escape}");
      await expect
        .poll(() => routeHref(services.navigation.route()))
        .toBe(routeHref({ screen: "title", itemId: 103 }));
    });
  }
});

describe("a television's player overlay, by a remote's keys, in a Fire TV's Silk", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  /**
   * The Play page as a Fire TV's Silk opens it, full screen refused, and its video; its overlay,
   * hidden as the film opens (ui-audit-2026-11-04.md §3), shown by Up where isShown.
   */
  async function onAFireTv(isShown = false): Promise<HTMLVideoElement> {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    vi.spyOn(Element.prototype, "requestFullscreen").mockRejectedValue(new Error("refused"));
    await page.viewport(960, 480);
    walking = await mountApp(walkServices(filmToPlay, "/play/1030"));
    const video = await theFailedVideo(walking);
    if (isShown) {
      await press("{ArrowUp}");
      await expect.poll(shown).toBe("full");
    }
    return video;
  }

  // Left and Right on the focused scrub bar did nothing on the owner's Fire TV (2026-10-27): the
  // range kept its arrows from the input layer, and its own keydown's preventDefault had the layer
  // leave them alone.
  it("seeks by Left and Right on the scrub bar, focus staying there", async () => {
    const video = await onAFireTv(true);
    const positionAt = standsAt(video, 30);
    const scrub = document.querySelector<HTMLInputElement>(".player-overlay .timeline__range");
    scrub?.focus();
    expect(document.activeElement).toBe(scrub);
    await press("{ArrowRight}");
    await expect.poll(positionAt).toBeCloseTo(30 + seekStepMs / 1000, 1);
    await press("{ArrowLeft}{ArrowLeft}");
    await expect.poll(positionAt).toBeCloseTo(30 - seekStepMs / 1000, 1);
    expect(document.activeElement).toBe(scrub);
  });

  // Each repeat of a held Right seeked the video, the marker moving only as each landed, so a
  // person guessed how long to hold (the owner, Fire TV, 2026-10-29).
  it("runs the scrub bar's time ahead while Right is held, and seeks once, there, after its release", async () => {
    const video = await onAFireTv(true);
    const seeks: number[] = [];
    Object.defineProperty(video, "duration", { configurable: true, get: () => 600 });
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      get: () => 30,
      set: (toSeconds: number) => {
        seeks.push(toSeconds);
      },
    });
    const scrub = document.querySelector<HTMLInputElement>(".player-overlay .timeline__range");
    scrub?.focus();
    vi.useFakeTimers({ toFake: ["performance"] }); // the hold takes no time: its press's 10 s (5.1)
    await press("{ArrowRight>4/}"); // held: three repeats, then released
    expect(scrub?.getAttribute("aria-valuetext")).toBe("0:40");
    expect(seeks).toEqual([]);
    await expect.poll(() => seeks).toEqual([40]);
    expect(scrub?.getAttribute("aria-valuetext")).toBe("0:40"); // until the seek lands
    expect(document.activeElement).toBe(scrub);
    vi.useRealTimers();
  });

  /** Shows the overlay by Up and hides it by Back (D407 §5), focus left on the video. */
  async function hideTheOverlay(video: HTMLVideoElement): Promise<void> {
    await expect.poll(shown).toBe("hidden");
    await press("{ArrowUp}");
    await expect.poll(() => document.activeElement?.closest(".player-overlay")).toBeTruthy();
    await press("{Escape}");
    await expect.poll(shown).toBe("hidden");
    expect(document.activeElement).toBe(video);
  }

  // D407 §3, D792: Up from the scrub bar to the way back over it, which goes up; focus starts on it (D410).
  it("walks its rows by Up and Down, from the buttons to the scrub bar and up to the film's page", async () => {
    await onAFireTv(true);
    const backTen = document.querySelector<HTMLElement>('.player-overlay [aria-label="Back 10 s"]');
    const scrub = document.querySelector<HTMLElement>(".player-overlay .timeline__range");
    const upLink = document.querySelector<HTMLElement>(".player-overlay .player-overlay__up");
    expect(document.querySelector(".player-overlay .back-button")).toBeNull();
    expect(upLink?.querySelector(".player-back__title")?.textContent).toBe("Film 3");
    const isOnTheWayBack = (): boolean => upLink?.contains(document.activeElement) === true;
    await expect.poll(() => document.activeElement).toBe(scrub);
    await press("{ArrowDown}");
    expect(document.activeElement).toBe(backTen);
    await press("{ArrowUp}");
    expect(document.activeElement).toBe(scrub);
    await press("{ArrowUp}");
    expect(isOnTheWayBack()).toBe(true);
    await press("{ArrowDown}{ArrowDown}");
    expect(document.activeElement).toBe(backTen);
    await press("{ArrowUp}{ArrowUp}{Enter}");
    await expect
      .poll(() => routeHref(walking?.services.navigation.route() ?? { screen: "home" }))
      .toBe(routeHref({ screen: "title", itemId: 103 }));
  });

  // Plan item 17 (2026-11-02): the buttons hid between presses, and Right meant for Full screen
  // sought the film instead. Their row now stays while focus walks it, and Right never seeks there.
  // The menus 🔊, 💬 and ⚙ stand between ⏩ and Full screen (D407 §1, §8; R61; D774 §12).
  it("walks its buttons by Right to Full screen, the film not seeking", async () => {
    const video = await onAFireTv(true);
    const positionAt = standsAt(video, 30);
    const fullScreen = document.querySelector<HTMLElement>(`.player-overlay ${FULL_SCREEN}`);
    await expect
      .poll(() => document.activeElement?.getAttribute("aria-label"))
      .toBe("Where the film stands");
    await press("{ArrowDown}");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Back 10 s");
    const walked: (string | null | undefined)[] = [];
    for (let step = 0; step < 7; step += 1) {
      await press("{ArrowRight}");
      walked.push(document.activeElement?.getAttribute("aria-label"));
    }
    // The menus end at the pill, then Full screen, which Right stays on (D792).
    expect(walked).toEqual([
      "Play",
      "Forward 10 s",
      "Sound",
      "Audio & subtitles",
      "Settings",
      "Playing and watching: On This device · Alone",
      "Full screen",
    ]);
    expect(document.activeElement).toBe(fullScreen);
    expect(shown()).toBe("full");
    expect(positionAt()).toBe(30);
  });

  // D538 §7 moved Watch Together and Cast to the buttons row's end, by Full screen, from the top
  // row: the remote's way up from there to the top row, and back down to where it left, is by the
  // arrows alone.
  it("walks up from the buttons row's end, Full screen, to the top row and back down to it, by the arrows alone", async () => {
    await onAFireTv(true);
    const named = (): string | null | undefined =>
      document.activeElement?.getAttribute("aria-label") ??
      document.activeElement?.querySelector(".player-back__title")?.textContent;
    await expect.poll(named).toBe("Where the film stands");
    await press("{ArrowDown}");
    for (let step = 0; step < 8; step += 1) {
      await press("{ArrowRight}");
    }
    expect(named()).toBe("Full screen");
    const walked: (string | null | undefined)[] = [];
    for (const key of ["{ArrowUp}", "{ArrowUp}", "{ArrowDown}", "{ArrowDown}"]) {
      await press(key);
      walked.push(named());
    }
    // Up keeps Full screen's place (D775 §2) to the scrub bar, then the way back over it (D792).
    expect(walked).toEqual([
      "Where the film stands",
      "Film 3",
      "Where the film stands",
      "Full screen",
    ]);
    expect(shown()).toBe("full");
  });

  it("seeks by Left and Right while hidden, the scrub bar alone showing", async () => {
    const video = await onAFireTv();
    const positionAt = standsAt(video, 30);
    await hideTheOverlay(video);
    await press("{ArrowRight}");
    await expect.poll(positionAt).toBeCloseTo(30 + seekStepMs / 1000, 1);
    expect(shown()).toBe("scrub");
    expect(document.activeElement).toBe(video);
  });

  it("opens all of it by OK while hidden, pausing nothing, and pauses by OK again, all of it staying with focus on the scrub bar (D574, D655)", async () => {
    const video = await onAFireTv();
    Object.defineProperty(video, "paused", { configurable: true, get: () => false });
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    await hideTheOverlay(video);
    await press("{Enter}");
    await expect.poll(shown).toBe("full");
    expect(pause).toHaveBeenCalledTimes(0);
    await expect
      .poll(() => document.activeElement)
      .toBe(document.querySelector(".player-overlay .timeline__range"));
    await press("{Enter}");
    expect(pause).toHaveBeenCalledTimes(1);
    expect(shown()).toBe("full");
    expect(document.activeElement).toBe(document.querySelector(".player-overlay .timeline__range"));
  });

  // Up opened the overlay on the Fire TV with nothing focused, so OK paused nothing and no arrow
  // reached its controls (2026-11-02): play was focused at the next frame, which the stick ran
  // before React had drawn the overlay, its play then without a box. The frame runs at once here.
  // Focus now goes to the scrub bar (D410).
  it("opens all of the hidden overlay by Up with focus on the scrub bar, however soon the next frame comes", async () => {
    const video = await onAFireTv();
    await hideTheOverlay(video);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      callback(performance.now());
      return 0;
    });
    await press("{ArrowUp}");
    const scrub = document.querySelector(".player-overlay .timeline__range");
    expect(scrub).not.toBeNull();
    await expect.poll(() => document.activeElement).toBe(scrub);
    expect(shown()).toBe("full");
  });

  // D418 §2: the overlay opens hidden (D418 §1), and the first press is D410's, not the audit's
  // "shows them with play/pause focused": Up focuses the scrub bar, OK there pauses and plays, the
  // play button's icon following (pausing leaves all of it shown, D655, amending D410 §2), and Left
  // and Right seek.
  it("takes the first press after the film opens as D410 has it: Up to the scrub bar, OK there pausing and playing, Right seeking", async () => {
    const video = await onAFireTv();
    let isPaused = false;
    Object.defineProperty(video, "paused", { configurable: true, get: () => isPaused });
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {
      isPaused = true;
      video.dispatchEvent(new Event("pause"));
    });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => {
      isPaused = false;
      video.dispatchEvent(new Event("play"));
      return Promise.resolve();
    });
    const positionAt = standsAt(video, 30);
    expect(shown()).toBe("hidden");
    expect(document.activeElement?.closest(".player-overlay")).toBeNull();
    await press("{ArrowUp}");
    const scrub = document.querySelector(".player-overlay .timeline__range");
    await expect.poll(() => document.activeElement).toBe(scrub);
    const playButton = (): Element | null =>
      document.querySelector(
        ".player-overlay__buttons [role=button]:is([aria-label='Play'], [aria-label='Pause'])",
      );
    await press("{Enter}");
    expect(isPaused).toBe(true);
    await expect.poll(() => playButton()?.getAttribute("aria-label")).toBe("Play");
    expect(shown()).toBe("full"); // all of it stays (D655)
    await press("{Enter}");
    expect(isPaused).toBe(false);
    await expect.poll(() => playButton()?.getAttribute("aria-label")).toBe("Pause");
    await press("{ArrowRight}");
    await expect.poll(positionAt).toBeCloseTo(30 + seekStepMs / 1000, 1);
  });

  it("seeks by Right as the first press after the film opens, the scrub bar alone showing (D418 §2)", async () => {
    const video = await onAFireTv();
    const positionAt = standsAt(video, 30);
    expect(shown()).toBe("hidden");
    await press("{ArrowRight}");
    await expect.poll(positionAt).toBeCloseTo(30 + seekStepMs / 1000, 1);
    expect(shown()).toBe("scrub");
  });

  // A cast's receiver, whose overlay this is, did nothing at Space (the owner, Chrome, 2026-10-27).
  // Space on a button presses it (D407 §5); on the scrub bar, which it cannot press, it plays.
  it("plays and pauses by Space on its scrub bar, which Space does not press", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    await onAFireTv(true);
    const scrub = document.querySelector<HTMLInputElement>(".player-overlay .timeline__range");
    scrub?.focus();
    const playsBefore = play.mock.calls.length;
    await press(" ");
    expect(play.mock.calls.length).toBe(playsBefore + 1);
    expect(document.activeElement).toBe(scrub);
  });

  // D407 §7: a Fire TV's Back leaves the browser's full screen itself, the page never hearing it,
  // and the first Back after pausing showed the page under the player (ui-audit-2026-11-04.md §3,
  // plan item 8). The film fills the window still, and that Back does what the page's does: it
  // hides the controls shown, and the next Back goes to the film's page.
  it("hides the controls as a Fire TV's Back leaves full screen, the film filling the window, and goes to the film's page by the next Back", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    let fullScreen: Element | null = null;
    vi.spyOn(Document.prototype, "fullscreenElement", "get").mockImplementation(() => fullScreen);
    vi.spyOn(Element.prototype, "requestFullscreen").mockImplementation(() => {
      fullScreen = document.querySelector(".film-player__stage");
      document.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    });
    await page.viewport(960, 480);
    const services = walkServices(filmToPlay, "/play/1030");
    walking = await mountApp(services);
    await theFailedVideo(walking);
    await expect.poll(() => fullScreen).not.toBeNull();
    await press("{ArrowUp}");
    await expect.poll(shown).toBe("full");
    fullScreen = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    await expect.poll(shown).toBe("hidden");
    await expectsTheWholeWindow(960, 480);
    expect(routeHref(services.navigation.route())).toBe("/play/1030");
    await press("{Escape}");
    await expect
      .poll(() => routeHref(services.navigation.route()))
      .toBe(routeHref({ screen: "title", itemId: 103 }));
  });
});

describe("the Play page's trail, in a computer's browser (D367 §6–§8)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  it("keeps where the film is under it, with no Back of its own, and the overlay's Up goes back to the film's page, adding nothing", async () => {
    vi.spyOn(Element.prototype, "requestFullscreen").mockRejectedValue(new Error("refused"));
    await page.viewport(1280, 800);
    walking = await mountApp(walkServices(filmToPlay, "/titles/103"));
    const { navigation } = walking.services;
    await expect.poll(() => isDrawn(".title__play-link")).toBe(true);
    document.querySelector<HTMLElement>(".title__play-link")?.click();
    await theVideo();
    putFullScreen(); // The page stays under, hidden (D637); one ← up, the row's first (P6, R41).
    expect(drawnAll(".up-trail li")).toEqual([]);
    expect(drawnAll(".back-button")).toEqual([]);
    await press("{ArrowUp}");
    await expect.poll(() => isDrawn(".player-overlay .player-overlay__up")).toBe(true);
    const upLink = document.querySelector<HTMLElement>(".player-overlay .player-overlay__up");
    // The bar's way back stays on the page under the stage (D637, D789); its ‹ goes back (D793).
    expect(drawnAll(".film-player__stage .player-back")).toEqual([upLink]);
    const back = upLink?.querySelector<HTMLAnchorElement>(".player-back__back");
    expect(back?.getAttribute("aria-label")).toBe("Back to Film 3");
    expect(back?.getAttribute("href")).toBe("/titles/103");
    await press("{ArrowDown}"); // By presses: script focus restarts no hide timer (D407 §6).
    expect(await pressUntil("{ArrowLeft}", () => document.activeElement === back, 8)).toBe(true);
    await press("{Enter}");
    await expect
      .poll(() => routeHref(navigation.route()))
      .toBe(routeHref({ screen: "title", itemId: 103 }));
    // Back to the film's page, not a new one over the player: Back from here leaves the app.
    expect(navigation.behind()).toEqual([]);
  });
});

describe("Space on an ordinary Play page, in a computer's browser", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  // After a click on the browser's own full-screen button, focus on it, Space pressed it again
  // (the owner, Chrome, 2026-10-27): focus on the browser's controls is focus on their video, where
  // Space plays and pauses. D407 §5: Space presses the player's own focused button, as OK does, so
  // on full screen it goes (really, as it was pressed) full screen, its controls the overlay.
  it("plays and pauses by Space with focus on the video, and presses the player's button focused", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    // Refused, so the stage fills the window: a really full-screen window outlasts this file and
    // cannot be sized by the next.
    vi.spyOn(Element.prototype, "requestFullscreen").mockRejectedValue(new TypeError("refused"));
    await page.viewport(1280, 800);
    walking = await mountApp(walkServices(filmToPlay, "/play/1030"));
    const video = await theFailedVideo(walking);
    expect(video.controls).toBe(false);
    video.focus();
    const playsBefore = play.mock.calls.length;
    await press(" ");
    expect(play.mock.calls.length).toBe(playsBefore + 1);
    expect(document.activeElement).toBe(video);
    await press("{ArrowUp}");
    await expect.poll(shown).toBe("full");
    const fullScreen = document.querySelector<HTMLElement>(`.player-overlay ${FULL_SCREEN}`);
    expect(fullScreen).not.toBeNull();
    await press("{ArrowDown}"); // to the buttons by presses, as the Up walk does
    const isOnIt = (): boolean => document.activeElement === fullScreen;
    expect(await pressUntil("{ArrowRight}", isOnIt)).toBe(true);
    await press(" ");
    await expect.poll(() => isDrawn(".player-overlay")).toBe(true);
    const stage = document.querySelector(".film-player__stage");
    expect(
      document.fullscreenElement === stage || stage?.classList.contains(fillsWindowClass),
    ).toBe(true);
    expect(document.querySelector(".page-controls")).toBeNull();
    expect(play.mock.calls.length).toBe(playsBefore + 1);
  });
});

describe("the media keys' next and previous on a Play page, in a computer's browser (D407 §10)", () => {
  let walking: Walking | undefined;
  afterEach(() => {
    walking?.unmount();
    walking = undefined;
    vi.restoreAllMocks();
  });

  // A keyboard's ⏭ plays the next episode, as Up next does, and the browser's media controls are
  // given next track only once there is a next, previous track not at all where there is no previous:
  // Chrome shows a button for each action registered. Their next track's press is the same command
  // (input-commands.test.tsx).
  it("plays the next episode by MediaTrackNext, the browser's media controls given next alone", async () => {
    const registered = new Set<MediaSessionAction>();
    const setActionHandler = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
    vi.spyOn(navigator.mediaSession, "setActionHandler").mockImplementation((action, handler) => {
      if (handler === null) {
        registered.delete(action);
      } else {
        registered.add(action);
      }
      setActionHandler(action, handler);
    });
    await page.viewport(1280, 800);
    const heard: string[] = [];
    const services = walkServices(
      {
        ...filmToPlay,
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
      },
      "/play/1030",
      heard,
    );
    walking = await mountApp(services);
    const video = await theFailedVideo(walking);
    expect(registered.has("nexttrack")).toBe(false);
    // What plays next is asked for once the film has played (up-next.tsx). Its listener comes in an
    // effect after the video is drawn, which a loaded machine can put after a single "playing" (make
    // check, 2026-11-07), so the film says it plays until Up next asks.
    Object.defineProperty(video, "paused", { configurable: true, get: () => false });
    await expect
      .poll(() => {
        video.dispatchEvent(new Event("playing"));
        return heard.includes("GET /files/1030/up-next");
      })
      .toBe(true);
    await expect.poll(() => registered.has("nexttrack")).toBe(true);
    expect(registered.has("previoustrack")).toBe(false);
    // The browser keeps a media key the test's driver presses from the page (no keydown reaches it,
    // in Chromium nor Firefox), so the key comes as the page hears it from a keyboard that sends one.
    video.dispatchEvent(
      new KeyboardEvent("keydown", { key: "MediaTrackNext", bubbles: true, cancelable: true }),
    );
    await expect
      .poll(() => routeHref(services.navigation.route()))
      .toBe(routeHref({ screen: "play", fileId: 1040, itemId: 104, start: fromTheStart }));
  });
});

/** A Fire TV Stick's Silk, as the owner's says itself. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

/**
 * Has video stand startPositionSeconds seconds into a ten-minute film, moved only by the player's seeks, as the walk
 * serves no media; returns where it stands, in seconds.
 */
function standsAt(video: HTMLVideoElement, startPositionSeconds: number): () => number {
  let positionSeconds = startPositionSeconds;
  Object.defineProperty(video, "duration", { configurable: true, get: () => 600 });
  Object.defineProperty(video, "currentTime", {
    configurable: true,
    get: () => positionSeconds,
    set: (toSeconds: number) => {
      positionSeconds = toSeconds;
    },
  });
  return () => positionSeconds;
}
