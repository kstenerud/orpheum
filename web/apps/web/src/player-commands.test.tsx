// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { personsMovesOf } from "@orpheum/sdk/together-own-moves";
import { soundChangeCauseOf } from "@orpheum/sdk/sound-change-cause";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BarePlayer } from "./bare-player.tsx";
import { onCommand, type CommandDetail } from "./input-commands.ts";
import {
  answerPlayerCommand,
  markPlayersControls,
  playerControlsAttribute,
  usePlayerCommands,
  type CommandRights,
} from "./player-commands.ts";
import { seekRestMs, seekStepMs } from "./seek-ahead.ts";
import { monotonicMs } from "./use-together.ts";
import { mount } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { tellFilmLength } from "./video-standing.ts";
import { volumeAfter, volumeStep } from "./volume-step.ts";

/** A video with its own controls in the page, standing at positionSeconds of a film durationSeconds long. */
function videoAt(positionSeconds: number, durationSeconds = 600): HTMLVideoElement {
  const video = document.createElement("video");
  video.controls = true;
  Object.defineProperty(video, "duration", { configurable: true, value: durationSeconds });
  video.currentTime = positionSeconds;
  document.body.append(video);
  return video;
}

describe("the player's answers to a remote's commands", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("plays and pauses by play/pause wherever focus is, and by OK on the video alone", () => {
    const video = videoAt(30);
    const play = vi.spyOn(video, "play").mockResolvedValue();
    const pause = vi.spyOn(video, "pause").mockImplementation(() => undefined);
    Object.defineProperty(video, "paused", { configurable: true, value: true });
    expect(answerPlayerCommand(video, "playPause")).toBe(true);
    expect(play).toHaveBeenCalledOnce();
    expect(personsMovesOf(video).heard("play", monotonicMs())).toBe(true); // the group's, D630 §1
    const elsewhere = document.createElement("button");
    document.body.append(elsewhere);
    elsewhere.focus();
    expect(answerPlayerCommand(video, "select")).toBe(false);
    video.focus();
    Object.defineProperty(video, "paused", { configurable: true, value: false });
    expect(answerPlayerCommand(video, "select")).toBe(true);
    expect(pause).toHaveBeenCalledOnce();
    expect(personsMovesOf(video).heard("pause", monotonicMs())).toBe(true); // the group's, D630 §1
  });

  it("seeks a step by the seeking buttons, and by Left and Right while the video or nothing has focus", () => {
    vi.useFakeTimers();
    const video = videoAt(30);
    expect(answerPlayerCommand(video, "seekForward")).toBe(true);
    vi.advanceTimersByTime(seekRestMs);
    expect(video.currentTime).toBe(30 + seekStepMs / 1000);
    expect(answerPlayerCommand(video, "left")).toBe(true);
    vi.advanceTimersByTime(seekRestMs);
    expect(video.currentTime).toBe(30);
    const control = document.createElement("button");
    document.body.append(control);
    control.focus();
    expect(answerPlayerCommand(video, "right")).toBe(false);
    expect(video.currentTime).toBe(30);
    expect(answerPlayerCommand(video, "up")).toBe(false);
  });

  it("never seeks before the start, nor nearer the end than leaves time to seek back", () => {
    vi.useFakeTimers();
    const video = videoAt(4, 20);
    answerPlayerCommand(video, "seekBack");
    vi.advanceTimersByTime(seekRestMs);
    expect(video.currentTime).toBe(0);
    video.currentTime = 15;
    video.dispatchEvent(new Event("seeked")); // as a browser says a seek landed
    answerPlayerCommand(video, "seekForward");
    vi.advanceTimersByTime(seekRestMs);
    expect(video.currentTime).toBe(17); // seekStopsBeforeEndMs short of the end: time to seek back
    video.currentTime = 19;
    video.dispatchEvent(new Event("seeked"));
    answerPlayerCommand(video, "seekForward");
    vi.advanceTimersByTime(seekRestMs);
    expect(video.currentTime).toBe(19); // nearer the end already, it is not taken back
  });

  it("holds a seek forward to the film's length its playback told before the video knows its own", () => {
    vi.useFakeTimers();
    const video = videoAt(15, Number.NaN);
    tellFilmLength(video, 20_000);
    answerPlayerCommand(video, "seekForward");
    vi.advanceTimersByTime(seekRestMs);
    expect(video.currentTime).toBe(17);
  });

  it("leaves full screen at Back, and leaves Back to the page where it is not in full screen", () => {
    const video = videoAt(30);
    expect(answerPlayerCommand(video, "back")).toBe(false);
    const exit = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: video });
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: exit });
    try {
      expect(answerPlayerCommand(video, "back")).toBe(true);
      expect(exit).toHaveBeenCalledOnce();
    } finally {
      Reflect.deleteProperty(document, "fullscreenElement");
      Reflect.deleteProperty(document, "exitFullscreen");
    }
  });

  // D407 §10, Q12: + and − move the volume 5 % a press, never below nothing nor above full.
  it("moves the volume 5 % by + and −, kept within nothing and full", () => {
    const video = videoAt(30);
    video.volume = 0.5;
    expect(answerPlayerCommand(video, "volumeUp")).toBe(true);
    // The play report names a key as what moved it (D898 §3).
    expect(soundChangeCauseOf(video)).toBe("keyboard");
    expect(video.volume).toBeCloseTo(0.55, 5);
    expect(answerPlayerCommand(video, "volumeDown")).toBe(true);
    answerPlayerCommand(video, "volumeDown");
    expect(video.volume).toBeCloseTo(0.45, 5);
    video.volume = 0.98;
    answerPlayerCommand(video, "volumeUp");
    expect(video.volume).toBe(1);
    video.volume = 0.03;
    answerPlayerCommand(video, "volumeDown");
    expect(video.volume).toBe(0);
  });

  it("turns a muted film's sound on by +, and leaves it muted by −", () => {
    const video = videoAt(30);
    video.volume = 0.5;
    video.muted = true;
    answerPlayerCommand(video, "volumeDown");
    expect(video.muted).toBe(true);
    answerPlayerCommand(video, "volumeUp");
    expect(video.muted).toBe(false);
  });
});

