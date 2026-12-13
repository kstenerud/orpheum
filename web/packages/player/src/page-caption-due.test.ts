// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { lineAnimationsOf } from "./line-animation.ts";
import { drawPageCaption } from "./page-caption.ts";
import { cueOf, playingVideoOnPage, recordAnimations, trackOf, fakeClock } from "./test-caption.ts";

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

/** A cue of words from startTime to endTime, as a <track> loads it. */
function cueFrom(text: string, startTime: number, endTime: number): object {
  return { ...cueOf(text), startTime, endTime };
}

/** The words of the caption drawn beside video; "" while it is hidden. */
function captionWords(video: HTMLVideoElement): string {
  const caption = video.nextElementSibling;
  return caption instanceof HTMLElement && caption.hidden === false ? caption.textContent : "";
}

/**
 * Plays video from its time for ms of the page's clock, a ms at a time, its currentTime going on only
 * every everyMs, standing between, as a Chromecast's does (D706 §5); the words drawn at each ms.
 */
function playInJumps(
  video: ReturnType<typeof playingVideoOnPage>,
  ms: number,
  everyMs: number,
): string[] {
  const from = video.currentTime;
  const seen: string[] = [];
  for (let at = 1; at <= ms; at += 1) {
    vi.advanceTimersByTime(1);
    if (at % everyMs === 0) {
      video.at(from + at / 1000);
    }
    seen.push(captionWords(video));
  }
  return seen;
}

describe("the caption reads its track's cues at its own steady time (D708)", () => {
  it("draws a cue shorter than the time between two readings of currentTime", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    video.at(9.9);
    // 100 ms, from 10 s: between the readings at 9.9 s and 10.13 s.
    const track = trackOf([cueFrom("Quick", 10, 10.1)]);
    drawPageCaption(video, track, { className: "test-caption" });
    const seen = playInJumps(video, 460, 230);
    expect(seen[149]).toBe("Quick");
    expect(seen.filter((words) => words === "Quick").length).toBeGreaterThanOrEqual(90);
    expect(seen.at(-1)).toBe("");
  });

  it("draws a cue after a gap at its time, though no cuechange tells of it", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    video.at(10.5);
    const track = trackOf([cueFrom("First", 10, 11), cueFrom("Later", 13, 14)]);
    const cueChanges = vi.fn();
    track.addEventListener("cuechange", cueChanges);
    drawPageCaption(video, track, { className: "test-caption" });
    expect(captionWords(video)).toBe("First");
    const seen = playInJumps(video, 2600, 10);
    expect(seen.at(-1)).toBe("Later");
    expect(seen[2549]).toBe("Later");
    expect(cueChanges).not.toHaveBeenCalled();
  });

  it("waits for a cue's start while none is shown", () => {
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    video.at(11.5);
    const track = trackOf([cueFrom("First", 10, 11), cueFrom("Later", 13, 14)]);
    drawPageCaption(video, track, { className: "test-caption" });
    expect(captionWords(video)).toBe("");
    expect(vi.getTimerCount()).toBe(1);
    const seen = playInJumps(video, 1510, 10);
    // Nothing until 13 s, 1.5 s on, then the cue at its start.
    expect(seen[1497]).toBe("");
    expect(seen.at(-1)).toBe("Later");
  });

  it("aims a line's animation at its own start while the video's time is still before it", () => {
    const animations = recordAnimations();
    try {
      const video = playingVideoOnPage();
      const element = document.createElement("div");
      document.body.append(element);
      lineAnimationsOf(video, () => 9).start(element, 10, {
        property: "opacity",
        keyframes: [{ opacity: 0 }, { opacity: 1 }],
        durationMs: 1000,
      });
      expect(animations.started[0]?.currentTime).toBe(0);
    } finally {
      animations.restore();
    }
  });
});
