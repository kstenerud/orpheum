// SPDX-License-Identifier: MPL-2.0

/**
 * The player's widgets as a real browser lays them out (D369): what only their stylesheets decide,
 * in Chromium and Firefox, with no server.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./cast.css";
import "./status-tray.css";
import "./title.css";
import "./offer-card.css";
import "./i18n.ts";
import "./film-player.css";

import { drawSubtitles, type SubtitleLayer } from "@orpheum/player";
import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { commandEventName } from "./input-commands.ts";
import { CornerNotes } from "./corner-notes.tsx";
import { SoundOnPill } from "./sound-on-pill.tsx";
import { IconButton } from "./icon-button.tsx";
import {
  AudioIcon,
  BackIcon,
  CloseIcon,
  SettingsIcon,
  NextIcon,
  PreviousIcon,
  SubtitlesIcon,
} from "./player-icons.tsx";
import { PlayUpwardContext } from "./play-up.tsx";
import { PlayerOverlay } from "./player-overlay.tsx";
import { doubleTapWaitMs } from "./player-overlay-state.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { isRingShown } from "./test-parts.ts";
import { withServices } from "./test-services.tsx";
import { UiGallery } from "./ui-gallery.tsx";
import type { Upward } from "./upward.ts";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";

/** Runs check over what tree draws, then unmounts it. */
async function drawn(
  tree: Parameters<typeof mount>[0],
  check: (mounted: Mounted) => Promise<void> | void,
): Promise<void> {
  const mounted = await mount(withServices(tree));
  try {
    await check(mounted);
  } finally {
    mounted.unmount();
  }
}

/** The element selector names in container; it fails the test when there is none. */
function found(container: ParentNode, selector: string): HTMLElement {
  const element = container.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`nothing drawn is ${selector}`);
  }
  return element;
}

/** A subtitle whose styling does not matter (D611): one Dialogue of the one style, no tags. */
const plainSubtitle = [
  "[Script Info]",
  "ScriptType: v4.00+",
  "",
  "[Events]",
  "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  "Dialogue: 0,0:00:00.00,0:00:10.00,Default,,0,0,0,,Over here",
  "",
].join("\n");

/** The page's own <track> text track, which a test's stand-in replaces. */
const pagesTrack = Object.getOwnPropertyDescriptor(HTMLTrackElement.prototype, "track");

/** The colour --color-video-card names, as the browser computes a background of it. */
const videoCard = "rgba(0, 0, 0, 0.8)";

/** An episode's place, for the overlay's way up: its series, a page of its own. */
const episodeUpward: Upward = {
  crumbs: [{ label: "Gus Doyle", to: { screen: "home" }, isIt: () => false }],
  here: "S2E3",
};

/**
 * Puts the overlay's time in the test's hands, as player-overlay.test.tsx does: its look whether its
 * time is up (an interval) runs only as the test moves the time on, and performance.now, which it
 * reads, says the test's time. A key the browser delivers late, a machine under load taking more than
 * the overlay's 3 s for a round trip, then hides nothing. Returns what moves the time on by ms.
 */