describe("the volume a press of + or − leaves (D407 §10)", () => {
  it("steps by 5 % in even hundredths, from anywhere, and stops at nothing and full", () => {
    expect(volumeStep).toBe(0.05);
    expect(volumeAfter(0.1, 1)).toBe(0.15);
    expect(volumeAfter(0.7, -1)).toBe(0.65);
    expect(volumeAfter(0.333, 1)).toBe(0.38);
    expect(volumeAfter(1, 1)).toBe(1);
    expect(volumeAfter(0.96, 1)).toBe(1);
    expect(volumeAfter(0, -1)).toBe(0);
    expect(volumeAfter(0.02, -1)).toBe(0);
  });
});

describe("the bare player's answers to a remote's commands", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("seeks its video by Left and Right as the player does", async () => {
    const mounted = await mount(
      withInputLayer(
        <BarePlayer
          url="/no-such-media"
          resumePositionMs={0}
          soundOffsetMs={0}
          onBack={() => undefined}
        />,
      ),
    );
    const video = mounted.container.querySelector("video");
    if (video === null) {
      throw new Error("the bare player draws no video");
    }
    act(() => {
      video.focus();
    });
    video.currentTime = 30;
    const arrow = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    act(() => {
      video.dispatchEvent(arrow);
      video.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true }));
      vi.advanceTimersByTime(seekRestMs);
    });
    vi.useRealTimers();
    expect(arrow.defaultPrevented).toBe(true);
    expect(video.currentTime).toBe(30 + seekStepMs / 1000);
    mounted.unmount();
  });
});

/** What answers the commands for video, as the Play page and the bare player do. */
function PlayerOf(props: { readonly video: HTMLVideoElement }): null {
  usePlayerCommands(props.video);
  return null;
}

/** Presses Space on what has focus, down and up, and whether each was taken from the browser. */
function pressSpace(isRepeat = false): {
  readonly isDownTaken: boolean;
  readonly isUpTaken: boolean;
} {
  const target = document.activeElement ?? document.body;
  const down = new KeyboardEvent("keydown", {
    key: " ",
    bubbles: true,
    cancelable: true,
    repeat: isRepeat,
  });
  const up = new KeyboardEvent("keyup", { key: " ", bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(down);
    target.dispatchEvent(up);
  });
  return { isDownTaken: down.defaultPrevented, isUpTaken: up.defaultPrevented };
}

/** Gives element focus, as a click or a remote's move would. */
function focusOn(element: HTMLElement): void {
  act(() => {
    // eslint-disable-next-line no-param-reassign -- focusable, as the player's video is made
    element.tabIndex = -1;
    element.focus();
  });
}

