// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  drawFadesAt,
  fadeChangeOf,
  lineFadeOf,
  seenAt,
  transformFadeOf,
  type LineFade,
} from "./line-fade.ts";
import { simpleLineKey, simpleLinesOf } from "./subtitle-styling.ts";

/** A line 4 s long that fades in over its first second and out over its last half. */
const inAndOut: LineFade = {
  before: 0,
  between: 1,
  after: 0,
  inFrom: 0,
  inUntil: 1,
  outFrom: 3.5,
  outUntil: 4,
};

describe("a line's fade, read from its tag (D689)", () => {
  it("reads a fad's lengths as a fade in from the line's start and out to its end", () => {
    expect(lineFadeOf("fad(1000,500)", 4)).toStrictEqual(inAndOut);
  });

  it("reads a fade's alphas and times", () => {
    expect(lineFadeOf("fade(255,0,51,100,600,2000,3000)", 4)).toStrictEqual({
      before: 0,
      between: 1,
      after: 0.8,
      inFrom: 0.1,
      inUntil: 0.6,
      outFrom: 2,
      outUntil: 3,
    });
  });

  it("gives no fade for a fad of no length, or a tag that is none", () => {
    expect(lineFadeOf("fad(0,0)", 4)).toBeUndefined();
    expect(lineFadeOf("frz90", 4)).toBeUndefined();
  });
});

describe("how much of a fading line is seen (D689)", () => {
  it("rises through its fade-in, holds between, falls through its fade-out", () => {
    expect(seenAt(inAndOut, 0)).toBe(0);
    expect(seenAt(inAndOut, 0.25)).toBe(0.25);
    expect(seenAt(inAndOut, 1)).toBe(1);
    expect(seenAt(inAndOut, 3)).toBe(1);
    expect(seenAt(inAndOut, 3.75)).toBe(0.5);
    expect(seenAt(inAndOut, 4)).toBe(0);
  });

  it("steps at a fade of no length", () => {
    const noFadeOut = { ...inAndOut, outFrom: 4, outUntil: 4 };
    expect(seenAt(noFadeOut, 3.99)).toBe(1);
    expect(seenAt(noFadeOut, 4)).toBe(0);
  });
});

describe("fading lines drawn as they stand at a moment (D689, D699 §6)", () => {
  /** A line that fades as inAndOut, started at 10 s of the video. */
  function fadingLine(): { element: HTMLElement; fade: LineFade; startTime: number } {
    return { element: document.createElement("span"), fade: inAndOut, startTime: 10 };
  }

  it("draws a line as much seen as its fade says at the video's time", () => {
    const line = fadingLine();
    drawFadesAt([line], 10.23);
    expect(line.element.style.opacity).toBe("0.23");
    drawFadesAt([line], 12);
    expect(line.element.style.opacity).toBe("1");
    drawFadesAt([line], 14.2);
    expect(line.element.style.opacity).toBe("0");
  });
});

describe("a line's fade as the browser animates it (D699 §1)", () => {
  it("rises through its fade-in, holds between, falls through its fade-out, over the line's time", () => {
    expect(fadeChangeOf(inAndOut)).toEqual({
      property: "opacity",
      keyframes: [
        { offset: 0, opacity: 0 },
        { offset: 0.25, opacity: 1 },
        { offset: 0.875, opacity: 1 },
        { offset: 1, opacity: 0 },
      ],
      durationMs: 4000,
    });
  });

  it("goes by a fade's alphas and four times, holding before its fade-in", () => {
    const fade = lineFadeOf("fade(255,32,224,500,1000,2000,3000)", 4);
    expect(fade).toBeDefined();
    const change = fade === undefined ? undefined : fadeChangeOf(fade);
    expect(change?.durationMs).toBe(3000);
    expect(change?.keyframes).toEqual([
      { offset: 0, opacity: 0 },
      { offset: 1 / 6, opacity: 0 },
      { offset: 1 / 3, opacity: 0.875 },
      { offset: 2 / 3, opacity: 0.875 },
      { offset: 1, opacity: 0.122 },
    ]);
  });

  it("jumps at a fade of no length, two keyframes at the one offset", () => {
    const noFadeOut = { ...inAndOut, outFrom: 4, outUntil: 4 };
    expect(fadeChangeOf(noFadeOut)?.keyframes).toEqual([
      { offset: 0, opacity: 0 },
      { offset: 0.25, opacity: 1 },
      { offset: 1, opacity: 1 },
      { offset: 1, opacity: 0 },
    ]);
  });

  it("gives no animation for a fade over by the line's start", () => {
    const allAtStart = { ...inAndOut, inUntil: 0, outFrom: 0, outUntil: 0 };
    expect(fadeChangeOf(allAtStart)).toBeUndefined();
  });
});

