// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { drawPageCaption, type CaptionLook } from "./page-caption.ts";
import { nthLineKey, simpleLineKey, type SimpleLine } from "./subtitle-styling.ts";
import {
  cueOf,
  playingVideoOnPage,
  recordAnimations,
  trackOf,
  withoutAnimate,
  fakeClock,
} from "./test-caption.ts";

let restoreAnimate: (() => void) | undefined;

afterEach(() => {
  restoreAnimate?.();
  restoreAnimate = undefined;
  vi.useRealTimers();
  document.body.replaceChildren();
});

/** A fade in over the first second of a 4 s line, and out over its last half. */
const fade = { before: 0, between: 1, after: 0, inFrom: 0, inUntil: 1, outFrom: 3.5, outUntil: 4 };

/** The test's caption drawn Simple, its lines of these words drawn so. */
function lookOf(lines: Record<string, SimpleLine>): CaptionLook {
  return {
    className: "test-caption",
    simple: new Map(
      Object.entries(lines).map(([words, line]) => [simpleLineKey(400, words), line]),
    ),
  };
}

/** The test's caption: one line at the foot that fades. */
const fadingAtFoot = lookOf({
  softly: { kind: "drawn", at: undefined, shown: undefined, fade },
});

/** Draws the fading line at 11.2 s of a playing video, recording what the browser is given. */
function drawnFading(): {
  video: ReturnType<typeof playingVideoOnPage>;
  track: ReturnType<typeof trackOf>;
  animations: ReturnType<typeof recordAnimations>;
  caption: ReturnType<typeof drawPageCaption>;
} {
  const animations = recordAnimations();
  restoreAnimate = animations.restore;
  const video = playingVideoOnPage();
  const track = trackOf();
  const caption = drawPageCaption(video, track, fadingAtFoot);
  video.at(11.2);
  track.set([cueOf("softly")]);
  return { video, track, animations, caption };
}

describe("a line's animations kept to the video's time (D699 §2)", () => {
  it("aims a line's animation at the video's time as it is drawn, and again after a seek", () => {
    const { video, animations } = drawnFading();
    const [animation] = animations.started;
    expect(animation?.currentTime).toBeCloseTo(1200, 6);
    video.at(13.6);
    video.dispatchEvent(new Event("seeked"));
    expect(animation?.currentTime).toBeCloseTo(3600, 6);
    // Back at its line's start, it stands at its own.
    video.at(10);
    video.dispatchEvent(new Event("seeked"));
    expect(animation?.currentTime).toBe(0);
  });

  it("runs it at the video's rate, following a change of rate", () => {
    const { video, animations } = drawnFading();
    const [animation] = animations.started;
    expect(animation?.playbackRate).toBe(1);
    video.playbackRate = 2;
    video.at(11.5);
    video.dispatchEvent(new Event("ratechange"));
    expect(animation?.playbackRate).toBe(2);
    expect(animation?.currentTime).toBeCloseTo(1500, 6);
  });

  it("holds it while the video is paused or waits for data, and runs it again as the video plays", () => {
    const { video, animations } = drawnFading();
    const [animation] = animations.started;
    expect(animation?.playState).toBe("running");
    video.setPaused(true);
    video.dispatchEvent(new Event("pause"));
    expect(animation?.playState).toBe("paused");
    video.setPaused(false);
    video.dispatchEvent(new Event("play"));
    video.dispatchEvent(new Event("playing"));
    expect(animation?.playState).toBe("running");
    video.setReadyState(2);
    video.at(11.9);
    video.dispatchEvent(new Event("waiting"));
    expect(animation?.playState).toBe("paused");
    expect(animation?.currentTime).toBeCloseTo(1900, 6);
    video.setReadyState(4);
    video.dispatchEvent(new Event("playing"));
    expect(animation?.playState).toBe("running");
  });

  it("cancels a line's animations as the line goes, and when the caption is removed", () => {
    const { track, animations, caption } = drawnFading();
    const [first] = animations.started;
    track.set([]);
    expect(first?.playState).toBe("idle");
    track.set([cueOf("softly")]);
    const [, second] = animations.started;
    expect(second?.playState).toBe("running");
    caption.remove();
    expect(second?.playState).toBe("idle");
  });
});

