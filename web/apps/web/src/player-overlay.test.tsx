// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { PlayUpwardContext } from "./play-upward.ts";
import type { SequenceMoves } from "./player-control.ts";
import "./i18n.ts";

import { act, createRef, useEffect, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { clockText } from "./date-time-text.ts";
import { fillsWindowClass } from "./film-fullscreen.ts";
import type { OfferPiece } from "./convenience-area.tsx";
import type { CommandRights } from "./player-commands.ts";
import { CommandRightsContext } from "./video-target.ts";
import { PlayerOverlay } from "./player-overlay.tsx";
import { ScrubPicturesContext } from "./scrub-pictures.tsx";
import { seekAskedEvent, seekRestMs, soughtByOf } from "./seek-ahead.ts";
import { stopSeekAheadOf } from "./seek-ahead-video.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { playingVideo, press } from "./test-overlay.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import type { OfferPlace } from "./offer-place.ts";
import type { ScrubPictures } from "@orpheum/sdk/trickplay";
import { ForTestersContext } from "./for-testers.tsx";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";

/** The full-screen button, found by its name as a viewer finds it (it takes no class of its own). */
const FULL_SCREEN =
  '[role=button]:is([aria-label="Full screen"], [aria-label="Leave full screen"])';

/** The rights every page's controls have but a Watch Together guest's (CommandRights). */
const everyRight: CommandRights = { canPlayPause: true, canSeek: true, canNext: true };

/** A Fire TV's Silk, which the overlay takes for a television's remote. */
const silk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

/** A 10-minute film's scrub-bar pictures, one every 10 s, all on its first three sheets. */
const tenMinutesOfPictures: ScrubPictures = {
  intervalMs: 10_000,
  pictureCount: 60,
  columns: 4,
  rows: 5,
  pictureWidth: 160,
  pictureHeight: 90,
  sheets: [0, 1, 2].map((index) => ({ index, url: `/sheets/${String(index)}` })),
};

/** An offer that shows at once, telling the overlay so, and notes each press of it in presses. */
function offerPiece(presses: string[]): OfferPiece {
  return function Offer(props: OfferPlace): JSX.Element {
    const { onOffered } = props;
    useEffect(() => {
      onOffered?.(true);
      return () => {
        onOffered?.(false);
      };
    }, [onOffered]);
    return (
      <button
        type="button"
        className="offer"
        onClick={() => {
          presses.push("pressed");
        }}
      >
        Up next
      </button>
    );
  };
}

/** The overlay's buttons, `<button>`s and buttons by role (button-by-role.tsx). */
/** The pill's name for a film played here, watched alone. */
const pillAlone = "Playing and watching: On This device · Alone";

const overlayButtons = '.player-overlay__buttons :is(button, [role="button"])';

describe("the film's times", () => {
  it("are said as a player says them", () => {
    expect(clockText(0, "en")).toBe("0:00");
    expect(clockText(1_466_000, "en")).toBe("24:26");
    expect(clockText(3_725_000, "en")).toBe("1:02:05");
  });
});

describe("the player's full-screen overlay on a television (D407)", () => {
  let mounted: Mounted | undefined;
  /** The rights the overlay's controls are drawn with (CommandRightsContext). */
  let shownRights: CommandRights = everyRight;
  beforeEach(() => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(silk);
  });
  afterEach(() => {
    shownRights = everyRight;
    mounted?.unmount();
    mounted = undefined;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /**
   * Draws the overlay over video in a stage, with offer in its convenience area where given, its
   * controls' rights shownRights (every one but in a Watch Together guest's test: their link's).
   */
  async function drawn(
    video: HTMLVideoElement,
    offer?: OfferPiece,
    moves?: SequenceMoves,
  ): Promise<Mounted> {
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    onTestFinished(stopSeekAheadOf.bind(undefined, video)); // let go as the player does (Stage)
    mounted = await mount(
      withInputLayer(
        <CommandRightsContext value={shownRights}>
          <div className="film-player__stage">
            <PlayerOverlay
              videoRef={videoRef}
              readLinkKbps={() => undefined}
              failure={undefined}
              offer={offer}
              moves={moves}
            />
          </div>
        </CommandRightsContext>,
      ),
    );
    mounted.container.querySelector(".film-player__stage")?.prepend(video); // where the player draws it
    return mounted;
  }

  /** The offer drawn, its button. */
  function offered(): HTMLButtonElement | null | undefined {
    return mounted?.container.querySelector<HTMLButtonElement>(".offer");
  }

  /** Lets the overlay's time pass while the film plays, which hides it. */
  function hiddenByTime(video: HTMLVideoElement): void {
    act(() => {
      video.dispatchEvent(new Event("play"));
    });
    vi.spyOn(performance, "now").mockReturnValue(1_000_000); // long after the last press
    act(() => {
      vi.advanceTimersByTime(10_000); // well past its time, which hides it
    });
  }

  /** What the overlay shows. */
  function shown(): string | null | undefined {
    return mounted?.container.querySelector(".player-overlay")?.getAttribute("data-shown");
  }

  // D407 §1 reverses the bar that had no rewind or fast-forward (the owner, 2026-10-25), and the
  // on-screen Back goes (Q5); a television's player is drawn as full screen is, the pill in the row
  // (D792), its way back at the bottom (player-overlay-back.test.tsx).
  it("draws the scrub bar, then ⏪ ▶ ⏩, the pill and full screen (D792)", async () => {
    await drawn(document.createElement("video"));
    const container = mounted?.container;
    expect(container?.querySelector(".player-overlay__scrub input[type='range']")).not.toBeNull();
    const buttons = [...(container?.querySelectorAll(overlayButtons) ?? [])];
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Back 10 s",
      "Play",
      "Forward 10 s",
      pillAlone,
      "Full screen",
    ]);
    expect(container?.querySelector(".back-button")).toBeNull();
    for (const row of container?.querySelectorAll(".player-overlay__row") ?? []) {
      expect(row.hasAttribute("data-focus-container")).toBe(true);
    }
  });

  /** The labels of the overlay's buttons' row, in order. */
  function buttonLabels(): (string | null)[] {
    const buttons = mounted?.container.querySelectorAll(overlayButtons) ?? [];
    return [...buttons].map((button) => button.getAttribute("aria-label"));
  }

  // D407 §2: ⏮ and ⏭ only within a sequence, each only where there is one to go to.
  it("draws ⏮ and ⏭ around the steps only where the sequence has them, and plays them pressed", async () => {
    const moved: string[] = [];
    await drawn(document.createElement("video"), undefined, {
      previous: () => moved.push("previous"),
      next: () => moved.push("next"),
    });
    expect(buttonLabels()).toEqual([
      "Previous episode",
      "Back 10 s",
      "Play",
      "Forward 10 s",
      "Next episode",
      pillAlone,
      "Full screen",
    ]);
    const buttonOf = (label: string): HTMLButtonElement | null | undefined =>
      mounted?.container.querySelector<HTMLButtonElement>(
        `:is(button, [role=button])[aria-label="${label}"]`,
      );
    act(() => {
      buttonOf("Next episode")?.click();
      buttonOf("Previous episode")?.click();
    });
    expect(moved).toEqual(["next", "previous"]);
    mounted?.unmount();
    await drawn(document.createElement("video"), undefined, { next: () => moved.push("next") });
    expect(buttonLabels()).toEqual([
      "Back 10 s",
      "Play",
      "Forward 10 s",
      "Next episode",
      pillAlone,
      "Full screen",
    ]);
    mounted?.unmount();
    await drawn(document.createElement("video"), undefined, {});
    expect(buttonLabels()).toEqual(["Back 10 s", "Play", "Forward 10 s", pillAlone, "Full screen"]);
  });

  it("says a seek it makes for Left or Right was asked by that key, not by the seeking command it answers with", async () => {
    // A Fire TV's receiver stepped back 10 s no one meant, and the log could not say what asked it
    // (staging, 2026-10-29, file 5680): Right and the remote's fast-forward must read apart.
    const video = document.createElement("video");
    Object.defineProperty(video, "duration", { value: 600 });
    video.currentTime = 100;
    const asked: (string | undefined)[] = [];
    video.addEventListener(seekAskedEvent, (event) => {
      asked.push(soughtByOf(event));
    });
    await drawn(video);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    press("back"); // hidden, where Left seeks
    expect(press("left")).toBe(true);
    expect(shown()).toBe("scrub");
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft" }));
      vi.advanceTimersByTime(seekRestMs);
    });
    expect(asked).toEqual(["left-key"]);
    expect(video.currentTime).toBe(90);
  });

  // On a Fire TV Left and Right while the film alone showed sought and showed the scrub bar with no
  // picture above it: only an arrow on the slider itself showed one (production, 2026-11-28).
  it("shows the picture of the place an arrow seeks to while the film alone shows, focus not on the scrub bar", async () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "duration", { value: 600 });
    video.currentTime = 100;
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    onTestFinished(stopSeekAheadOf.bind(undefined, video));
    mounted = await mount(
      withInputLayer(
        <ScrubPicturesContext value={tenMinutesOfPictures}>
          <div className="film-player__stage">
            <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
          </div>
        </ScrubPicturesContext>,
      ),
    );
    mounted.container.querySelector(".film-player__stage")?.prepend(video);
    const picture = (): Element | null =>
      mounted?.container.querySelector(".timeline__picture") ?? null;
    press("back"); // hidden, where Right seeks
    expect(picture()).toBeNull();
    expect(press("right")).toBe(true);
    await act(async () => {
      await Promise.resolve(); // the effect that tells the timeline, after the bar is drawn
    });
    expect(shown()).toBe("scrub");
    expect(document.activeElement?.matches(".timeline__range")).toBe(false);
    expect(picture()).not.toBeNull();
  });

  // A Fire TV remote's rewind and fast forward, which Silk gives as Media Session seeks, showed the
  // scrub bar with no picture: only an arrow's seek was told to it (the owner, 2026-12-10).
  it.each(["seekForward", "seekBack"] as const)(
    "shows the picture of the place a remote's seeking key seeks to (%s), the film alone showing",
    async (key) => {
      const video = document.createElement("video");
      Object.defineProperty(video, "duration", { value: 600 });
      video.currentTime = 100;
      const videoRef = createRef<HTMLVideoElement>();
      Reflect.set(videoRef, "current", video);
      onTestFinished(stopSeekAheadOf.bind(undefined, video));
      mounted = await mount(
        withInputLayer(
          <ScrubPicturesContext value={tenMinutesOfPictures}>
            <div className="film-player__stage">
              <PlayerOverlay
                videoRef={videoRef}
                readLinkKbps={() => undefined}
                failure={undefined}
              />
            </div>
          </ScrubPicturesContext>,
        ),
      );
      mounted.container.querySelector(".film-player__stage")?.prepend(video);
      const picture = (): Element | null =>
        mounted?.container.querySelector(".timeline__picture") ?? null;
      act(() => {
        video.dispatchEvent(new Event("durationchange")); // a playing film has told its length
      });
      press("back"); // hidden
      expect(picture()).toBeNull();
      press(key);
      await act(async () => {
        await Promise.resolve(); // the effect that tells the timeline, after the bar is drawn
      });
      expect(shown()).toBe("scrub");
      expect(picture()).not.toBeNull();
    },
  );

  it("puts the stage full screen from its full-screen button's press, and leaves from it in full screen", async () => {
    // A Fire TV whose player opened out of full screen offered no way into it (the owner, 2026-10-27).
    let fullscreenElement: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreenElement,
    });
    const left = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: left });
    await drawn(document.createElement("video"));
    const stage = mounted?.container.querySelector<HTMLElement>(".film-player__stage");
    const asked = vi.fn(() => {
      fullscreenElement = stage ?? null;
      document.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    });
    if (stage !== null && stage !== undefined) {
      stage.requestFullscreen = asked;
    }
    const button = mounted?.container.querySelector<HTMLButtonElement>(FULL_SCREEN);
    act(() => {
      button?.click();
    });
    expect(asked).toHaveBeenCalledOnce();
    expect(button?.getAttribute("aria-label")).toBe("Leave full screen");
    act(() => {
      button?.click();
    });
    expect(left).toHaveBeenCalledOnce();
    Reflect.deleteProperty(document, "fullscreenElement");
    Reflect.deleteProperty(document, "exitFullscreen");
  });

  it("shows all of it by OK while hidden, the film playing on, and pauses by OK again on the scrub bar (D574)", async () => {
    const video = playingVideo();
    await drawn(video);
    press("back");
    expect(shown()).toBe("hidden");
    expect(press("select")).toBe(true);
    expect(video.paused).toBe(false);
    expect(shown()).toBe("full");
    expect(document.activeElement?.matches(".timeline__range")).toBe(true);
    expect(press("select")).toBe(true);
    expect(video.paused).toBe(true);
    expect(shown()).toBe("full"); // all of it stays, not a pause sign alone (D655)
  });

  it("shows all of it by OK on a paused film while nothing shows, playing nothing (D652)", async () => {
    const video = playingVideo();
    await drawn(video);
    press("back");
    act(() => {
      video.pause();
    });
    press("back");
    expect(shown()).toBe("hidden");
    expect(press("select")).toBe(true);
    expect(video.paused).toBe(true);
    expect(shown()).toBe("full");
  });

  it("neither pauses at OK nor seeks at Left for a Watch Together guest whose link gives neither, as neither button takes a press (D557 §6)", async () => {
    const video = playingVideo();
    Object.defineProperty(video, "duration", { value: 600 });
    video.currentTime = 100;
    shownRights = { canPlayPause: false, canSeek: false, canNext: false };
    await drawn(video);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    press("back"); // hidden, where Left seeks, and OK on the scrub bar it opens pauses
    press("select");
    press("select");
    press("left");
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft" }));
      vi.advanceTimersByTime(seekRestMs);
    });
    expect(video.paused).toBe(false);
    expect(video.currentTime).toBe(100);
  });

  // D701 §1–§2 (the owner, 2026-12-13): a pause shows no overlay, a brief mark instead. The remote's
  // play/pause had opened all of it and held it while paused (D655).
  it("shows nothing of it as the remote's play/pause pauses, the picture marking the pause a moment, gone at once as it plays (D701 §1, §2)", async () => {
    const video = playingVideo();
    await drawn(video);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    press("back");
    const mark = (): Element | null | undefined => mounted?.container.querySelector(".pause-mark");
    press("playPause"); // the remote's own button, the player's
    act(() => {
      video.pause();
    });
    expect(shown()).toBe("hidden");
    expect(video.paused).toBe(true);
    // No word shows: "Paused" is the said words alone, the icon all there is to see.
    expect(mark()?.querySelector("output > .pause-mark__said")?.textContent).toBe("Paused");
    expect(mark()?.querySelector("output > svg")).not.toBeNull();
    expect(mark()?.querySelector(".pill__words")).toBeNull();
    act(() => {
      void video.play();
    });
    expect(mark()).toBeNull();
  });

  it("hides by the first Back while it all shows, focus leaving it for the video, and leaves the next Back to the page", async () => {
    const video = document.createElement("video");
    await drawn(video);
    press("up"); // the remote shows it, hidden as the player opens (D418 §1)
    act(() => {
      mounted?.container.querySelector<HTMLButtonElement>(FULL_SCREEN)?.focus();
    });
    expect(press("back")).toBe(true);
    expect(shown()).toBe("hidden");
    expect(document.activeElement).toBe(video);
    expect(press("back")).toBe(false);
  });

  it("shows all of it by Up while hidden, focus on the scrub bar (D410)", async () => {
    await drawn(document.createElement("video"));
    press("back");
    expect(press("up")).toBe(true);
    expect(shown()).toBe("full");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Where the film stands");
  });

  // D407 §3 reverses the offer drawn beside the overlay, whose OK the overlay left alone: the offer
  // is the convenience area's, shown alone while the rest is hidden, and OK presses it from anywhere.
  it("shows an offer alone while hidden, its hiding leaving focus on it, and OK presses it with no guard (D407 §3)", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const video = playingVideo();
    const presses: string[] = [];
    await drawn(video, offerPiece(presses));
    hiddenByTime(video);
    expect(shown()).toBe("convenience");
    expect(document.activeElement).toBe(offered());
    expect(press("select", offered() ?? undefined)).toBe(false); // the offer's own button takes it
    act(() => {
      video.focus();
    });
    expect(press("select", video)).toBe(true);
    expect(presses).toEqual(["pressed"]);
    expect(shown()).toBe("convenience");
  });

  // D407 §4 and Q3 reverse VQ69's answer (Still watching's Continue kept Right): with an offer
  // alone, Left and Right seek and show the scrub bar, the offer keeping focus; OK is the offer's.
  it("seeks by Left and Right with an offer alone, the offer staying and keeping focus, and Up opens it all (Q3)", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const video = playingVideo();
    await drawn(video, offerPiece([]));
    hiddenByTime(video);
    expect(press("right", offered() ?? undefined)).toBe(true);
    expect(shown()).toBe("scrub");
    expect(document.activeElement).toBe(offered());
    expect(mounted?.container.querySelector(".player-overlay")?.hasAttribute("data-offer")).toBe(
      true,
    );
    expect(press("up", offered() ?? undefined)).toBe(true);
    expect(shown()).toBe("full");
  });

  // P10: no line under the way up says when the film ends; in full screen its times say it.
  it("says when the film ends by its times in full screen, and in no line of its own, whatever is on offer (P10)", async () => {
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => document.body,
    });
    const video = document.createElement("video");
    Object.defineProperty(video, "currentTime", { get: () => 10 });
    Object.defineProperty(video, "duration", { get: () => 3600 });
    await drawn(video, offerPiece([]));
    press("up"); // the remote shows all of it (D418 §1)
    act(() => {
      video.dispatchEvent(new Event("timeupdate"));
    });
    expect(shown()).toBe("full");
    expect(mounted?.container.querySelector(".offer")).not.toBeNull();
    expect(mounted?.container.querySelector(".convenience-area__ends")).toBeNull();
    expect(mounted?.container.querySelector(".player-overlay__top")?.textContent).not.toMatch(
      /Ends /u,
    );
    const ends = mounted?.container.querySelector(".player-overlay .timeline__ends");
    expect(ends?.textContent).toMatch(/^ · Ends /u);
    Reflect.deleteProperty(document, "fullscreenElement");
  });

  it("reads where the film stands at each timeupdate only while it shows, at once as it opens, with one clock formatter (the efficiency audit, finding 7)", async () => {
    const formatted = vi.spyOn(Date.prototype, "toLocaleTimeString");
    const video = document.createElement("video");
    let positionSeconds = 10;
    Object.defineProperty(video, "currentTime", { get: () => positionSeconds });
    Object.defineProperty(video, "duration", { get: () => 3600 });
    await drawn(video);
    press("up"); // the remote shows it, hidden as the player opens (D418 §1)
    const scrub = (): string | null | undefined =>
      mounted?.container.querySelector('input[type="range"]')?.getAttribute("aria-valuetext");
    const timeUpdate = (toSeconds: number): void => {
      positionSeconds = toSeconds;
      act(() => {
        video.dispatchEvent(new Event("timeupdate"));
      });
    };
    timeUpdate(20);
    expect(scrub()).toBe("0:20");
    press("back"); // hides it
    expect(shown()).toBe("hidden");
    timeUpdate(50);
    expect(scrub()).toBe("0:20");
    positionSeconds = 70;
    press("up"); // opens it, where the film stands now
    expect(scrub()).toBe("1:10");
    expect(formatted).not.toHaveBeenCalled();
  });

  it("opens at a mouse's move, a click or a tap, as a desktop player does, and hides after its time", async () => {
    // A cast's receiver on a computer opened no controls to its mouse (the owner, 2026-10-27).
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const video = playingVideo();
    await drawn(video);
    let pageNowMs = 0;
    vi.spyOn(performance, "now").mockImplementation(() => pageNowMs);
    const hideByTime = (): void => {
      pageNowMs += 1_000_000;
      act(() => {
        video.dispatchEvent(new Event("play"));
      });
      act(() => {
        vi.advanceTimersByTime(10_000); // well past its time, which hides it
      });
    };
    const moveTo = (screenX: number, pointerType = "mouse"): void => {
      act(() => {
        (document.querySelector(".player-overlay") ?? document.body).dispatchEvent(
          new PointerEvent("pointermove", { bubbles: true, pointerType, screenX, screenY: 5 }),
        );
      });
    };
    const clickWith = (detail: number): void => {
      act(() => {
        (document.querySelector(".player-overlay") ?? document.body).dispatchEvent(
          new MouseEvent("click", { bubbles: true, detail }),
        );
      });
    };
    hideByTime();
    expect(shown()).toBe("hidden");
    moveTo(10);
    moveTo(10); // the browser's own move, the pointer where it was
    moveTo(30, "touch");
    clickWith(0); // a key's click, which the overlay hears as the key
    expect(shown()).toBe("hidden");
    moveTo(11);
    expect(shown()).toBe("full");
    expect(document.activeElement).not.toBe(
      mounted?.container.querySelector(":is(button, [role=button])"),
    );
    hideByTime();
    expect(shown()).toBe("hidden");
    clickWith(1);
    expect(shown()).toBe("full");
  });
});

