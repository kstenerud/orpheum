// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { drawPageCaption, type CaptionLook } from "./page-caption.ts";
import { simpleLineKey } from "./subtitle-styling.ts";
import { cueOf, playingVideoOnPage, recordAnimations, trackOf, fakeClock } from "./test-caption.ts";

let restoreAnimate: (() => void) | undefined;

afterEach(() => {
  restoreAnimate?.();
  restoreAnimate = undefined;
  vi.useRealTimers();
  document.body.replaceChildren();
});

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

describe("Simple has the browser move a line, kept to the video's time (D690, D699)", () => {
  it("stands a moving cue at its first point and gives the browser its move from there", () => {
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, moving);
    video.at(10);
    track.set([cueOf("across")]);
    expect(placeOfLineBeside(video)).toStrictEqual({ left: 100, top: 100 });
    expect(animations.started).toHaveLength(1);
    const [move] = animations.started;
    expect(move?.keyframes.map((keyframe) => [keyframe.offset, keyframe["transform"]])).toEqual([
      [0, "translate(0px, 0px) rotate(0deg) translate(0%, 0%)"],
      [1 / 3, "translate(0px, 0px) rotate(0deg) translate(0%, 0%)"],
      [1, "translate(400px, 200px) rotate(0deg) translate(0%, 0%)"],
    ]);
    expect(move?.options).toEqual({ duration: 3000, fill: "both", easing: "linear" });
    expect(move?.currentTime).toBe(0);
  });

  it("places a cue drawn part way through its move where it stands then, its move going on from there (D699 §1)", () => {
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, moving);
    video.at(12);
    track.set([cueOf("across")]);
    expect(placeOfLineBeside(video)).toStrictEqual({ left: 300, top: 200 });
    const [move] = animations.started;
    expect(move?.keyframes.at(-1)?.["transform"]).toBe(
      "translate(200px, 100px) rotate(0deg) translate(0%, 0%)",
    );
    expect(move?.currentTime).toBeCloseTo(2000, 6);
  });

  it("wakes no timer while a line only moves, nor places it again as it goes (D699 §4)", () => {
    vi.useFakeTimers(fakeClock);
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, moving);
    video.at(10);
    track.set([cueOf("across")]);
    // The one wait is for the line's end, at 14 s (D708 §2), none for its move.
    expect(vi.getTimerCount()).toBe(1);
    play(video, 3.5);
    expect(vi.getTimerCount()).toBe(1);
    expect(placeOfLineBeside(video)).toStrictEqual({ left: 100, top: 100 });
    expect(animations.started).toHaveLength(1);
    play(video, 0.5);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aims a moving cue's move at a seek while paused, leaving its place", () => {
    vi.useFakeTimers(fakeClock);
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, moving);
    video.setPaused(true);
    video.at(12);
    track.set([cueOf("across")]);
    expect(placeOfLineBeside(video).left).toBeCloseTo(300, 3);
    video.at(12.5);
    video.dispatchEvent(new Event("seeked"));
    const [move] = animations.started;
    expect(move?.currentTime).toBeCloseTo(2500, 6);
    expect(move?.playState).toBe("paused");
    expect(placeOfLineBeside(video).left).toBeCloseTo(300, 3);
    expect(vi.getTimerCount()).toBe(0);
  });
});