describe("Space in the player, as YouTube's (the owner, 2026-10-27)", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  // Chrome pressed the browser's full-screen button a click had left focus on, and a cast's
  // receiver, its video with no browser controls, did nothing.
  it("plays and pauses wherever focus is in the player, and nowhere else", async () => {
    const stage = document.createElement("div");
    const video = videoAt(30);
    const controls = document.createElement("div");
    controls.setAttribute(playerControlsAttribute, "");
    markPlayersControls(controls, { current: video });
    const scrub = document.createElement("input");
    scrub.type = "range";
    const upNext = document.createElement("button");
    const outside = document.createElement("button");
    controls.append(scrub);
    stage.append(video, controls, upNext);
    document.body.append(stage, outside);
    const play = vi.spyOn(video, "play").mockResolvedValue();
    Object.defineProperty(video, "paused", { configurable: true, value: true });
    const mounted = await mount(withInputLayer(<PlayerOf video={video} />));
    for (const focused of [video, scrub]) {
      focusOn(focused);
      expect(pressSpace()).toEqual({ isDownTaken: true, isUpTaken: true });
    }
    act(() => {
      scrub.blur();
    });
    expect(pressSpace().isDownTaken).toBe(true);
    expect(play).toHaveBeenCalledTimes(3);
    expect(pressSpace(true).isDownTaken).toBe(true); // held down: once is enough
    expect(play).toHaveBeenCalledTimes(3);
    for (const focused of [upNext, outside]) {
      focusOn(focused);
      expect(pressSpace()).toEqual({ isDownTaken: false, isUpTaken: false });
    }
    expect(play).toHaveBeenCalledTimes(3);
    mounted.unmount();
  });

  it("leaves Space to the shown page over a player in an inert part of it, a playback readied to take over", async () => {
    const readied = document.createElement("div");
    readied.setAttribute("inert", "");
    const video = videoAt(30);
    readied.append(video);
    document.body.append(readied);
    const play = vi.spyOn(video, "play").mockResolvedValue();
    Object.defineProperty(video, "paused", { configurable: true, value: true });
    const mounted = await mount(withInputLayer(<PlayerOf video={video} />));
    expect(pressSpace().isDownTaken).toBe(false);
    expect(play).not.toHaveBeenCalled();
    mounted.unmount();
  });

  // D407 §5: Space on a computer presses the focused button, as OK does, and plays and pauses only
  // where nothing would be pressed.
  it("leaves Space on one of the player's own buttons to the button, which it presses", async () => {
    const stage = document.createElement("div");
    const video = videoAt(30);
    const controls = document.createElement("div");
    controls.setAttribute(playerControlsAttribute, "");
    markPlayersControls(controls, { current: video });
    const fullScreen = document.createElement("button");
    controls.append(fullScreen);
    stage.append(video, controls);
    document.body.append(stage);
    const play = vi.spyOn(video, "play").mockResolvedValue();
    Object.defineProperty(video, "paused", { configurable: true, value: true });
    const mounted = await mount(withInputLayer(<PlayerOf video={video} />));
    focusOn(fullScreen);
    expect(pressSpace()).toEqual({ isDownTaken: false, isUpTaken: false });
    expect(play).not.toHaveBeenCalled();
    focusOn(video);
    expect(pressSpace()).toEqual({ isDownTaken: true, isUpTaken: true });
    expect(play).toHaveBeenCalledOnce();
    mounted.unmount();
  });

  // 🔊's opener is a button by role (popover.tsx, button-by-role.tsx): Space presses it as a
  // <button>'s, and does not play.
  it("leaves Space on a button by role among the player's controls to the button", async () => {
    const stage = document.createElement("div");
    const video = videoAt(30);
    const controls = document.createElement("div");
    controls.setAttribute(playerControlsAttribute, "");
    markPlayersControls(controls, { current: video });
    const volume = document.createElement("div");
    volume.setAttribute("role", "button");
    controls.append(volume);
    stage.append(video, controls);
    document.body.append(stage);
    const play = vi.spyOn(video, "play").mockResolvedValue();
    Object.defineProperty(video, "paused", { configurable: true, value: true });
    const mounted = await mount(withInputLayer(<PlayerOf video={video} />));
    focusOn(volume);
    expect(pressSpace()).toEqual({ isDownTaken: false, isUpTaken: false });
    expect(play).not.toHaveBeenCalled();
    mounted.unmount();
  });

  // The cast remote's M (D548 §10), and F, the one key handler's whatever the target (D555 §8).
  it("mutes and unmutes at M, and puts the video's stage full screen at F, where focus is the player's, neither with Ctrl, Alt or Cmd", async () => {
    const stage = document.createElement("div");
    stage.className = "film-player__stage";
    const video = videoAt(30);
    const outside = document.createElement("button");
    stage.append(video);
    document.body.append(stage, outside);
    const requestFullscreen = vi.fn(() => Promise.resolve());
    Object.defineProperty(stage, "requestFullscreen", {
      configurable: true,
      value: requestFullscreen,
    });
    const mounted = await mount(withInputLayer(<PlayerOf video={video} />));
    const press = (key: string, extra: KeyboardEventInit = {}): boolean => {
      const down = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...extra });
      act(() => {
        (document.activeElement ?? document.body).dispatchEvent(down);
      });
      return down.defaultPrevented;
    };
    focusOn(video);
    expect(press("m")).toBe(true);
    expect(video.muted).toBe(true);
    expect(press("M")).toBe(true);
    expect(video.muted).toBe(false);
    for (const modifier of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      expect(press("m", modifier)).toBe(false);
      expect(press("f", modifier)).toBe(false);
    }
    expect(video.muted).toBe(false);
    expect(requestFullscreen).not.toHaveBeenCalled();
    expect(press("f")).toBe(true);
    expect(requestFullscreen).toHaveBeenCalledOnce();
    focusOn(outside);
    expect(press("m")).toBe(false);
    expect(press("f")).toBe(false);
    expect(video.muted).toBe(false);
    expect(requestFullscreen).toHaveBeenCalledOnce();
    mounted.unmount();
  });

  // A castee's picture is in no film's stage, and casting is never full screen (the owner,
  // 2026-11-26): F there is left to the page, as any key the player does not answer.
  it("leaves F to the page over a picture in no film's stage, as a castee's", async () => {
    const castee = document.createElement("div");
    const video = videoAt(30);
    castee.append(video);
    document.body.append(castee);
    const requestFullscreen = vi.fn(() => Promise.resolve());
    Object.defineProperty(castee, "requestFullscreen", {
      configurable: true,
      value: requestFullscreen,
    });
    const mounted = await mount(withInputLayer(<PlayerOf video={video} />));
    try {
      focusOn(video);
      const down = new KeyboardEvent("keydown", { key: "f", bubbles: true, cancelable: true });
      act(() => {
        video.dispatchEvent(down);
      });
      expect(down.defaultPrevented).toBe(false);
      expect(requestFullscreen).not.toHaveBeenCalled();
    } finally {
      mounted.unmount();
    }
  });

  // Chrome keeps focus on its own control a click pressed, inside the video, and presses it at
  // Space before the page hears the key: the full-screen button left full screen.
  it("takes focus back to the video after a press on it or its own controls", async () => {
    const video = videoAt(30);
    const outside = document.createElement("button");
    document.body.append(video, outside);
    video.tabIndex = -1;
    const mounted = await mount(withInputLayer(<PlayerOf video={video} />));
    focusOn(outside);
    vi.useFakeTimers();
    act(() => {
      video.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      vi.runAllTimers();
    });
    expect(document.activeElement).toBe(video);
    mounted.unmount();
    vi.useRealTimers();
  });
});