describe("the player's full-screen overlay on a computer (D407 §6)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** Draws the overlay over video in a stage, as the player does; filling the window, as full screen. */
  async function drawnOver(video: HTMLVideoElement, isFullScreen = false): Promise<Mounted> {
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withInputLayer(
        <div
          className={isFullScreen ? `film-player__stage ${fillsWindowClass}` : "film-player__stage"}
        >
          <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
        </div>,
      ),
    );
    mounted.container.querySelector(".film-player__stage")?.prepend(video);
    return mounted;
  }

  // D407 §10, Q11: the sound is 🔊, the film's group's last, no mute and slider in the row; after it
  // only the pill (D753, D772 §4), which it draws in full screen alone, and full screen.
  it("draws 🔊 before the pill and full screen, and no mute or slider of the bar's", async () => {
    const on = await drawnOver(playingVideo(), true);
    const buttons = on.container.querySelectorAll(overlayButtons);
    const labels = [...buttons].map((button) => button.getAttribute("aria-label"));
    const after = labels.slice(labels.indexOf("Sound"));
    expect(after.map((label) => label?.split(": ")[0])).toEqual([
      "Sound",
      "Playing and watching",
      "Full screen",
    ]);
    expect(labels).not.toContain("Mute");
    expect(on.container.querySelector(".player-overlay__buttons input[type=range]")).toBeNull();
  });

  it("shows the volume + or − leaves for 1.5 s after the last, leaving the press to the player", async () => {
    const video = playingVideo();
    const on = await drawnOver(video);
    act(() => {
      video.volume = 0.45; // as the player's answer to the press leaves it (player-commands.ts)
      video.dispatchEvent(new Event("volumechange"));
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const readout = (): HTMLOutputElement | null =>
      on.container.querySelector<HTMLOutputElement>(".player-overlay-volume");
    expect(readout()?.hidden).toBe(true);
    expect(press("volumeUp")).toBe(false);
    expect(readout()?.hidden).toBe(false);
    expect(readout()?.textContent).toBe("Volume 45 %");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    press("volumeDown");
    act(() => {
      vi.advanceTimersByTime(1499);
    });
    expect(readout()?.hidden).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(readout()?.hidden).toBe(true);
  });

  // Q14: focus left on play held a pointer-shown overlay up for good while the film played. The
  // press is play's click whatever made it: OK's, Space's (which a button keeps, player-commands.ts)
  // or a mouse's.
  it("moves focus to the video at a press of play that plays the film, and leaves it on pause's", async () => {
    const video = playingVideo();
    video.pause();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withInputLayer(
        <div className="film-player__stage">
          <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
        </div>,
      ),
    );
    mounted.container.querySelector(".film-player__stage")?.prepend(video);
    const play = mounted.container.querySelector<HTMLButtonElement>(
      '.player-overlay__buttons [aria-label="Play"]',
    );
    expect(play).not.toBeNull();
    await act(async () => {
      play?.focus();
      play?.click();
      await Promise.resolve();
    });
    expect(video.paused).toBe(false);
    expect(document.activeElement).toBe(video);
    const pause = mounted.container.querySelector<HTMLButtonElement>(
      '.player-overlay__buttons [aria-label="Pause"]',
    );
    await act(async () => {
      pause?.focus();
      pause?.click();
      await Promise.resolve();
    });
    expect(video.paused).toBe(true);
    expect(document.activeElement).toBe(pause);
  });
});

