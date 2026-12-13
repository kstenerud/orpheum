// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { drawPageCaption } from "./page-caption.ts";
import type { LineEdge, LineLook } from "./subtitle-colours.ts";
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
 * A script of one line of text, 1.5 s long, in a style of 20 points whose edge is outline wide and
 * whose shadow falls shadow far, half-clear black, drawn as borderStyle says (1 an edge round the
 * letters, 3 a box behind them).
 */
function scriptOf(
  text: string,
  style: { outline: string; shadow?: string; borderStyle?: string },
): string {
  const { outline, shadow = "0", borderStyle = "1" } = style;
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 384",
    "PlayResY: 288",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, BorderStyle, Outline, Shadow",
    `Style: Default,Arial,20,&H00FFFFFF,&H00FFFFFF,&H0,&H80000000,${borderStyle},${outline},${shadow}`,
    "Style: Thick,Arial,20,&H00FFFFFF,&H00FFFFFF,&H0,&H80000000,1,6,0",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    `Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,${text}`,
    "",
  ].join("\n");
}

/** How Simple read the line of words in script. */
function lookOf(script: string, words: string): LineLook | undefined {
  const line = simpleLinesOf(script).get(simpleLineKey(150, words));
  return line?.kind === "drawn" ? line.look : undefined;
}

/** The width of the edge Simple read for the line of words in script, a share of its letters' size. */
function edgeReadOf(script: string, words: string): number | undefined {
  return lookOf(script, words)?.edge?.width;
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

  it("returns to the Outline of the style \\r names", () => {
    const script = scriptOf("{\\pos(10,10)\\bord0\\rThick}A sign", { outline: "2" });
    expect(edgeReadOf(script, "A sign")).toBe(0.3);
  });

  it("reads no edge from a style that names no Outline", () => {
    expect(
      lookOf(scriptOf("{\\pos(10,10)}A sign", { outline: "" }), "A sign")?.edge,
    ).toBeUndefined();
  });

  it("takes \\bord's width where its style's Format has no Outline column, and no edge there with none named", () => {
    const read = (tags: string): number | undefined =>
      edgeReadOf(
        scriptOf(`{\\pos(10,10)${tags}}A sign`, { outline: "2" })
          .replace("BorderStyle, Outline, Shadow", "BorderStyle, Shadow")
          .replaceAll(/,(\d),\d+,(\d)$/gm, ",$1,$2"),
        "A sign",
      );
    expect(read("\\bord4")).toBe(0.2);
    expect(read("\\bord")).toBeUndefined();
    expect(read("")).toBeUndefined();
  });
});

describe("a line's shadow, its box and the edge of a part of it, as its file gives them (D705)", () => {
  it("takes its style's Shadow and \\shad before its first words as a share of the Fontsize, in its BackColour as \\4c and \\4a change it", () => {
    const read = (tags: string): unknown =>
      lookOf(scriptOf(`{${tags}}Spoken`, { outline: "2", shadow: "1" }), "Spoken")?.edge;
    expect(read("\\b0")).toMatchObject({ shadow: 0.05, shadowColour: "rgb(0 0 0 / 0.498)" });
    expect(read("\\shad4")).toMatchObject({ shadow: 0.2 });
    expect(read("\\shad-2")).toMatchObject({ shadow: 0 });
    expect(read("\\shad4\\shad")).toMatchObject({ shadow: 0.05 });
    expect(read("\\4c&H0000FF&\\4a&H00&")).toMatchObject({ shadowColour: "rgb(255 0 0)" });
  });

  it("marks the edge of a style that draws a box behind its lines as one, its Outline the box's padding", () => {
    const boxed = scriptOf("Spoken", { outline: "2", shadow: "1", borderStyle: "3" });
    expect(lookOf(boxed, "Spoken")?.edge).toEqual({
      colour: "rgb(0 0 0)",
      width: 0.1,
      shadow: 0.05,
      shadowColour: "rgb(0 0 0 / 0.498)",
      isBox: true,
    });
  });

  it("gives a part the edge its tags set after the line's first words, in shares of the part's own size, and none to a part drawn as the first", () => {
    const script = scriptOf("{\\bord4\\3c&H0000FF&}Red edged{\\r} and {\\shad6\\fs40}a shadow.", {
      outline: "2",
    });
    const look = lookOf(script, "Red edged and a shadow.");
    expect(look?.edge).toMatchObject({ colour: "rgb(255 0 0)", width: 0.2, shadow: 0 });
    expect(look?.parts?.parts).toEqual([
      { start: 0, colour: undefined, size: undefined, edge: undefined },
      {
        start: 9,
        colour: undefined,
        size: undefined,
        edge: {
          colour: "rgb(0 0 0)",
          width: 0.1,
          shadow: 0,
          shadowColour: "rgb(0 0 0 / 0.498)",
          isBox: false,
        },
      },
      {
        start: 14,
        colour: undefined,
        size: 2,
        edge: {
          colour: "rgb(0 0 0)",
          width: 0.05,
          shadow: 0.15,
          shadowColour: "rgb(0 0 0 / 0.498)",
          isBox: false,
        },
      },
    ]);
  });
});

