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

/** The caption's first line beside video, at the foot. */
function lineBeside(video: HTMLVideoElement): HTMLElement | undefined {
  const line = video.nextElementSibling?.firstElementChild;
  return line instanceof HTMLElement ? line : undefined;
}

describe("Simple has the browser fade a line, kept to the video's time (D689, D699)", () => {
  it("gives the browser a fading cue's fade once, as it is drawn, aimed at the video's time", () => {
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, fadingAtFoot);
    video.at(10.25);
    track.set([cueOf("softly")]);
    expect(animations.started).toHaveLength(1);
    const [fade] = animations.started;
    expect(fade?.element).toBe(lineBeside(video));
    // Not seen at its start, wholly once faded in, until its fade-out, and not at all at its end.
    expect(fade?.keyframes).toEqual([
      { offset: 0, opacity: 0 },
      { offset: 0.25, opacity: 1 },
      { offset: 0.875, opacity: 1 },
      { offset: 1, opacity: 0 },
    ]);
    expect(fade?.options).toEqual({ duration: 4000, fill: "both", easing: "linear" });
    expect(fade?.currentTime).toBeCloseTo(250, 6);
    expect(fade?.playState).toBe("running");
    // Drawn as it stands beneath, too.
    expect(lineBeside(video)?.style.opacity).toBe("0.25");
  });

  it("wakes no timer while a line only fades, through its fades or between them (D699 §4)", () => {
    vi.useFakeTimers(fakeClock);
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, fadingAtFoot);
    video.at(10);
    track.set([cueOf("softly")]);
    // The one wait is for the line's end, at 14 s (D708 §2), none for its fades.
    expect(vi.getTimerCount()).toBe(1);
    play(video, 3.9);
    expect(vi.getTimerCount()).toBe(1);
    // Given once, never again as it plays.
    expect(animations.started).toHaveLength(1);
    play(video, 0.1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("draws a fading cue as its fade says at a seek while paused, and holds its animation there", () => {
    vi.useFakeTimers(fakeClock);
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, fadingAtFoot);
    video.setPaused(true);
    video.at(10.3);
    track.set([cueOf("softly")]);
    const [fade] = animations.started;
    expect(lineBeside(video)?.style.opacity).toBe("0.3");
    expect(fade?.currentTime).toBeCloseTo(300, 6);
    expect(fade?.playState).toBe("paused");
    expect(vi.getTimerCount()).toBe(0);
    video.at(13.75);
    video.dispatchEvent(new Event("seeked"));
    expect(lineBeside(video)?.style.opacity).toBe("0.5");
    expect(fade?.currentTime).toBeCloseTo(3750, 6);
    expect(fade?.playState).toBe("paused");
  });

  it("holds a line shown at an instant between two steps for the clock's next step (D691)", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    const track = trackOf();
    // Not shown until 0.22 s in, then wholly, at once.
    drawPageCaption(video, track, {
      className: "test-caption",
      simple: new Map([
        [
          simpleLineKey(400, "softly"),
          { kind: "drawn", at: undefined, shown: { from: 0.22, until: 4 } },
        ],
      ]),
    });
    video.at(10);
    track.set([cueOf("softly")]);
    // 10.23 s: due at 10.22 s, it waits for the step at 10.25 s.
    play(video, 0.23);
    expect(lineBeside(video)).toBeUndefined();
    play(video, 0.04);
    expect(lineBeside(video)?.textContent).toBe("softly");
  });
});
