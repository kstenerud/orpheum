// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { drawPageCaption, type CaptionLook } from "./page-caption.ts";
import { simpleLineKey } from "./subtitle-styling.ts";

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

/** A video on the page whose time and pause the test sets, as playing moves them. */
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

/** The test's caption drawn Simple: one line at the foot, fading in for 1 s and out for half. */
const fadingAtFoot: CaptionLook = {
  className: "test-caption",
  simple: new Map([
    [
      simpleLineKey(400, "softly"),
      {
        kind: "drawn",
        at: undefined,
        shown: undefined,
        fade: { before: 0, between: 1, after: 0, inFrom: 0, inUntil: 1, outFrom: 3.5, outUntil: 4 },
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

/** How much the caption's first line beside video is seen, as its style says. */
function seenOfLineBeside(video: HTMLVideoElement): number {
  const line = video.nextElementSibling?.firstElementChild;
  return line instanceof HTMLElement ? Number(line.style.opacity) : Number.NaN;
}

describe("Simple fades a line in steps of a tenth of a second (D689)", () => {
  it("draws a fading cue not seen at its start, more at each step, wholly once faded in", () => {
    vi.useFakeTimers();
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, fadingAtFoot);
    video.at(10);
    track.set([cueOf("softly")]);
    expect(seenOfLineBeside(video)).toBe(0);
    play(video, 0.05);
    // Between two steps it stays as the last step drew it.
    expect(seenOfLineBeside(video)).toBe(0);
    play(video, 0.06);
    expect(seenOfLineBeside(video)).toBeCloseTo(0.1, 1);
    play(video, 0.4);
    expect(seenOfLineBeside(video)).toBeCloseTo(0.5, 1);
    play(video, 0.6);
    expect(seenOfLineBeside(video)).toBe(1);
  });

  it("runs no timer between a line's fades, and fades it out to its end", () => {
    vi.useFakeTimers();
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, fadingAtFoot);
    video.at(11.5);
    track.set([cueOf("softly")]);
    expect(seenOfLineBeside(video)).toBe(1);
    // One timer, to the fade-out's start, not one each step.
    expect(vi.getTimerCount()).toBe(1);
    play(video, 1.9);
    expect(vi.getTimerCount()).toBe(1);
    expect(seenOfLineBeside(video)).toBe(1);
    // 13.75 s: the step at 13.7 s drew it, two fifths of its half second's fade-out gone.
    play(video, 0.35);
    expect(seenOfLineBeside(video)).toBeCloseTo(0.6, 2);
  });

  it("draws a fading cue as its fade says at a seek while paused, and steps no further", () => {
    vi.useFakeTimers();
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, fadingAtFoot);
    video.setPaused(true);
    video.at(10.3);
    track.set([cueOf("softly")]);
    expect(seenOfLineBeside(video)).toBeCloseTo(0.3, 2);
    expect(vi.getTimerCount()).toBe(0);
    video.at(13.75);
    video.dispatchEvent(new Event("seeked"));
    expect(seenOfLineBeside(video)).toBeCloseTo(0.5, 2);
  });

  it("holds a change due between two steps for the clock's next step (D691)", () => {
    vi.useFakeTimers();
    const video = playingVideoOnPage();
    const track = trackOf();
    // Not seen until a quarter of a second in, then wholly, at once.
    const fade = {
      before: 0,
      between: 1,
      after: 1,
      inFrom: 0.25,
      inUntil: 0.25,
      outFrom: 4,
      outUntil: 4,
    };
    drawPageCaption(video, track, {
      className: "test-caption",
      simple: new Map([
        [simpleLineKey(400, "softly"), { kind: "drawn", at: undefined, shown: undefined, fade }],
      ]),
    });
    video.at(10);
    track.set([cueOf("softly")]);
    // 10.28 s: due at 10.25 s, it waits for the step at 10.3 s.
    play(video, 0.28);
    expect(seenOfLineBeside(video)).toBe(0);
    play(video, 0.04);
    expect(seenOfLineBeside(video)).toBe(1);
  });
});