describe("the browser's media controls in the player (D268 §4)", () => {
  afterEach(() => {
    document.body.replaceChildren();
    Reflect.deleteProperty(navigator, "mediaSession");
    vi.restoreAllMocks();
  });

  // A Watch Together host's lock screen moved its own video by the player's own answer, never as
  // the player's control does: its play and pause are now the command the control and a remote's
  // key give, so the group follows them as it follows the control.
  it("plays and pauses the video by the play/pause command, heard as the media's", async () => {
    const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
    Object.defineProperty(navigator, "mediaSession", {
      configurable: true,
      value: {
        setActionHandler: (
          action: MediaSessionAction,
          handler: MediaSessionActionHandler | null,
        ) => {
          handlers.set(action, handler);
        },
      },
    });
    const video = videoAt(30);
    const pause = vi.spyOn(video, "pause").mockImplementation(() => undefined);
    const play = vi.spyOn(video, "play").mockResolvedValue();
    Object.defineProperty(video, "paused", { configurable: true, value: false });
    const heard: CommandDetail[] = [];
    const mounted = await mount(withInputLayer(<PlayerOf video={video} />));
    const stopHearing = onCommand(
      document,
      (detail) => {
        heard.push(detail);
      },
      { isCapture: true },
    );
    act(() => {
      handlers.get("pause")?.({ action: "pause" });
    });
    expect(pause).toHaveBeenCalledOnce();
    expect(personsMovesOf(video).heard("pause", monotonicMs())).toBe(true); // the group's, D630 §1
    act(() => {
      handlers.get("play")?.({ action: "play" }); // play while it plays asks nothing
    });
    expect(play).not.toHaveBeenCalled();
    Object.defineProperty(video, "paused", { configurable: true, value: true });
    act(() => {
      handlers.get("play")?.({ action: "play" });
    });
    expect(play).toHaveBeenCalledOnce();
    expect(personsMovesOf(video).heard("play", monotonicMs())).toBe(true); // the group's, D630 §1
    expect(heard.map((detail) => [detail.command, detail.source])).toEqual([
      ["playPause", "media"],
      ["playPause", "media"],
    ]);
    stopHearing();
    mounted.unmount();
    expect(handlers.get("play")).toBeNull();
    expect(handlers.get("pause")).toBeNull();
  });
});