describe("the overlay's menus on a television (D407 §6, §8)", () => {
  let mounted: Mounted | undefined;
  beforeEach(() => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(silk);
  });
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.restoreAllMocks();
  });

  /**
   * A film with one subtitle track, none chosen, and one audio track, its switches off: with no
   * subtitle track and no Find, Subtitles is not drawn (the owner, 2026-11-23).
   */
  const tracks: PlayerTracks = {
    subtitles: {
      tracks: [
        {
          streamId: 5,
          language: "en",
          isDefault: false,
          isForced: false,
          isHearingImpaired: false,
          assUrl: "/api/v1/bytes/media/sub/t/5.ass",
          vttUrl: "/api/v1/bytes/media/sub/t/5.vtt",
        },
      ],
      chosenTrackKey: undefined,
      choose: () => undefined,
      offsetMs: 0,
      shiftOffset: () => undefined,
      style: "automatic",
      chooseStyle: () => undefined,
      failure: undefined,
    },
    audio: { tracks: [], chosenStreamId: undefined, choose: () => undefined, problem: undefined },
    level: { levelling: { isMeasured: true, gainDb: 0 }, carriedGainDb: 0 },
    boost: undefined,
  };

  /** Draws the overlay over a playing video on a Play page of one's own film, with ⚙ open. */
  async function drawnWithMoreOpen(): Promise<Mounted> {
    const video = playingVideo();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withInputLayer(
        <PlayUpwardContext value={{ crumbs: [], here: "Film" }}>
          <ForTestersContext value={document.createElement("div")}>
            <PlayerTracksContext value={tracks}>
              <div className="film-player__stage">
                <PlayerOverlay
                  videoRef={videoRef}
                  readLinkKbps={() => undefined}
                  failure={undefined}
                />
              </div>
            </PlayerTracksContext>
          </ForTestersContext>
        </PlayUpwardContext>,
      ),
    );
    mounted.container.querySelector(".film-player__stage")?.prepend(video);
    press("up"); // the remote shows it, hidden as the player opens (D418 §1)
    const more = mounted.container.querySelector("[aria-haspopup][aria-label='Settings']");
    act(() => {
      more?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    return mounted;
  }

  it("draws 💬 and ⁝ before the pill and full screen, for one audio track (R61, D792)", async () => {
    const on = await drawnWithMoreOpen();
    const names = [
      ...on.container.querySelectorAll(
        '.player-controls__trailing > * :is(button, [role="button"]), .player-controls__trailing > :is(button, [role="button"])',
      ),
    ]
      .filter((button) => button.closest("dialog") === null)
      .map((button) => button.getAttribute("aria-label"));
    expect(names).toEqual(["Audio & subtitles", "Settings", pillAlone, "Full screen"]);
  });

  it("leaves Back to the open menu, which closes, the overlay staying", async () => {
    const on = await drawnWithMoreOpen();
    expect(on.container.querySelector("dialog")).not.toBeNull();
    const isTaken = press("back", document.activeElement ?? document.body);
    expect(isTaken).toBe(true);
    expect(on.container.querySelector("dialog")).toBeNull();
    expect(on.container.querySelector(".player-overlay")?.getAttribute("data-shown")).toBe("full");
  });

  it("closes the menu as full screen changes, focus going on to the scrub bar", async () => {
    const on = await drawnWithMoreOpen();
    expect(on.container.querySelector("dialog")).not.toBeNull();
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(on.container.querySelector("dialog")).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Where the film stands");
  });
});