function overlayTimeHeld(): (ms: number) => void {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  let pageNowMs = 0;
  vi.spyOn(performance, "now").mockImplementation(() => pageNowMs);
  return (ms) => {
    pageNowMs += ms;
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/**
 * Shows the overlay, hidden as the player opens (ui-audit-2026-11-04.md §3, the player), as a mouse
 * moved over the page does (player-taps.ts).
 */
function shownByAMouse(): void {
  for (const screenX of [5, 50]) {
    act(() => {
      document.body.dispatchEvent(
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

describe("the player's widgets, laid out by a real browser (D369 §1)", () => {
  it("draws every icon button, the status tray's signs too, a fingertip square: 2.75rem", async () => {
    // From a tablet up: on a phone the banner's signs stand a quarter closer, by the owner's word
    // (2026-10-28), which app-shell.browser.test.tsx measures. The overlay's play and pause is
    // larger, 4rem (D555 §8–9).
    await page.viewport(1280, 720);
    await drawn(<UiGallery />, (mounted) => {
      const sizeOf = (each: Element): string => {
        const box = each.getBoundingClientRect();
        return `${String(Math.round(box.width))}×${String(Math.round(box.height))}`;
      };
      const isOverlaysPlay = (each: Element): boolean =>
        each.closest(".player-overlay") !== null &&
        ["Play", "Pause"].includes(each.getAttribute("aria-label") ?? "");
      const buttons = [
        ...mounted.container.querySelectorAll(".icon-button, .status-tray__button--warning"),
      ];
      const sizes = buttons.filter((each) => !isOverlaysPlay(each)).map(sizeOf);
      expect(sizes.length).toBeGreaterThan(5);
      expect(new Set(sizes)).toEqual(new Set(["44×44"]));
      const plays = buttons.filter(isOverlaysPlay).map(sizeOf);
      expect(plays.length).toBeGreaterThan(0);
      expect(new Set(plays)).toEqual(new Set(["64×64"]));
    });
  });

  it("draws the overlay's icons on a fingertip square, 2.75rem, their shapes inside it (D407)", async () => {
    const icons = {
      previous: <PreviousIcon />,
      next: <NextIcon />,
      subtitles: <SubtitlesIcon />,
      audio: <AudioIcon />,
      settings: <SettingsIcon />,
      back: <BackIcon />,
    };
    await page.viewport(1280, 720);
    await drawn(
      <div className="ui-gallery__film">
        {Object.entries(icons).map(([name, icon]) => (
          <IconButton key={name} isOverVideo label={name} icon={icon} onClick={() => undefined} />
        ))}
      </div>,
      (mounted) => {
        const buttons = [...mounted.container.querySelectorAll(".icon-button")];
        expect(buttons).toHaveLength(Object.keys(icons).length);
        for (const button of buttons) {
          const box = button.getBoundingClientRect();
          expect(`${String(Math.round(box.width))}×${String(Math.round(box.height))}`).toBe(
            "44×44",
          );
          const drawing = found(button, ".player-icons__icon").getBoundingClientRect();
          expect(drawing.width).toBeGreaterThan(0);
          expect(drawing.left).toBeGreaterThanOrEqual(box.left);
          expect(drawing.right).toBeLessThanOrEqual(box.right);
          // Drawn, never as text a television's font may lack.
          expect(button.textContent).toBe("");
        }
      },
    );
  });

  it("draws a running icon button in the status blue, pulsing, and an applied one in the accent, still", async () => {
    const colourOf = (container: ParentNode, token: string): string => {
      const probe = document.createElement("span");
      probe.style.color = `var(${token})`;
      container.appendChild(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    };
    await drawn(
      <>
        <IconButton label="Plain" icon={<CloseIcon />} onClick={() => undefined} />
        <IconButton label="Running" mark="running" icon={<CloseIcon />} onClick={() => undefined} />
        <IconButton label="Applied" mark="applied" icon={<CloseIcon />} onClick={() => undefined} />
      </>,
      ({ container }) => {
        const button = (label: string): HTMLElement => found(container, `[aria-label="${label}"]`);
        const pulse = (label: string): string =>
          getComputedStyle(found(button(label), ".icon")).animationName;
        expect(getComputedStyle(button("Running")).color).toBe(
          colourOf(container, "--color-status"),
        );
        expect(getComputedStyle(button("Applied")).color).toBe(
          colourOf(container, "--color-accent"),
        );
        expect(getComputedStyle(button("Plain")).color).toBe(colourOf(container, "--color-text"));
        expect(pulse("Running")).not.toBe("none");
        expect(pulse("Applied")).toBe("none");
        expect(pulse("Plain")).toBe("none");
      },
    );
  });

  it("draws Up next's × on the card's ground, as its card", async () => {
    await drawn(
      <div className="offer-card">
        <IconButton
          isOverVideo
          isOnCard
          label="Dismiss"
          icon={<CloseIcon />}
          onClick={() => undefined}
        />
      </div>,
      (mounted) => {
        expect(
          getComputedStyle(found(mounted.container, ".offer-card .icon-button")).backgroundColor,
        ).toBe(videoCard);
      },
    );
  });

  it("draws the cast receiver's lines on the card's ground, in the colour over a film", async () => {
    await drawn(
      <div className="cast-receiver">
        <CornerNotes notes={[{ id: 0, text: "·" }]} onGone={() => undefined} />
        <SoundOnPill />
      </div>,
      (mounted) => {
        for (const selector of [".corner-notes .pill", ".sound-on-pill .pill"]) {
          const style = getComputedStyle(found(mounted.container, selector));
          expect(style.backgroundColor).toBe(videoCard);
          expect(style.color).toBe("rgb(255, 255, 255)");
        }
      },
    );
  });

  it("hides the overlay's way up and buttons after a seek, the timeline alone showing", async () => {
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", document.createElement("video"));
    await drawn(
      <div className="film-player__stage">
        <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
      </div>,
      (mounted) => {
        act(() => {
          document.body.dispatchEvent(
            new CustomEvent(commandEventName, {
              detail: { command: "back", source: "key" },
              bubbles: true,
              cancelable: true,
            }),
          );
        });
        act(() => {
          document.body.dispatchEvent(
            new CustomEvent(commandEventName, {
              detail: { command: "right", source: "key" },
              bubbles: true,
              cancelable: true,
            }),
          );
        });
        const overlay = found(mounted.container, ".player-overlay");
        expect(overlay.getAttribute("data-shown")).toBe("scrub");
        expect(getComputedStyle(found(overlay, ".player-controls__buttons")).visibility).toBe(
          "hidden",
        );
        expect(getComputedStyle(found(overlay, ".player-overlay__top")).visibility).toBe("hidden");
        expect(getComputedStyle(found(overlay, ".timeline")).visibility).toBe("visible");
      },
    );
  });

  // The owner, 2026-11-03: "A user will expect that leaving it idle will cause it to fade out soon",
  // a key's focus in it holding it no longer (D411, amending D409).
  it("hides a playing film's overlay its time after the last press, a key's focus in it or not (D411)", async () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "paused", { get: () => false });
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    const elapse = overlayTimeHeld();
    await drawn(
      <div className="film-player__stage">
        <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
      </div>,
      async (mounted) => {
        const overlay = found(mounted.container, ".player-overlay");
        mounted.container.append(video);
        video.tabIndex = -1;
        video.focus();
        await userEvent.keyboard("{ArrowDown}");
        await expect.poll(() => overlay.contains(document.activeElement)).toBe(true);
        expect(document.activeElement?.matches(":focus-visible")).toBe(true);
        expect(overlay.getAttribute("data-shown")).toBe("full");
        elapse(2900);
        expect(overlay.getAttribute("data-shown")).toBe("full");
        elapse(200);
        expect(overlay.getAttribute("data-shown")).toBe("hidden");
        expect(overlay.contains(document.activeElement)).toBe(false);
      },
    );
  });

  // The owner, 2026-11-03: the overlay up by a mouse, "the next up/down key from the keyboard should
  // navigate away from the scrub bar, as if focus had already been there", the first key not
  // swallowed by taking focus in (D411).
  it("moves focus on the video by Down to the buttons, and by Up to the way up, as if it were on the scrub bar, while a pointer shows all of the overlay (D411)", async () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "paused", { get: () => false });
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    overlayTimeHeld(); // a playing film's overlay, which would hide as the keys come late
    await drawn(
      <PlayUpwardContext value={episodeUpward}>
        <div className="film-player__stage">
          <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
        </div>
      </PlayUpwardContext>,
      async (mounted) => {
        const overlay = found(mounted.container, ".player-overlay");
        mounted.container.append(video);
        video.tabIndex = -1;
        video.focus();
        shownByAMouse();
        expect(overlay.getAttribute("data-shown")).toBe("full");
        await userEvent.keyboard("{ArrowDown}");
        await expect
          .poll(() => document.activeElement?.getAttribute("aria-label"))
          .toBe("Back 10 s");
        video.focus();
        await userEvent.keyboard("{ArrowUp}");
        await expect
          .poll(() => document.activeElement?.classList.contains("player-overlay__up"))
          .toBe(true);
        expect(overlay.contains(document.activeElement)).toBe(true);
        expect(overlay.getAttribute("data-shown")).toBe("full");
      },
    );
  });

  // D538 §6 (the owner, 2026-11-22): focused, the scrub bar has the ring every control has, and a
  // key's focus moved off it leaves it as it is, no fade, which said where focus was by opacity alone.
  it("draws the focused scrub bar with its ring, and leaves it unfaded while a key's focus is on a button", async () => {
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", document.createElement("video"));
    // The overlay's time held, so it stays up while the keys come: under load a walk outlasted its
    // 3 s (Firefox, 2026-11-04), and the press that showed it again put focus on by script (D411),
    // not by the key, so not :focus-visible.
    overlayTimeHeld();
    await drawn(
      <div className="film-player__stage">
        <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
      </div>,
      async (mounted) => {
        const overlay = found(mounted.container, ".player-overlay");
        const scrub = found(overlay, '[aria-label="Where the film stands"]');
        const forward = found(overlay, '[aria-label="Forward 10 s"]');
        // The walk back to the scrub bar by keys, from a click on Forward.
        shownByAMouse();
        await userEvent.click(forward);
        expect(getComputedStyle(scrub).opacity).toBe("1");
        while (document.activeElement !== scrub) {
          await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
        }
        expect(overlay.getAttribute("data-shown")).toBe("full");
        expect(scrub.matches(":focus-visible")).toBe(true);
        expect(isRingShown()).toBe(true);
        await userEvent.keyboard("{Tab}");
        expect(overlay.contains(document.activeElement)).toBe(true);
        expect(isRingShown()).toBe(true);
        expect(getComputedStyle(scrub).opacity).toBe("1");
      },
    );
  });

  it("draws JASSUB's subtitles smaller by the share the overlay's rows cover, measured as they are drawn, none leaving the stage (D538 §6, D657)", async () => {
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", document.createElement("video"));
    await drawn(
      <div className="film-player__stage">
        <canvas className="JASSUB" />
        <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
      </div>,
      async (mounted) => {
        const stage = found(mounted.container, ".film-player__stage");
        const overlay = found(mounted.container, ".player-overlay");
        const subtitles = found(mounted.container, ".JASSUB");
        shownByAMouse();
        // The rows along the film's foot, from the scrub bar down: the overlay spans the stage, its
        // top row at the film's top (the owner's look 1, 2026-11-23), which covers nothing.
        const rowsPx = (): number =>
          Math.ceil(
            overlay.getBoundingClientRect().bottom -
              found(overlay, ".player-overlay__scrub").getBoundingClientRect().top,
          );
        await expect
          .poll(() => stage.style.getPropertyValue("--player-overlay-lift"))
          .toBe(`${String(rowsPx())}px`);
        const covered = Number(stage.style.getPropertyValue("--player-overlay-covered"));
        expect(covered).toBeGreaterThan(0);
        expect(covered).toBeLessThanOrEqual(1);
        expect(Number(getComputedStyle(subtitles).scale)).toBeCloseTo(Math.max(0.5, 1 - covered));
        // Smaller from its top, where it stood: it rose whole before, and its top left the stage.
        expect(getComputedStyle(subtitles).translate).toBe("none");
        expect(subtitles.getBoundingClientRect().top).toBeGreaterThanOrEqual(
          stage.getBoundingClientRect().top,
        );
      },
    );
  });

  it("draws JASSUB's subtitles smaller while the overlay's buttons show, and whole again as it hides (D407 §8, D657)", async () => {
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", document.createElement("video"));
    await drawn(
      <div className="film-player__stage">
        <canvas className="JASSUB" />
        <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
      </div>,
      (mounted) => {
        const subtitles = found(mounted.container, ".JASSUB");
        shownByAMouse();
        expect(found(mounted.container, ".player-overlay").getAttribute("data-shown")).toBe("full");
        expect(getComputedStyle(subtitles).scale).not.toBe("none");
        act(() => {
          document.body.dispatchEvent(
            new CustomEvent(commandEventName, {
              detail: { command: "back", source: "key" },
              bubbles: true,
              cancelable: true,
            }),
          );
        });
        expect(found(mounted.container, ".player-overlay").getAttribute("data-shown")).toBe(
          "hidden",
        );
        expect(getComputedStyle(subtitles).scale).toBe("none");
      },
    );
  });

  it("tells the subtitles the share the overlay's rows cover while they show, and none as it hides (D611, D612)", async () => {
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", document.createElement("video"));
    const covered: number[] = [];
    const tracks: PlayerTracks = {
      subtitles: {
        tracks: [],
        chosenTrackKey: undefined,
        choose: () => undefined,
        offsetMs: 0,
        shiftOffset: () => undefined,
        style: "automatic",
        chooseStyle: () => undefined,
        failure: undefined,
        onCoveredBelow: (share) => {
          covered.push(share);
        },
      },
      audio: { tracks: [], chosenStreamId: undefined, choose: () => undefined, problem: undefined },
      level: { levelling: { isMeasured: true, gainDb: 0 }, carriedGainDb: 0 },
      measuring: undefined,
      boost: undefined,
    };
    await drawn(
      <PlayerTracksContext value={tracks}>
        <div className="film-player__stage">
          {/* The picture's room: the stage's height, which the rows cover a share of. */}
          <canvas width={640} height={360} />
          <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
        </div>
      </PlayerTracksContext>,
      async (mounted) => {
        const stage = found(mounted.container, ".film-player__stage");
        const overlay = found(mounted.container, ".player-overlay");
        shownByAMouse();
        // The rows and the 16 px a caption keeps clear above the scrub bar.
        const rowsShare = (): number =>
          (overlay.getBoundingClientRect().bottom -
            found(overlay, ".player-overlay__scrub").getBoundingClientRect().top +
            16) /
          stage.getBoundingClientRect().height;
        await expect.poll(() => covered.at(-1)).toBeGreaterThan(0);
        expect(covered.at(-1)).toBeCloseTo(rowsShare(), 2);
        act(() => {
          document.body.dispatchEvent(
            new CustomEvent(commandEventName, {
              detail: { command: "back", source: "key" },
              bubbles: true,
              cancelable: true,
            }),
          );
        });
        expect(overlay.getAttribute("data-shown")).toBe("hidden");
        expect(covered.at(-1)).toBe(0);
      },
    );
  });

  it("draws a plain subtitle's caption over the scrim, above the scrub bar while the rows show, and back on the picture as they hide (D612)", async () => {
    const videoRef = createRef<HTMLVideoElement>();
    // The browser's text track, its one cue active: a <track> loads none without a playing film.
    const textTrack = Object.assign(new EventTarget(), {
      mode: "disabled",
      cues: null,
      activeCues: [new VTTCue(0, 10, "Over here")],
    });
    Object.defineProperty(HTMLTrackElement.prototype, "track", {
      configurable: true,
      get: () => textTrack,
    });
    let layer: SubtitleLayer | undefined;
    let coveredShare = 0;
    const tracks: PlayerTracks = {
      subtitles: {
        tracks: [],
        chosenTrackKey: undefined,
        choose: () => undefined,
        offsetMs: 0,
        shiftOffset: () => undefined,
        style: "automatic",
        chooseStyle: () => undefined,
        failure: undefined,
        onCoveredBelow: (share) => {
          coveredShare = share;
          layer?.setCoveredShare(share);
        },
      },
      audio: { tracks: [], chosenStreamId: undefined, choose: () => undefined, problem: undefined },
      level: { levelling: { isMeasured: true, gainDb: 0 }, carriedGainDb: 0 },
      measuring: undefined,
      boost: undefined,
    };
    try {
      await drawn(
        <PlayerTracksContext value={tracks}>
          {/* A computer's stage: a video without a film is 2:1, so 640 x 320 px. */}
          <div className="film-player__stage" style={{ width: "40rem" }}>
            {/* eslint-disable-next-line jsx-a11y-x/media-has-caption -- the subtitle under test adds its <track> */}
            <video className="film-player__video" ref={videoRef} />
            <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
          </div>
        </PlayerTracksContext>,
        async (mounted) => {
          const video = videoRef.current;
          if (video === null) {
            throw new Error("no video was drawn");
          }
          layer = drawSubtitles(
            video,
            {
              assText: plainSubtitle,
              captions: { vttUrl: "data:text/vtt,WEBVTT", language: "en", label: "English" },
              captionClass: "film-player__caption",
            },
            0,
          );
          layer.setCoveredShare(coveredShare);
          textTrack.dispatchEvent(new Event("cuechange"));
          expect(textTrack.mode).toBe("hidden");
          const caption = found(mounted.container, ".film-player__caption");
          expect(caption.textContent).toBe("Over here");
          const overlay = found(mounted.container, ".player-overlay");
          shownByAMouse();
          const scrub = found(overlay, ".player-overlay__scrub");
          await expect
            .poll(() => caption.getBoundingClientRect().bottom)
            .toBeLessThanOrEqual(scrub.getBoundingClientRect().top);
          // Over the scrim: where the caption stands, a press meeting both would meet the caption,
          // which is drawn over the overlay's ground, not under it.
          overlay.style.pointerEvents = "auto";
          caption.style.pointerEvents = "auto";
          const box = caption.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          expect(hit !== null && caption.contains(hit)).toBe(true);
          caption.style.pointerEvents = "";
          overlay.style.pointerEvents = "";
          act(() => {
            document.body.dispatchEvent(
              new CustomEvent(commandEventName, {
                detail: { command: "back", source: "key" },
                bubbles: true,
                cancelable: true,
              }),
            );
          });
          expect(overlay.getAttribute("data-shown")).toBe("hidden");
          // Its own place: a twentieth of the picture's height above the picture's foot.
          const picture = video.getBoundingClientRect();
          expect(caption.getBoundingClientRect().bottom).toBeCloseTo(
            picture.bottom - picture.height * 0.05,
            0,
          );
          layer.destroy();
        },
      );
    } finally {
      if (pagesTrack !== undefined) {
        Object.defineProperty(HTMLTrackElement.prototype, "track", pagesTrack);
      }
    }
  });

  it("draws nothing of the page under a stage filling the window, nor a pulse beside a film, and shows the page as it was after (the efficiency audit, finding 3)", async () => {
    await drawn(
      <>
        <header className="app-shell__banner">
          <button type="button" className="icon-button icon-button--running">
            <svg className="icon" aria-label="Watch Together" />
          </button>
        </header>
        <main>
          <input aria-label="kept" defaultValue="typed" />
          <div className="film-player__stage">
            <div className="film-player__video" />
          </div>
        </main>
        <div className="cast-receiver">
          <output className="corner-notes">{"·"}</output>
        </div>
      </>,
      (mounted) => {
        const visibilityOf = (selector: string): string =>
          getComputedStyle(found(mounted.container, selector)).visibility;
        expect(
          getComputedStyle(found(mounted.container, ".icon-button--running > .icon")).animationName,
        ).toBe("none");
        expect(visibilityOf(".app-shell__banner")).toBe("visible");
        const stage = found(mounted.container, ".film-player__stage");
        stage.classList.add("film-player__stage--fills-window");
        expect(visibilityOf(".app-shell__banner")).toBe("hidden");
        expect(visibilityOf("input")).toBe("hidden");
        expect(visibilityOf(".film-player__video")).toBe("visible");
        expect(visibilityOf(".corner-notes")).toBe("visible");
        stage.classList.remove("film-player__stage--fills-window");
        expect(visibilityOf(".app-shell__banner")).toBe("visible");
        expect(found(mounted.container, "input")).toHaveProperty("value", "typed");
      },
    );
  });

  it("draws the gallery's film black, the bar over it along its bottom", async () => {
    await drawn(<UiGallery />, (mounted) => {
      const film = found(mounted.container, ".ui-gallery__film:has(> .ui-gallery__bar)");
      expect(getComputedStyle(film).backgroundColor).toBe("rgb(0, 0, 0)");
      const bar = found(film, ".ui-gallery__bar").getBoundingClientRect();
      const box = film.getBoundingClientRect();
      expect(Math.round(bar.bottom)).toBe(Math.round(box.bottom));
      expect(box.height).toBeGreaterThan(bar.height);
    });
  });
});

describe("Play, a button like every other (D369 §3)", () => {
  it("is a submit button's size and shape, in the accent", async () => {
    await drawn(
      <p>
        <a href="#play" className="title__play">
          {"Play"}
        </a>{" "}
        <button type="submit">{"Play"}</button>
      </p>,
      (mounted) => {
        const play = getComputedStyle(found(mounted.container, ".title__play"));
        const submit = getComputedStyle(found(mounted.container, "button"));
        for (const property of [
          "paddingLeft",
          "paddingRight",
          "borderTopWidth",
          "borderTopColor",
          "backgroundColor",
          "minHeight",
        ] as const) {
          expect(`${property}: ${play[property]}`).toBe(`${property}: ${submit[property]}`);
        }
      },
    );
  });
});

// The owner, 2026-11-04: "For the tap thing: agreed" (D415): the thirds are of the picture as the
// browser lays it out, and a finger's tap is a real pointer sequence.
describe("A finger's taps on the full-screen picture, as a real browser lays it out (D415)", () => {
  it("hides and shows a paused film's overlay by a tap in the middle, and seeks by a double tap on a side", async () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "paused", { get: () => true });
    Object.defineProperty(video, "duration", { get: () => 600 });
    let atS = 100;
    Object.defineProperty(video, "currentTime", {
      get: () => atS,
      set: (to: number) => {
        atS = to;
      },
    });
    video.style.display = "block";
    video.style.width = "600px";
    video.style.height = "300px";
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    await drawn(
      <div className="film-player__stage">
        <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
      </div>,
      async (mounted) => {
        found(mounted.container, ".film-player__stage").prepend(video);
        const overlay = found(mounted.container, ".player-overlay");
        const box = video.getBoundingClientRect();
        const tapAt = (fraction: number): void => {
          const init = {
            bubbles: true,
            pointerType: "touch",
            pointerId: 3,
            clientX: box.left + box.width * fraction,
            clientY: box.top + 20,
          };
          act(() => {
            video.dispatchEvent(new PointerEvent("pointerdown", init));
            video.dispatchEvent(new PointerEvent("pointerup", init));
            video.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
          });
        };
        shownByAMouse();
        expect(overlay.getAttribute("data-shown")).toBe("full");
        tapAt(0.5);
        expect(overlay.getAttribute("data-shown")).toBe("hidden");
        tapAt(0.5);
        expect(overlay.getAttribute("data-shown")).toBe("full");
        tapAt(0.9);
        tapAt(0.9);
        expect(atS).toBe(110);
        tapAt(0.1);
        tapAt(0.1);
        expect(atS).toBe(100);
        // eslint-disable-next-line no-restricted-syntax -- waits out the double-tap window, the product's timer, to prove nothing more happens
        await new Promise((done) => setTimeout(done, doubleTapWaitMs * 2));
        expect(overlay.getAttribute("data-shown")).toBe("full");
        // The indicator stands in the stage's left third (a full-screen film fills it), catching no tap.
        const seeked = found(mounted.container, ".player-overlay-seeked");
        expect(seeked.textContent).toBe("\u221210");
        expect(getComputedStyle(seeked).pointerEvents).toBe("none");
        const seekedBox = seeked.getBoundingClientRect();
        const stageBox = found(mounted.container, ".film-player__stage").getBoundingClientRect();
        expect(seekedBox.left + seekedBox.width / 2).toBeLessThan(
          stageBox.left + stageBox.width / 3,
        );
        expect(seekedBox.left).toBeGreaterThanOrEqual(stageBox.left);
      },
    );
  });
});
