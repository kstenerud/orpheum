// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { drawPageCaption } from "./page-caption.ts";
import { simpleLineKey, simpleLinesOf, type SimpleLine } from "./subtitle-styling.ts";
import { cueOf, playingVideoOnPage, trackOf } from "./test-caption.ts";

afterEach(() => {
  document.body.replaceChildren();
});

/**
 * A script of the lines said, each 1.5 s long, in its style Default (white, 16 points) or Sign
 * (yellow, 32 points).
 */
function scriptOf(...said: readonly string[]): string {
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 384",
    "PlayResY: 288",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour",
    "Style: Default,Arial,16,&H00FFFFFF,&H00FFFFFF,&H0,&H0",
    "Style: Sign,Arial,32,&H0000FFFF,&H0000FFFF,&H0,&H0",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...said.map((text) => `Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,${text}`),
    "",
  ].join("\n");
}

/** The look Simple draws the line of words in, read from script. */
function lookOf(script: string, words: string): unknown {
  const line = simpleLinesOf(script).get(simpleLineKey(150, words));
  return line?.kind === "drawn" ? line.look : undefined;
}

describe("the parts of a line Simple draws in a colour or a size of their own (D702 §1)", () => {
  it("takes a colour set inside a line for the words after it, \\r returning them to the style's", () => {
    const script = scriptOf(
      "{\\c&H0000FF&}Red, {\\c&H00FF00&}green, {\\1c&HFF0000&}blue, {\\r}and back.",
    );
    expect(lookOf(script, "Red, green, blue, and back.")).toEqual({
      colours: { text: "rgb(255 0 0)", outline: "rgb(0 0 0)" },
      parts: {
        parts: [
          { start: 0, colour: undefined, size: undefined },
          { start: 5, colour: "rgb(0 255 0)", size: undefined },
          { start: 12, colour: "rgb(0 0 255)", size: undefined },
          { start: 18, colour: "rgb(255 255 255)", size: undefined },
        ],
        length: 27,
      },
    });
  });

  // The owner, 2026-12-13: "add relative sizes". The full renderer's rule (libass, ass_parse.c):
  // the size so far times (1 + N / 10), the style's for a size that would be nothing or less.
  it("takes a signed size as tenths of the size so far, more or less, and nothing or less as the style's", () => {
    expect(
      lookOf(
        scriptOf("{\\fs+5}half more {\\fs-5}half less {\\fs-10}none {\\fs0}zero"),
        "half more half less none zero",
      ),
    ).toMatchObject({
      parts: {
        parts: [
          { start: 0, size: 1.5 },
          { start: 10, size: 0.75 },
          { start: 20, size: undefined }, // the style's
          { start: 25, size: undefined },
        ],
      },
    });
  });

  it("takes a size set inside a line as a share of its style's, from there on", () => {
    expect(
      lookOf(scriptOf("{\\fs8}small {\\fs16}usual {\\fs32}large"), "small usual large"),
    ).toEqual({
      colours: { text: "rgb(255 255 255)", outline: "rgb(0 0 0)" },
      parts: {
        parts: [
          { start: 0, colour: undefined, size: 0.5 },
          { start: 6, colour: undefined, size: undefined },
          { start: 12, colour: undefined, size: 2 },
        ],
        length: 17,
      },
    });
  });

  it("returns both colour and size to the style's at \\r", () => {
    expect(lookOf(scriptOf("{\\c&H0000FF&\\fs32}Big red {\\r}plain"), "Big red plain")).toEqual({
      colours: { text: "rgb(255 0 0)", outline: "rgb(0 0 0)" },
      parts: {
        parts: [
          { start: 0, colour: undefined, size: 2 },
          { start: 8, colour: "rgb(255 255 255)", size: undefined },
        ],
        length: 13,
      },
    });
  });

  it("takes the colour and size of the style \\r names, its size a share of the line's own style's", () => {
    expect(lookOf(scriptOf("Plain {\\rSign}sign"), "Plain sign")).toEqual({
      colours: { text: "rgb(255 255 255)", outline: "rgb(0 0 0)" },
      parts: {
        parts: [
          { start: 0, colour: undefined, size: undefined },
          { start: 6, colour: "rgb(255 255 0)", size: 2 },
        ],
        length: 10,
      },
    });
  });

  it("takes no colour from a transform, and a tag after its first words colours its part alone: the line keeps its first", () => {
    const script = scriptOf("{\\t(0,500,\\c&H00FF00&)}Changing", "Mid {\\c&H00FF00&}line");
    const white = { colours: { text: "rgb(255 255 255)", outline: "rgb(0 0 0)" } };
    expect(lookOf(script, "Changing")).toEqual(white);
    expect(lookOf(script, "Mid line")).toEqual({
      ...white,
      parts: {
        parts: [
          { start: 0, colour: undefined, size: undefined },
          { start: 4, colour: "rgb(0 255 0)", size: undefined },
        ],
        length: 8,
      },
    });
  });

  it("finds no parts in a line drawn in one colour and size throughout, its tags however many", () => {
    const script = scriptOf("{\\c&H0000FF&}All {\\fs16}red {\\c&H0000FF&}words");
    expect(lookOf(script, "All red words")).toMatchObject({ parts: undefined });
  });
});