describe("Simple reads a line's fade from its file (D689)", () => {
  const track = [
    "[Script Info]",
    "PlayResX: 640",
    "PlayResY: 360",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, Alignment",
    "Style: Default,Arial,20,&H00FFFFFF,2",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 0,0:00:10.00,0:00:14.00,Default,,0,0,0,,{\\fad(1000,500)}softly",
  ].join("\n");

  it("gives a line that fades its fade, at the foot too", () => {
    const line = simpleLinesOf(track).get(simpleLineKey(400, "softly"));
    expect(line).toMatchObject({ kind: "drawn", at: undefined, fade: inAndOut });
  });
});

describe("a line's fade by the transforms of its alpha (D706 §1)", () => {
  it("fades a line in over the time of the transform that shows it", () => {
    expect(transformFadeOf("{\\alpha&HFF&\\t(500,1500,\\alpha&H00&)}slowly", 255, 3)).toStrictEqual(
      {
        before: 0,
        between: 1,
        after: 1,
        inFrom: 0.5,
        inUntil: 1.5,
        outFrom: 3,
        outUntil: 3,
      },
    );
  });

  it("fades a line out over the time of the next transform of its alpha, to the alpha it names", () => {
    const fade = transformFadeOf(
      "{\\1a&HFF&\\t(0,400,\\1a&H00&)\\t(2000,3000,\\1a&H80&)}there and half gone",
      255,
      3,
    );
    expect(fade).toMatchObject({ inFrom: 0, inUntil: 0.4, outFrom: 2, outUntil: 3 });
    expect(fade?.after).toBeCloseTo(1 - 128 / 255);
  });

  it("takes a transform with no times to fade over the whole line", () => {
    expect(transformFadeOf("{\\t(\\alpha&HFF&)}going", 0, 4)).toMatchObject({
      before: 1,
      between: 0,
      inFrom: 0,
      inUntil: 4,
    });
  });

  it("fades no line whose alpha changes in no time, nor one whose transforms change other things", () => {
    expect(
      transformFadeOf("{\\alpha&HFF&\\t(1000,1000,\\alpha&H00&)}at once", 255, 3),
    ).toBeUndefined();
    expect(transformFadeOf("{\\t(0,3000,\\fs72)}growing", 0, 3)).toBeUndefined();
  });

  it("is read from a file's line, which shows from its fade's start", () => {
    const track = [
      "[Events]",
      "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
      "Dialogue: 0,0:00:20.00,0:00:23.00,Default,,0,0,0,,{\\alpha&HFF&\\t(500,1500,\\alpha&H00&)}slowly",
    ].join("\n");
    const line = simpleLinesOf(track).get(simpleLineKey(300, "slowly"));
    expect(line).toMatchObject({
      kind: "drawn",
      shown: { from: 0.5, until: 3 },
      fade: { before: 0, between: 1, inFrom: 0.5, inUntil: 1.5 },
    });
  });

  it("leaves a line its fade tag's fade", () => {
    const faded = [
      "[Events]",
      "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
      "Dialogue: 0,0:00:10.00,0:00:14.00,Default,,0,0,0,,{\\fad(1000,500)\\t(0,2000,\\alpha&H80&)}both",
    ].join("\n");
    expect(simpleLinesOf(faded).get(simpleLineKey(400, "both"))).toMatchObject({
      fade: { inUntil: 1, outFrom: 3.5 },
    });
  });
});
