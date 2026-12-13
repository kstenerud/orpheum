// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { drawPageCaption } from "./page-caption.ts";
import {
  simpleLineKey,
  simpleLinesOf,
  type PlacedLine,
  type SimpleLine,
} from "./subtitle-styling.ts";
import { cueOf, playingVideoOnPage, trackOf } from "./test-caption.ts";

afterEach(() => {
  document.body.replaceChildren();
});

/**
 * A script of one line of text, 1.5 s long, in a style of 20 points whose edge is outline wide,
 * drawn as borderStyle says (1 an edge round the letters, 3 a box behind them).
 */
function scriptOf(text: string, style: { outline: string; borderStyle?: string }): string {
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 384",
    "PlayResY: 288",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, BorderStyle, Outline",
    `Style: Default,Arial,20,&H00FFFFFF,&H00FFFFFF,&H0,&H0,${style.borderStyle ?? "1"},${style.outline}`,
    "Style: Thick,Arial,20,&H00FFFFFF,&H00FFFFFF,&H0,&H0,1,6",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    `Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,${text}`,
    "",
  ].join("\n");
}

/** The width of the edge Simple read for the line of words in script, a share of its letters' size. */
function edgeReadOf(script: string, words: string): number | undefined {
  const line = simpleLinesOf(script).get(simpleLineKey(150, words));
  return line?.kind === "drawn" ? line.look?.outlineWidth : undefined;
}

describe("the width of a line's edge as its file gives it (D703 §1)", () => {
  it("takes its style's Outline as a share of the style's Fontsize, and none for an Outline of 0", () => {
    expect(edgeReadOf(scriptOf("{\\pos(10,10)}A sign", { outline: "2" }), "A sign")).toBe(0.1);
    expect(edgeReadOf(scriptOf("{\\pos(10,10)}A sign", { outline: "0" }), "A sign")).toBe(0);
  });

  it("takes \\bord before its first words in the style's place: nothing for less than nothing, the style's for none named", () => {
    const read = (tags: string): number | undefined =>
      edgeReadOf(scriptOf(`{\\pos(10,10)${tags}}A sign`, { outline: "2" }), "A sign");
    expect(read("\\bord4")).toBe(0.2);
    expect(read("\\bord0")).toBe(0);
    expect(read("\\bord-3")).toBe(0);
    expect(read("\\bord1.5")).toBe(0.075);
    expect(read("\\bord4\\bord")).toBe(0.1);
  });

  it("returns to the Outline of the style \\r names, and keeps its first words' edge whatever comes after them", () => {
    const script = (text: string): string => scriptOf(text, { outline: "2" });
    expect(edgeReadOf(script("{\\pos(10,10)\\bord0\\rThick}A sign"), "A sign")).toBe(0.3);
    expect(edgeReadOf(script("{\\pos(10,10)}A {\\bord8}sign"), "A sign")).toBe(0.1);
  });

  it("reads no width from a style that draws a box behind its lines, nor from one that names no Outline", () => {
    const boxed = scriptOf("{\\pos(10,10)\\bord4}A sign", { outline: "2", borderStyle: "3" });
    expect(edgeReadOf(boxed, "A sign")).toBeUndefined();
    expect(edgeReadOf(scriptOf("{\\pos(10,10)}A sign", { outline: "" }), "A sign")).toBeUndefined();
  });
});

describe("Simple draws a line's edge as wide as its file says at the file's point, and no thinner than its own elsewhere (D703 §2, §3)", () => {
  const words = "A sign";
  const atItsPoint: PlacedLine = { x: 0.5, y: 0.5, alignment: 2 };
  /** The edge drawn round the words of a line standing at, its file's edge outlineWidth wide. */
  const edgeDrawn = (at: PlacedLine | undefined, outlineWidth: number | undefined): string => {
    const line: SimpleLine = {
      kind: "drawn",
      at,
      shown: undefined,
      look: {
        colours: { text: "rgb(255 255 255)", outline: "rgb(0 0 128)" },
        outlineWidth,
        karaoke: undefined,
      },
    };
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, {
      className: "test-caption",
      simple: new Map([[simpleLineKey(400, words), line]]),
    });
    track.set([{ ...cueOf(words), text: words }]);
    const drawn = [...document.querySelectorAll<HTMLElement>("span")].find(
      (span) => span.style.color !== "",
    );
    return drawn?.style.textShadow ?? "not drawn";
  };
  const ownEdge = [
    "0.06em 0 0 rgb(0 0 128)",
    "-0.06em 0 0 rgb(0 0 128)",
    "0 0.06em 0 rgb(0 0 128)",
    "0 -0.06em 0 rgb(0 0 128)",
    "0 0 0.12em rgb(0 0 128)",
  ].join(", ");

  it("draws no edge round a line at its file's point whose file gives it none", () => {
    expect(edgeDrawn(atItsPoint, 0)).toBe("none");
  });

  it("draws a line at its file's point an edge thinner than the caption's own where its file says so", () => {
    expect(edgeDrawn(atItsPoint, 0.03)).toBe(
      [
        "0.03em 0 0 rgb(0 0 128)",
        "-0.03em 0 0 rgb(0 0 128)",
        "0 0.03em 0 rgb(0 0 128)",
        "0 -0.03em 0 rgb(0 0 128)",
        "0 0 0.06em rgb(0 0 128)",
      ].join(", "),
    );
  });

  it("keeps the caption's own edge round a line at the foot, and one placed by its alignment alone, whose file gives it less", () => {
    expect(edgeDrawn(undefined, 0)).toBe(ownEdge);
    expect(edgeDrawn(undefined, 0.03)).toBe(ownEdge);
    expect(edgeDrawn({ x: 0.5, y: 0.1, alignment: 8, isByAlignment: true }, 0)).toBe(ownEdge);
  });

  it("draws a wider edge than the caption's own as wide as the file says, wherever the line stands, its corners filled", () => {
    const wide = [
      "0.1em 0 0 rgb(0 0 128)",
      "-0.1em 0 0 rgb(0 0 128)",
      "0 0.1em 0 rgb(0 0 128)",
      "0 -0.1em 0 rgb(0 0 128)",
      "0.071em 0.071em 0 rgb(0 0 128)",
      "-0.071em 0.071em 0 rgb(0 0 128)",
      "0.071em -0.071em 0 rgb(0 0 128)",
      "-0.071em -0.071em 0 rgb(0 0 128)",
      "0 0 0.2em rgb(0 0 128)",
    ].join(", ");
    expect(edgeDrawn(atItsPoint, 0.1)).toBe(wide);
    expect(edgeDrawn(undefined, 0.1)).toBe(wide);
  });

  it("draws the caption's own edge where the file's width cannot be read", () => {
    expect(edgeDrawn(atItsPoint, undefined)).toBe(ownEdge);
  });
});