describe("a line still shown, kept as it is however often the caption is drawn", () => {
  it("keeps the first line's element and animation, untouched, as a second cue arrives", () => {
    const { video, track, animations } = drawnFading();
    const [softly] = track.activeCues ?? [];
    const line = video.nextElementSibling?.firstElementChild;
    const [animation] = animations.started;
    if (animation === undefined || softly === undefined) {
      throw new Error("the fading line was not drawn");
    }
    // The browser has run the animation on past where the video's time stands.
    animation.currentTime = 1250;
    video.at(11.5);
    track.set([softly, cueOf("loudly")]);
    expect(video.nextElementSibling?.firstElementChild).toBe(line);
    expect(video.nextElementSibling?.textContent).toBe("softlyloudly");
    expect(animations.started).toHaveLength(1);
    expect(animation.playState).toBe("running");
    expect(animation.currentTime).toBe(1250);
    // A seek is where the video's time is the truth again.
    video.dispatchEvent(new Event("seeked"));
    expect(animation.currentTime).toBeCloseTo(1500, 6);
  });

  it("leaves a moving line's element, place and move as they are as a placed line comes and goes", () => {
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    const at = { x: 0.1, y: 0.2, alignment: 7, move: { x: 0.5, y: 0.6, from: 1, until: 3 } };
    const still = { x: 0.8, y: 0.8, alignment: 7 };
    const look = lookOf({
      across: { kind: "drawn", at, shown: undefined },
      sign: { kind: "drawn", at: still, shown: undefined },
    });
    drawPageCaption(video, track, look);
    video.at(11);
    const across = cueOf("across");
    track.set([across]);
    const placed = (): HTMLElement[] => [
      ...(video.parentElement?.querySelectorAll<HTMLElement>(".test-caption--placed") ?? []),
    ];
    const [line] = placed();
    const [move] = animations.started;
    const left = line?.style.left;
    video.at(12);
    track.set([across, cueOf("sign")]);
    track.set([across]);
    expect(placed()).toEqual([line]);
    expect(line?.style.left).toBe(left);
    expect(animations.started).toHaveLength(1);
    expect(move?.playState).toBe("running");
    expect(move?.currentTime).toBeCloseTo(1000, 6);
  });

  it("ends the animation of a line that goes, and keeps the one that stays", () => {
    vi.useFakeTimers(fakeClock);
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const softly = cueOf("softly");
    // Another cue of the same words and length a second later, which fades as the first does: the
    // second of them on the track, due after the first ends.
    const other = { ...cueOf("softly"), startTime: 11, endTime: 15 };
    const track = trackOf([softly, other]);
    const key = simpleLineKey(400, "softly");
    const line: SimpleLine = { kind: "drawn", at: undefined, shown: undefined, fade };
    drawPageCaption(video, track, {
      className: "test-caption",
      simple: new Map([
        [key, line],
        [nthLineKey(key, 1), line],
      ]),
    });
    video.at(11.2);
    track.set([softly]);
    track.set([softly, other]);
    const [first, second] = animations.started;
    expect(second?.playState).toBe("running");
    video.at(14.1);
    vi.advanceTimersByTime(2900);
    track.set([other]);
    expect(first?.playState).toBe("idle");
    expect(second?.playState).toBe("running");
    expect(video.nextElementSibling?.children).toHaveLength(1);
  });

  it("does not aim a running animation again as the timer wakes for another line", () => {
    vi.useFakeTimers(fakeClock);
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    const look = lookOf({
      softly: { kind: "drawn", at: undefined, shown: undefined, fade },
      blink: { kind: "drawn", at: undefined, shown: { from: 1, until: 3 } },
    });
    drawPageCaption(video, track, look);
    video.at(10.2);
    track.set([cueOf("softly"), cueOf("blink")]);
    const [animation] = animations.started;
    expect(animation?.currentTime).toBeCloseTo(200, 6);
    video.at(11.05);
    vi.advanceTimersByTime(1000);
    expect(video.nextElementSibling?.textContent).toBe("softlyblink");
    expect(animations.started).toHaveLength(1);
    expect(animation?.playState).toBe("running");
    expect(animation?.currentTime).toBeCloseTo(200, 6);
  });
});