describe("the parts of a line Simple strikes through (D709)", () => {
  it("strikes the words between \\s1 and \\s0, the rest as they were", () => {
    const script = scriptOf("Plain, {\\s1}struck{\\s0}.");
    expect(lookOf(script, "Plain, struck.")).toEqual({
      colours: { text: "rgb(255 255 255)", outline: "rgb(0 0 0)" },
      parts: {
        parts: [
          { start: 0, colour: undefined, size: undefined },
          { start: 7, colour: undefined, size: undefined, isStruck: true },
          { start: 13, colour: undefined, size: undefined },
        ],
        length: 14,
      },
    });
  });

  it("strikes a line of a style with StrikeOut whole, but for words after \\s0, a bare \\s and \\r back to the style's", () => {
    const script = scriptOf("Struck {\\s0}not {\\s}struck {\\s0}not {\\r}struck").replace(
      "BackColour\nStyle: Default,Arial,16,&H00FFFFFF,&H00FFFFFF,&H0,&H0",
      "BackColour, StrikeOut\nStyle: Default,Arial,16,&H00FFFFFF,&H00FFFFFF,&H0,&H0,-1",
    );
    expect(lookOf(script, "Struck not struck not struck")).toMatchObject({
      parts: {
        parts: [
          { start: 0, isStruck: true },
          { start: 7 },
          { start: 11, isStruck: true },
          { start: 18 },
          { start: 22, isStruck: true },
        ],
      },
    });
    const parts = (lookOf(script, "Struck not struck not struck") as { parts: { parts: object[] } })
      .parts.parts;
    expect(parts.map((part) => "isStruck" in part)).toEqual([true, false, true, false, true]);
  });
});

describe("Simple draws a line's parts in their colours and sizes, once, as it is drawn (D702 §1)", () => {
  const words = "Red, green";
  /** Each piece of the words of a line of words drawn as line, beside a video on the page. */
  const piecesOf = (line: SimpleLine, said: string): [string, string, string][] => {
    const video = playingVideoOnPage();
    video.at(10); // where cueOf's cue is due (D708)
    const track = trackOf();
    drawPageCaption(video, track, {
      className: "test-caption",
      simple: new Map([[simpleLineKey(400, words), line]]),
    });
    track.set([{ ...cueOf(said), text: words }]);
    return [...document.querySelectorAll<HTMLElement>(".test-caption span span")].map((piece) => [
      piece.textContent,
      piece.style.color,
      piece.style.fontSize,
    ]);
  };
  const parted: SimpleLine = {
    kind: "drawn",
    at: undefined,
    shown: undefined,
    look: {
      colours: { text: "rgb(255 0 0)", outline: "rgb(0 0 0)" },
      karaoke: undefined,
      parts: {
        parts: [
          { start: 0, colour: undefined, size: undefined },
          { start: 5, colour: "rgb(0 255 0)", size: 1.5 },
        ],
        length: 10,
      },
    },
  };

  it("draws each part in its colour and its size, a share of the line's in em", () => {
    expect(piecesOf(parted, words)).toEqual([
      ["Red, ", "", ""],
      ["green", "rgb(0 255 0)", "1.5em"],
    ]);
  });

  it("draws a line through a struck part's words, and none through the others (D709)", () => {
    const struck: SimpleLine = {
      ...parted,
      look: {
        colours: { text: "rgb(255 0 0)", outline: "rgb(0 0 0)" },
        karaoke: undefined,
        parts: {
          parts: [
            { start: 0, colour: undefined, size: undefined },
            { start: 5, colour: undefined, size: undefined, isStruck: true },
          ],
          length: 10,
        },
      },
    };
    piecesOf(struck, words);
    const drawn = [...document.querySelectorAll<HTMLElement>(".test-caption span span")];
    expect(drawn.map((piece) => [piece.textContent, piece.style.textDecorationLine])).toEqual([
      ["Red, ", ""],
      ["green", "line-through"],
    ]);
  });

  it("leaves a line whole in its own colour where its words do not match its parts", () => {
    expect(piecesOf(parted, "Red, greenish")).toEqual([]);
  });
});
