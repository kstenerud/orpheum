// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { drawPageCaption, type CaptionLook } from "./page-caption.ts";
import { simpleLineKey } from "./subtitle-styling.ts";

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

/** A video on the page, its box and picture 1000 by 500, whose time and pause the test sets. */
function playingVideoOnPage(): HTMLVideoElement & {
  at: (seconds: number) => void;
  setPaused: (isPaused: boolean) => void;
} {
  const video = document.createElement("video");
  document.body.append(video);
  let currentTime = 0;
  let isPaused = false;
  Object.defineProperties(video, {
    currentTime: { get: () => currentTime },
    paused: { get: () => isPaused },
    playbackRate: { get: () => 1 },
    clientWidth: { value: 1000 },
    clientHeight: { value: 500 },
    videoWidth: { value: 1000 },
    videoHeight: { value: 500 },
  });
  return Object.assign(video, {
    at: (seconds: number) => {
      currentTime = seconds;
    },
    setPaused: (is: boolean) => {
      isPaused = is;
    },
  });
}

/** A hidden text track whose active cues the test sets, telling each change as the browser does. */
function trackOf(): EventTarget & { activeCues: object[] | null; set: (cues: object[]) => void } {
  const track = Object.assign(new EventTarget(), {
    activeCues: null as object[] | null,
    set: (cues: object[]) => {
      track.activeCues = cues;
      track.dispatchEvent(new Event("cuechange"));
    },
  });
  return track;
}

/** A cue 4 s long from 10 s, as a <track> loads it. */
function cueOf(text: string): object {
  return {
    getCueAsHTML: () => {
      const parts = document.createDocumentFragment();
      parts.append(text);
      return parts;
    },
    text,
    startTime: 10,
    endTime: 14,
  };
}

/**
 * The test's caption drawn Simple: one line, its top left at a tenth of the picture's width and a
 * fifth of its height, moving to half and three fifths from 1 s to 3 s of its time.
 */
const moving: CaptionLook = {
  className: "test-caption",
  simple: new Map([
    [
      simpleLineKey(400, "across"),
      {
        kind: "drawn",
        at: { x: 0.1, y: 0.2, alignment: 7, move: { x: 0.5, y: 0.6, from: 1, until: 3 } },
        shown: undefined,
      },
    ],
  ]),
};

/** Plays video for seconds of its own time, the timers moving with it. */
function play(video: ReturnType<typeof playingVideoOnPage>, seconds: number): void {
  const step = 0.01;
  for (let played = 0; played < seconds - step / 2; played += step) {
    video.at(Math.round((video.currentTime + step) * 1000) / 1000);
    vi.advanceTimersByTime(step * 1000);
  }
}

/** Where the placed line beside video stands, in px of the page from its left and top. */
function placeOfLineBeside(video: HTMLVideoElement): { left: number; top: number } {
  const line = video.parentElement?.querySelector<HTMLElement>(".test-caption--placed");
  return {
    left: Number.parseFloat(line?.style.left ?? ""),
    top: Number.parseFloat(line?.style.top ?? ""),
  };
}

describe("Simple moves a line in jumps a tenth of a second apart (D690)", () => {
  it("stands a moving cue at its first point until its move, running one timer to its start", () => {
    vi.useFakeTimers();
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, moving);
    video.at(10);
    track.set([cueOf("across")]);
    expect(placeOfLineBeside(video)).toStrictEqual({ left: 100, top: 100 });
    expect(vi.getTimerCount()).toBe(1);
    play(video, 0.9);
    expect(placeOfLineBeside(video)).toStrictEqual({ left: 100, top: 100 });
    expect(vi.getTimerCount()).toBe(1);
  });

  it("jumps it to where it stands at each step, leaves it between steps, and at its end after", () => {
    vi.useFakeTimers();
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, moving);
    video.at(11);
    track.set([cueOf("across")]);
    // 11.55 s: the step at 11.5 s put it a quarter of the way.
    play(video, 0.55);
    expect(placeOfLineBeside(video).left).toBeCloseTo(200, 3);
    expect(placeOfLineBeside(video).top).toBeCloseTo(150, 3);
    play(video, 0.5);
    expect(placeOfLineBeside(video).left).toBeCloseTo(300, 3);
    play(video, 1.5);
    expect(placeOfLineBeside(video).left).toBeCloseTo(500, 3);
    expect(placeOfLineBeside(video).top).toBeCloseTo(300, 3);
    // Arrived, with only the cue's end left to wait for, it runs no timer.
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stands a moving cue where its move has it at a seek while paused", () => {
    vi.useFakeTimers();
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, moving);
    video.setPaused(true);
    video.at(12);
    track.set([cueOf("across")]);
    expect(placeOfLineBeside(video).left).toBeCloseTo(300, 3);
    video.at(12.5);
    video.dispatchEvent(new Event("seeked"));
    expect(placeOfLineBeside(video).left).toBeCloseTo(400, 3);
    expect(vi.getTimerCount()).toBe(0);
  });
});