describe("a line's move and turn given to the browser as one transform (D699 §1)", () => {
  it("moves and turns a placed line about its \\org, the move inside the turn", () => {
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    const turn = {
      degrees: 0,
      pivot: { x: 0.5, y: 0.5 },
      turnings: [{ degrees: 90, from: 0, until: 2, acceleration: 1 }],
    };
    const at = { x: 0.1, y: 0.2, alignment: 7, move: { x: 0.5, y: 0.6, from: 1, until: 3 } };
    drawPageCaption(video, track, lookOf({ round: { kind: "drawn", at, shown: undefined, turn } }));
    video.at(10);
    track.set([cueOf("round")]);
    expect(animations.started).toHaveLength(1);
    const [animation] = animations.started;
    expect(animation?.keyframes.map((keyframe) => keyframe["transform"])).toEqual([
      "rotate(0deg) translate(0px, 0px) translate(0%, 0%)",
      "rotate(-45deg) translate(0px, 0px) translate(0%, 0%)",
      "rotate(-90deg) translate(200px, 100px) translate(0%, 0%)",
      "rotate(-90deg) translate(400px, 200px) translate(0%, 0%)",
    ]);
    // It turns about the pivot: the picture's middle, from the line's point at its top left.
    const line = animation?.element;
    expect(line instanceof HTMLElement ? line.style.transformOrigin : "").toBe("400px 150px");
  });

  it("turns a line at the foot over its time about its bottom's middle", () => {
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    const turn = {
      degrees: 10,
      pivot: undefined,
      turnings: [{ degrees: 90, from: 0, until: 1, acceleration: 1 }],
    };
    drawPageCaption(
      video,
      track,
      lookOf({ round: { kind: "drawn", at: undefined, shown: undefined, turn } }),
    );
    video.at(10.5);
    track.set([cueOf("round")]);
    const [animation] = animations.started;
    expect(animation?.keyframes).toEqual([
      { offset: 0, transform: "rotate(-10deg)" },
      { offset: 1, transform: "rotate(-90deg)" },
    ]);
    expect(animation?.currentTime).toBeCloseTo(500, 6);
    const line = animation?.element;
    expect(line instanceof HTMLElement ? line.style.transform : "").toBe("rotate(-50deg)");
  });
});

describe("a line drawn where the browser animates nothing (D699 §6)", () => {
  it("draws a fading line as it stands at each draw, still between, waking no timer for it", () => {
    vi.useFakeTimers(fakeClock);
    restoreAnimate = withoutAnimate();
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, fadingAtFoot);
    video.at(10.3);
    track.set([cueOf("softly")]);
    const line = video.nextElementSibling?.firstElementChild;
    const opacity = (): string => (line instanceof HTMLElement ? line.style.opacity : "");
    expect(opacity()).toBe("0.3");
    // The one wait is for the line's end, at 14 s (D708 §2), none for its fade.
    expect(vi.getTimerCount()).toBe(1);
    video.at(10.6);
    vi.advanceTimersByTime(300);
    expect(opacity()).toBe("0.3");
    video.at(13.75);
    video.dispatchEvent(new Event("seeked"));
    expect(opacity()).toBe("0.5");
  });

  it("places a moving line where it stands at each draw", () => {
    restoreAnimate = withoutAnimate();
    const video = playingVideoOnPage();
    const track = trackOf();
    const at = { x: 0.1, y: 0.2, alignment: 7, move: { x: 0.5, y: 0.6, from: 1, until: 3 } };
    drawPageCaption(video, track, lookOf({ across: { kind: "drawn", at, shown: undefined } }));
    video.setPaused(true);
    video.at(12);
    track.set([cueOf("across")]);
    const line = video.parentElement?.querySelector<HTMLElement>(".test-caption--placed");
    expect(Number.parseFloat(line?.style.left ?? "")).toBeCloseTo(300, 3);
    video.at(12.5);
    video.dispatchEvent(new Event("seeked"));
    expect(Number.parseFloat(line?.style.left ?? "")).toBeCloseTo(400, 3);
  });
});
