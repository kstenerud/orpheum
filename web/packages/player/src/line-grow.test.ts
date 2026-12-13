// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { growChangeOf, lineGrowOf, type LineGrow } from "./line-grow.ts";
import { drawPageCaption, type CaptionLook } from "./page-caption.ts";
import { simpleLineOfCue } from "./simple-cue.ts";
import { simpleLineKey, simpleLinesOf, type SimpleLine } from "./subtitle-styling.ts";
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

/** A script whose frame is 384 by 288, of one white style 20 high, and these events. */
const scriptOf = (...events: string[]): string =>
  [
    "[Script Info]",
    "PlayResX: 384",
    "PlayResY: 288",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour",
    "Style: Default,Arial,20,&H00FFFFFF,&H000000FF,&H00000000,&H00000000",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
    "",
  ].join("\n");

/** How Simple reads a line of words, 2 s long from 1 s, its text text: its growth. */
function growOf(text: string, words: string): LineGrow | undefined {
  const track = scriptOf(`Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,${text}`);
  const line = simpleLinesOf(track).get(simpleLineKey(200, words));
  return line?.kind === "drawn" ? line.grow : undefined;
}

describe("a line's size over its time, read (D707 §1)", () => {
  it("reads a \\t of \\fs as a scale from the line's size to the one it names, over its times", () => {
    expect(growOf("{\\t(0,1000,\\fs40)}grows", "grows")).toEqual({
      from: 0,
      until: 1,
      acceleration: 1,
      scale: 2,
    });
  });

  it("runs a \\t with no times the line's whole length, at its accel", () => {
    expect(growOf("{\\t(2,\\fs10)}shrinks", "shrinks")).toEqual({
      from: 0,
      until: 2,
      acceleration: 2,
      scale: 0.5,
    });
  });

  it("starts from the size the tags before the words give, not the style's", () => {
    expect(growOf("{\\fs10\\t(500,1500,\\fs30)}grows", "grows")).toEqual({
      from: 0.5,
      until: 1.5,
      acceleration: 1,
      scale: 3,
    });
  });

  it("reads no growth from a \\t that keeps the size, from two that change it, or from one inside the words", () => {
    expect(growOf("{\\t(0,500,\\fs20)}same", "same")).toBeUndefined();
    expect(growOf("{\\t(0,500,\\fs30)\\t(500,1000,\\fs40)}twice", "twice")).toBeUndefined();
    expect(growOf("late {\\t(0,500,\\fs30)}words", "late words")).toBeUndefined();
    expect(lineGrowOf("{\\t(0,500,\\fs30)}unsized", undefined, 1)).toBeUndefined();
  });

  it("joins no line that grows into a run of the same words (D704 §1)", () => {
    const sign = "{\\pos(96,72)\\t(0,10,\\fs40)}sign";
    const track = scriptOf(
      `Dialogue: 0,0:00:01.00,0:00:01.04,Default,,0,0,0,,${sign}`,
      `Dialogue: 0,0:00:01.04,0:00:01.08,Default,,0,0,0,,${sign}`,
    );
    const cues = [1, 1.04].map((startTime) => ({
      ...cueOf("sign"),
      startTime,
      endTime: startTime + 0.04,
    }));
    const drawn = simpleLineOfCue(cues[0] ?? {}, simpleLinesOf(track), cues)?.drawn;
    expect(drawn?.kind === "drawn" ? drawn.at?.run : "none").toBeUndefined();
  });
});

describe("a line's size over its time, as the browser animates it (D707 §1)", () => {
  it("scales from 1 at the line's start, held until its \\t starts, to its scale at its end", () => {
    expect(growChangeOf({ from: 0.5, until: 1, acceleration: 1, scale: 2 })).toEqual({
      property: "transform",
      keyframes: [
        { offset: 0, transform: "scale(1)" },
        { offset: 0.5, transform: "scale(1)" },
        { offset: 1, transform: "scale(2)" },
      ],
      durationMs: 1000,
    });
  });

  it("paces an accelerated \\t by points along it", () => {
    const change = growChangeOf({ from: 0, until: 1, acceleration: 2, scale: 2 });
    expect(change?.keyframes).toContainEqual({ offset: 0.5, transform: "scale(1.25)" });
  });
});

/** The test's caption drawn Simple, its lines of these words drawn so. */
function lookOf(lines: Record<string, SimpleLine>): CaptionLook {
  return {
    className: "test-caption",
    simple: new Map(
      Object.entries(lines).map(([words, line]) => [simpleLineKey(400, words), line]),
    ),
  };
}

/** Twice as large over the first second of its line. */
const grow = { from: 0, until: 1, acceleration: 1, scale: 2 };

describe("a growing line on the page (D707 §1, §4)", () => {
  it("scales its words in an element of their own about its alignment's point, never by font-size", () => {
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(
      video,
      track,
      lookOf({
        grows: { kind: "drawn", at: undefined, shown: undefined, grow },
        placed: { kind: "drawn", at: { x: 0.1, y: 0.2, alignment: 7 }, shown: undefined, grow },
      }),
    );
    video.at(10.5);
    track.set([cueOf("grows"), cueOf("placed")]);
    const scaled = animations.started.filter((one) =>
      one.keyframes.some((frame) => frame["transform"] === "scale(2)"),
    );
    expect(scaled).toHaveLength(2);
    const [atFoot, atPlace] = scaled.map((one) => one.element);
    expect(atFoot?.textContent).toBe("grows");
    expect(atFoot instanceof HTMLElement ? atFoot.style.transformOrigin : "").toBe("50% 100%");
    expect(atPlace instanceof HTMLElement ? atPlace.style.transformOrigin : "").toBe("0% 0%");
    const words = atFoot?.parentElement;
    expect(words?.style.fontSize).toBe("");
    expect(words?.style.transform).toBe("");
    expect(scaled[0]?.currentTime).toBeCloseTo(500, 6);
  });

  it("draws a growing line at its size at each draw where the browser animates nothing", () => {
    vi.useFakeTimers(fakeClock);
    restoreAnimate = withoutAnimate();
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(
      video,
      track,
      lookOf({ grows: { kind: "drawn", at: undefined, shown: undefined, grow } }),
    );
    video.at(10.5);
    track.set([cueOf("grows")]);
    const scaled = video.nextElementSibling?.firstElementChild?.firstElementChild;
    const transform = (): string => (scaled instanceof HTMLElement ? scaled.style.transform : "");
    expect(transform()).toBe("scale(1.5)");
    video.at(12);
    video.dispatchEvent(new Event("seeked"));
    expect(transform()).toBe("scale(2)");
  });
});