describe("Simple draws a line's edge as wide as its file says at the file's point, and no thinner than its own elsewhere (D703 §2, §3)", () => {
  const words = "A sign";
  const atItsPoint: PlacedLine = { x: 0.5, y: 0.5, alignment: 2 };
  /** The style of the words of a line standing at, drawn in look's edge and parts. */
  const styleDrawn = (
    at: PlacedLine | undefined,
    look: Pick<LineLook, "edge" | "parts">,
  ): CSSStyleDeclaration | undefined => {
    const line: SimpleLine = {
      kind: "drawn",
      at,
      shown: undefined,
      look: {
        colours: { text: "rgb(255 255 255)", outline: "rgb(0 0 128)" },
        karaoke: undefined,
        ...look,
      },
    };
    document.body.replaceChildren();
    const video = playingVideoOnPage();
    video.at(10); // where cueOf's cue is due (D708)
    const track = trackOf();
    drawPageCaption(video, track, {
      className: "test-caption",
      simple: new Map([[simpleLineKey(400, words), line]]),
    });
    track.set([{ ...cueOf(words), text: words }]);
    return [...document.querySelectorAll<HTMLElement>("span")].find(
      (span) => span.style.color !== "",
    )?.style;
  };
  const edgeOf = (width: number | undefined, shadow = 0, isBox = false): LineEdge | undefined =>
    width === undefined
      ? undefined
      : { colour: "rgb(0 0 128)", width, shadow, shadowColour: "rgb(9 9 9)", isBox };
  /** The edge drawn round the words of a line standing at, its file's edge width wide. */
  const edgeDrawn = (at: PlacedLine | undefined, width: number | undefined, shadow = 0): string =>
    styleDrawn(at, { edge: edgeOf(width, shadow) })?.textShadow ?? "not drawn";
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

  it("draws the file's shadow under the edge, the letters and their edge again that far down and right in its colour (D705 §1)", () => {
    expect(edgeDrawn(atItsPoint, 0, 0.1)).toBe("0.1em 0.1em 0 rgb(9 9 9)");
    expect(edgeDrawn(undefined, 0.06, 0.1)).toBe(
      [
        ownEdge,
        "0.1em 0.1em 0 rgb(9 9 9)",
        "0.16em 0.1em 0 rgb(9 9 9)",
        "0.04em 0.1em 0 rgb(9 9 9)",
        "0.1em 0.16em 0 rgb(9 9 9)",
        "0.1em 0.04em 0 rgb(9 9 9)",
      ].join(", "),
    );
  });

  it("draws a box behind the words in the edge's colour, the width its padding and the shadow the box's, with no edge round the letters, at the foot too (D705 §2)", () => {
    const style = styleDrawn(undefined, { edge: edgeOf(0.02, 0.1, true) });
    expect([style?.textShadow, style?.backgroundColor, style?.padding, style?.boxShadow]).toEqual([
      "none",
      "rgb(0 0 128)",
      "0.02em",
      "0.1em 0.1em 0 rgb(9 9 9)",
    ]);
  });

  it("draws a part's own edge on the part, by the line's rule (D705 §3)", () => {
    const part = (start: number, edge: LineEdge | undefined) => ({
      start,
      colour: undefined,
      size: undefined,
      edge,
    });
    const parts = { parts: [part(0, undefined), part(2, edgeOf(0))], length: 6 };
    const drawnAt = (at: PlacedLine | undefined): (string | null)[][] => {
      styleDrawn(at, { edge: edgeOf(0.1), parts });
      return [...document.querySelectorAll<HTMLElement>("span span")].map((piece) => [
        piece.textContent,
        piece.style.textShadow,
      ]);
    };
    expect(drawnAt(atItsPoint)).toEqual([
      ["A ", ""],
      ["sign", "none"],
    ]);
    expect(drawnAt(undefined)).toEqual([
      ["A ", ""],
      ["sign", ownEdge],
    ]);
  });
});

describe("a line whose words alone are unseen, drawn for its edge (D706 §2)", () => {
  /** The line of words Simple read from a script of it with tags before it, its style's edge outline wide. */
  const readOf = (tags: string, outline: string): unknown =>
    simpleLinesOf(scriptOf(`{${tags}}SIGN`, { outline })).get(simpleLineKey(150, "SIGN"));

  it("draws a line of unseen words and a wide edge, its words clear and its edge in its colour", () => {
    expect(readOf("\\bord10\\3c&HFF8000&\\1a&HFF&", "2")).toMatchObject({
      kind: "drawn",
      look: {
        colours: { text: "rgb(255 255 255 / 0)" },
        edge: { colour: "rgb(0 128 255)", width: 0.5 },
      },
    });
  });

  it("leaves out a line of unseen words with no edge, and one unseen whole by \\alpha", () => {
    expect(readOf("\\1a&HFF&", "0")).toEqual({ kind: "leftOut" });
    expect(readOf("\\bord10\\alpha&HFF&", "2")).toEqual({ kind: "leftOut" });
  });
});
