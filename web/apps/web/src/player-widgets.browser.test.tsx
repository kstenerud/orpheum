// SPDX-License-Identifier: MPL-2.0

/**
 * The player's widgets as a real browser lays them out (D369): what only their stylesheets decide,
 * in Chromium and Firefox, with no server.
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import { PlayUpwardContext } from "./play-upward.ts";
import "./tokens.css";
import "./base.css";
import "./cast.css";
import "./title.css";
import "./offer-card.css";
import "./i18n.ts";
import "./film-player.css";

import { drawSubtitles } from "@orpheum/player";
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
import { PlayerOverlay } from "./player-overlay.tsx";
import { doubleTapWaitMs } from "./player-overlay-state.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { computedAs, isRingShown } from "./test-parts.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import { UiGallery } from "./ui-gallery.tsx";
import type { Upward } from "./upward.ts";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";

/** Runs check over what tree draws, then unmounts it. */
async function drawn(
  tree: Parameters<typeof mount>[0],
  check: (mounted: Mounted) => Promise<void> | void,
): Promise<void> {
  const mounted = await mount(withInputLayer(tree));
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
      const buttons = [...mounted.container.querySelectorAll(".icon-button")];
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
    const colourOf = (container: Element, token: string): string =>
      computedAs("color", `var(${token})`, container);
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
      <>
        <CornerNotes notes={[{ id: 0, text: "·" }]} onGone={() => undefined} />
        <SoundOnPill />
      </>,
      (mounted) => {
        for (const selector of [".corner-notes .pill", ".sound-on-pill .pill"]) {
          const style = getComputedStyle(found(mounted.container, selector));
          expect(style.backgroundColor).toBe(videoCard);
          expect(style.color).toBe("rgb(255, 255, 255)");
        }
      },
    );
  });

  // D740's two groups (board 22): the film's controls, then a line, then where and with whom it plays.
  it("draws a thin line between the overlay's two groups of buttons, shorter than they are", async () => {
    await page.viewport(1280, 720);
    await drawn(<UiGallery />, ({ container }) => {
      const line = found(container, ".player-overlay .player-controls__divider");
      const box = line.getBoundingClientRect();
      const before = line.previousElementSibling?.getBoundingClientRect();
      const after = line.nextElementSibling?.getBoundingClientRect();
      expect(box.width).toBe(1);
      expect(box.height).toBeGreaterThan(0);
      expect(box.height).toBeLessThan(after?.height ?? 0);
      expect(box.left).toBeGreaterThan(before?.right ?? Infinity);
      expect(box.right).toBeLessThan(after?.left ?? -Infinity);
      expect(getComputedStyle(line).backgroundColor).toBe(
        computedAs("background-color", "var(--color-video-divider)"),
      );
    });
  });

  // A note about one person leads with their chip (D740 §2), the chip as it is drawn anywhere.
  it("draws a note's person's chip whole before its words, not cut to an icon's box", async () => {
    await drawn(
      <>
        <CornerNotes
          notes={[{ id: 0, text: "Sam joined", person: { letters: "S", joinOrder: 1 } }]}
          onGone={() => undefined}
        />
        <span className="person-chip">S</span>
      </>,
      ({ container }) => {
        const chip = found(container, ".corner-notes .person-chip").getBoundingClientRect();
        const alone = found(container, ".person-chip:not(.corner-notes *)").getBoundingClientRect();
        const place = found(container, ".corner-notes .pill__icon").getBoundingClientRect();
        const words = found(container, ".corner-notes .pill__words").getBoundingClientRect();
        expect([chip.width, chip.height]).toEqual([alone.width, alone.height]);
        expect(chip.left).toBeGreaterThanOrEqual(place.left);
        expect(chip.right).toBeLessThanOrEqual(place.right);
        expect(chip.top).toBeGreaterThanOrEqual(place.top);
        expect(chip.bottom).toBeLessThanOrEqual(place.bottom);
        expect(words.left).toBeGreaterThanOrEqual(chip.right);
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
    // Full screen on a small screen, whose buttons' row has no room for the way back, so it stands
    // above the timeline (D787, P7): in a window the page's own is there, and the overlay draws none
    // off a television.
    await page.viewport(960, 540);
    vi.spyOn(Document.prototype, "fullscreenElement", "get").mockImplementation(
      () => document.body,
    );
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

  it("draws JASSUB's subtitles whole where they stood while the overlay's rows show, none leaving the stage (D538 §6, D701 §4, amending D657)", async () => {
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
        // Whole, where it stood: drawn smaller under the rows (D657) until D701 §4; it rose whole
        // before that, and its top left the stage.
        expect(getComputedStyle(subtitles).scale).toBe("none");
        expect(getComputedStyle(subtitles).translate).toBe("none");
        expect(subtitles.getBoundingClientRect().top).toBeGreaterThanOrEqual(
          stage.getBoundingClientRect().top,
        );
      },
    );
  });

  it("draws JASSUB's subtitles whole while the overlay's buttons show, and as it hides (D407 §8, D701 §4, amending D657)", async () => {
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
        expect(getComputedStyle(subtitles).scale).toBe("none");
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

  it("draws a plain subtitle's caption under the scrim, where it stood, while the rows show and as they hide (D612, D701 §4)", async () => {
    const videoRef = createRef<HTMLVideoElement>();
    // The browser's text track, its one cue active and due from the video's 0 s: a <track> loads
    // none without a playing film.
    const cue = new VTTCue(0, 10, "Over here");
    const textTrack = Object.assign(new EventTarget(), {
      mode: "disabled",
      cues: [cue],
      activeCues: [cue],
    });
    Object.defineProperty(HTMLTrackElement.prototype, "track", {
      configurable: true,
      get: () => textTrack,
    });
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
      },
      audio: { tracks: [], chosenStreamId: undefined, choose: () => undefined, problem: undefined },
      level: { levelling: { isMeasured: true, gainDb: 0 }, carriedGainDb: 0 },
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
          const layer = drawSubtitles(
            video,
            {
              assText: plainSubtitle,
              captions: { vttUrl: "data:text/vtt,WEBVTT", language: "en", label: "English" },
              captionClass: "film-player__caption",
            },
            0,
          );
          textTrack.dispatchEvent(new Event("cuechange"));
          expect(textTrack.mode).toBe("hidden");
          const caption = found(mounted.container, ".film-player__caption");
          expect(caption.textContent).toBe("Over here");
          // Its own place: a twentieth of the picture's height above the picture's foot.
          const ownBottom = (): number => {
            const picture = video.getBoundingClientRect();
            return picture.bottom - picture.height * 0.05;
          };
          expect(caption.getBoundingClientRect().bottom).toBeCloseTo(ownBottom(), 0);
          const overlay = found(mounted.container, ".player-overlay");
          shownByAMouse();
          // The rows show, measured, reaching above the caption's foot; the caption has not moved
          // (the owner, 2026-12-13: "the subtitle text still jumps up").
          const scrub = found(overlay, ".player-overlay__scrub");
          await expect.poll(() => overlay.getAttribute("data-shown")).toBe("full");
          await expect
            .poll(() =>
              getComputedStyle(overlay.parentElement ?? overlay).getPropertyValue(
                "--player-overlay-lift",
              ),
            )
            .not.toBe("");
          expect(scrub.getBoundingClientRect().top).toBeLessThan(ownBottom());
          expect(caption.getBoundingClientRect().bottom).toBeCloseTo(ownBottom(), 0);
          // Under the scrim: where the caption stands, a press meeting both would meet the overlay,
          // which is drawn over the caption, so the controls are never drawn under its letters
          // (the owner, 2026-12-23, a television).
          overlay.style.pointerEvents = "auto";
          caption.style.pointerEvents = "auto";
          const box = caption.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          expect(hit).not.toBeNull();
          expect(hit !== null && caption.contains(hit)).toBe(false);
          expect(hit !== null && overlay.contains(hit)).toBe(true);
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
          expect(caption.getBoundingClientRect().bottom).toBeCloseTo(ownBottom(), 0);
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
        <nav className="navigation">
          <button type="button" className="icon-button icon-button--running">
            <svg className="icon" aria-label="Watch Together" />
          </button>
        </nav>
        <main>
          <input aria-label="kept" defaultValue="typed" />
          <div className="film-player__stage">
            <div className="film-player__video" />
            <output className="corner-notes">{"·"}</output>
          </div>
        </main>
      </>,
      (mounted) => {
        const visibilityOf = (selector: string): string =>
          getComputedStyle(found(mounted.container, selector)).visibility;
        expect(
          getComputedStyle(found(mounted.container, ".icon-button--running > .icon")).animationName,
        ).toBe("none");
        expect(visibilityOf(".navigation")).toBe("visible");
        const stage = found(mounted.container, ".film-player__stage");
        stage.classList.add("film-player__stage--fills-window");
        expect(visibilityOf(".navigation")).toBe("hidden");
        expect(visibilityOf("input")).toBe("hidden");
        expect(visibilityOf(".film-player__video")).toBe("visible");
        expect(visibilityOf(".corner-notes")).toBe("visible");
        stage.classList.remove("film-player__stage--fills-window");
        expect(visibilityOf(".navigation")).toBe("visible");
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

  it("draws the gallery's pause mark in a frame of its own, a third of its smaller side", async () => {
    await drawn(<UiGallery />, (mounted) => {
      const frame = found(mounted.container, ".ui-gallery__pause-mark").getBoundingClientRect();
      expect(frame.width).toBe(256);
      const disc = found(mounted.container, ".ui-gallery__pause-mark .pause-mark__disc");
      const box = disc.getBoundingClientRect();
      expect(Math.abs(box.width - Math.min(frame.width, frame.height) / 3)).toBeLessThan(1);
      expect(box.left).toBeGreaterThan(frame.left);
      expect(box.right).toBeLessThan(frame.right);
      expect(box.top).toBeGreaterThan(frame.top);
      expect(box.bottom).toBeLessThan(frame.bottom);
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
    let positionSeconds = 100;
    Object.defineProperty(video, "currentTime", {
      get: () => positionSeconds,
      set: (to: number) => {
        positionSeconds = to;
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
        expect(positionSeconds).toBe(110);
        tapAt(0.1);
        tapAt(0.1);
        expect(positionSeconds).toBe(100);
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
