// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { drawPageCaption, type CaptionLook } from "./page-caption.ts";
import { simpleLineKey, simpleLinesOf } from "./subtitle-styling.ts";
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

/** A script of one style, white lit and blue unlit, 20 high, and these events. */
const scriptOf = (...events: string[]): string =>
  [
    "[Script Info]",
    "PlayResX: 384",
    "PlayResY: 288",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour",
    "Style: Default,Arial,20,&H00FFFFFF,&H00FF0000,&H00000000,&H00000000",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
    "",
  ].join("\n");

/**
 * The sweep of each syllable Simple reads of a karaoke line, its text text, its words "Ve lo": the
 * first the empty one before its first tag.
 */
function sweepsOf(text: string): (number | undefined)[] {
  const track = scriptOf(`Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,${text}`);
  const line = simpleLinesOf(track).get(simpleLineKey(200, "Ve lo"));
  const karaoke = line?.kind === "drawn" ? line.look?.karaoke : undefined;
  return karaoke?.syllables.map((syllable) => syllable.sweepSeconds) ?? [];
}

describe("a karaoke syllable's sweep, read (D707 §3)", () => {
  it("sweeps a syllable of \\kf or \\K across its length", () => {
    expect(sweepsOf("{\\kf50}Ve {\\kf100}lo")).toEqual([undefined, 0.5, 1]);
    expect(sweepsOf("{\\K50}Ve {\\K100}lo")).toEqual([undefined, 0.5, 1]);
  });

  it("sweeps no syllable of \\k or \\ko, nor one of no length", () => {
    expect(sweepsOf("{\\k50}Ve {\\ko100}lo")).toEqual([undefined, undefined, undefined]);
    expect(sweepsOf("{\\kf0}Ve {\\kf100}lo")).toEqual([undefined, undefined, 1]);
  });
});

/** The test's cue of text, shown from startTime to endTime. */
function timedCueOf(text: string, startTime: number, endTime: number): ReturnType<typeof cueOf> {
  return { ...cueOf(text), startTime, endTime };
}

/** A karaoke line of two syllables, "Ve " lit at once at 0 s and "lo" swept over 1 s from 0.5 s. */
const sweeping: CaptionLook = {
  className: "test-caption",
  simple: new Map([
    [
      simpleLineKey(200, "Ve lo"),
      {
        kind: "drawn",
        at: undefined,
        shown: undefined,
        look: {
          colours: { text: "rgb(255 255 0)", outline: "rgb(0 0 0)" },
          karaoke: {
            lit: "rgb(255 255 0)",
            unlit: "rgb(0 0 255)",
            syllables: [
              { start: 0, at: 0 },
              { start: 3, at: 0.5, sweepSeconds: 1 },
            ],
            length: 5,
          },
        },
      },
    ],
  ]),
};

/** The window a swept syllable is shown lit through, beside video, and the lit copy in it. */
function sweepBeside(video: HTMLVideoElement): { window: HTMLElement; copy: HTMLElement } {
  const shown = video.nextElementSibling?.querySelector("[aria-hidden]");
  const copy = shown?.firstElementChild;
  if (!(shown instanceof HTMLElement) || !(copy instanceof HTMLElement)) {
    throw new Error("no sweep drawn");
  }
  return { window: shown, copy };
}

describe("a karaoke syllable swept on the page (D707 §3, §4)", () => {
  it("lays a lit copy of the syllable in a window that hides it from readers, and moves both by transform", () => {
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, sweeping);
    video.at(10.5);
    track.set([timedCueOf("Ve lo", 10, 12)]);
    const { window: shown, copy } = sweepBeside(video);
    expect(copy.textContent).toBe("lo");
    expect(copy.style.color).toBe("rgb(255 255 0)");
    expect(shown.style.overflow).toBe("hidden");
    expect(shown.parentElement?.textContent).toBe("lolo");
    // The owner, 2026-12-13: a line's last word "seems to grow and move into place". Its copy kept
    // the space at the line's end and was wider than its window, so the two moved by unlike amounts.
    expect(copy.style.width).toBe("100%");
    const of = (element: HTMLElement): unknown =>
      animations.started.find((one) => one.element === element)?.keyframes;
    expect(of(shown)).toEqual([
      { offset: 0, transform: "translateX(-100%)" },
      { offset: 1 / 3, transform: "translateX(-100%)" },
      { offset: 1, transform: "translateX(0%)" },
    ]);
    expect(of(copy)).toEqual([
      { offset: 0, transform: "translateX(100%)" },
      { offset: 1 / 3, transform: "translateX(100%)" },
      { offset: 1, transform: "translateX(0%)" },
    ]);
  });

  it("holds a syllable's sweep at its start until the video's time reaches the syllable", () => {
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, sweeping);
    video.at(10.2);
    track.set([timedCueOf("Ve lo", 10, 12)]);
    const { window: shown } = sweepBeside(video);
    const sweep = animations.started.find((one) => one.element === shown);
    // Run from its line's start, 0.2 s gone, its syllable 0.3 s away: held there by its keyframes.
    expect(sweep?.currentTime).toBeCloseTo(200);
    expect(sweep?.options.duration).toBeCloseTo(1500);
    expect(sweep?.keyframes[1]).toEqual({ offset: 1 / 3, transform: "translateX(-100%)" });
  });

  it("draws a sweep as it stands at each draw where the browser animates nothing, lit whole at its end", () => {
    vi.useFakeTimers(fakeClock);
    restoreAnimate = withoutAnimate();
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, sweeping);
    video.at(11);
    track.set([timedCueOf("Ve lo", 10, 12)]);
    const { window: shown, copy } = sweepBeside(video);
    expect(shown.style.transform).toBe("translateX(-50%)");
    expect(copy.style.transform).toBe("translateX(50%)");
    expect(shown.parentElement?.style.color).toBe("rgb(0 0 255)");
    video.at(11.6);
    video.dispatchEvent(new Event("seeked"));
    expect(shown.style.transform).toBe("translateX(0%)");
    expect(copy.style.transform).toBe("translateX(0%)");
    expect(shown.parentElement?.style.color).toBe("rgb(255 255 0)");
  });
});