describe("focus going back to the video after a press on its own controls", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("goes back after a click, and not once the player is gone (the web audit, 2026-12-02)", async () => {
    const video = videoAt(30);
    const focus = vi.spyOn(video, "focus");
    const mounted = await mount(withInputLayer(<PlayerOf video={video} />));
    vi.useFakeTimers();
    video.click();
    vi.advanceTimersByTime(0);
    expect(focus).toHaveBeenCalledOnce();
    video.click();
    mounted.unmount();
    vi.advanceTimersByTime(0);
    expect(focus).toHaveBeenCalledOnce();
  });

  // The player moved focus back, not the person's key: no ring (the owner, 2026-12-07).
  it("draws no ring on the video it gives focus back to, after a click or a change of full screen", async () => {
    const video = videoAt(30);
    video.tabIndex = -1;
    const mounted = await mount(withInputLayer(<PlayerOf video={video} />));
    focusOn(video);
    const focus = vi.spyOn(video, "focus");
    vi.useFakeTimers();
    video.click();
    vi.advanceTimersByTime(0);
    document.dispatchEvent(new Event("fullscreenchange"));
    vi.advanceTimersByTime(0);
    expect(focus.mock.calls).toEqual([
      [{ preventScroll: true, focusVisible: false }],
      [{ preventScroll: true, focusVisible: false }],
    ]);
    mounted.unmount();
  });
});

describe("the browser's media controls, the ControlSet's (R90, R45)", () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, "mediaSession");
    document.body.replaceChildren();
  });

  /** A Media Session whose setActionHandler is watched. */
  function watchedSession(): ReturnType<typeof vi.fn> {
    const setActionHandler = vi.fn();
    Object.defineProperty(navigator, "mediaSession", {
      configurable: true,
      value: { setActionHandler },
    });
    return setActionHandler;
  }

  /** The actions given a handler, in the order first given. */
  function offeredOf(setActionHandler: ReturnType<typeof vi.fn>): string[] {
    return [
      ...new Set(
        setActionHandler.mock.calls
          .filter(([, handler]) => handler !== null)
          .map(([action]) => String(action)),
      ),
    ].sort();
  }

  /** What answers the commands for video by rights, an episode between two others. */
  function EpisodePlayerOf(props: {
    readonly video: HTMLVideoElement;
    readonly rights: CommandRights;
  }): null {
    usePlayerCommands(props.video, { hasPrevious: true, hasNext: true }, props.rights);
    return null;
  }

  it("registers nothing for a guest without control", async () => {
    const setActionHandler = watchedSession();
    const none = { canPlayPause: false, canSeek: false, canNext: false };
    const mounted = await mount(
      withInputLayer(<EpisodePlayerOf video={videoAt(30)} rights={none} />),
    );
    mounted.unmount();
    expect(setActionHandler).not.toHaveBeenCalled();
  });

  it("registers play, pause, the seeks and the episodes either side for every right", async () => {
    const setActionHandler = watchedSession();
    const all = { canPlayPause: true, canSeek: true, canNext: true };
    const mounted = await mount(
      withInputLayer(<EpisodePlayerOf video={videoAt(30)} rights={all} />),
    );
    expect(offeredOf(setActionHandler)).toEqual([
      "nexttrack",
      "pause",
      "play",
      "previoustrack",
      "seekbackward",
      "seekforward",
    ]);
    mounted.unmount();
  });

  it("registers play and pause alone for a guest the host let only pause", async () => {
    const setActionHandler = watchedSession();
    const pauseOnly = { canPlayPause: true, canSeek: false, canNext: false };
    const mounted = await mount(
      withInputLayer(<EpisodePlayerOf video={videoAt(30)} rights={pauseOnly} />),
    );
    expect(offeredOf(setActionHandler)).toEqual(["pause", "play"]);
    mounted.unmount();
  });
});
