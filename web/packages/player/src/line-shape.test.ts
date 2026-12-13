// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { lineShapeOf } from "./line-shape.ts";
import { drawPageCaption } from "./page-caption.ts";
import { simpleLineKey, simpleLinesOf } from "./subtitle-styling.ts";
import { cueOf, playingVideoOnPage, trackOf } from "./test-caption.ts";

afterEach(() => {
  document.body.replaceChildren();
});

const frame = { width: 1280, height: 720 };

/** A box 200 by 120 of the frame's pixels, as a drawing's commands. */
const box = "m 0 0 l 200 0 200 120 0 120";

describe("a drawing Simple reads as a shape (D706 §3)", () => {
  it("reads one figure of straight sides: its box as shares of the frame, its corners as shares of the box", () => {
    expect(lineShapeOf(`{\\an7\\pos(540,400)\\p1}${box}{\\p0}`, frame)).toStrictEqual({
      width: 200 / 1280,
      height: 120 / 720,
      corners: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    });
  });

  it("sizes it by its \\p scale and the line's \\fscx and \\fscy", () => {
    expect(lineShapeOf(`{\\p2}${box}`, frame)).toMatchObject({ width: 100 / 1280 });
    expect(lineShapeOf(`{\\fscx50\\fscy200\\p1}${box}`, frame)).toMatchObject({
      width: 100 / 1280,
      height: 240 / 720,
    });
  });

  it("reads no shape from words, a curve, two figures, or corners up or left of the drawing's zero", () => {
    expect(lineShapeOf("{\\pos(10,10)}words", frame)).toBeUndefined();
    expect(lineShapeOf("{\\p1}m 0 0 b 10 0 20 10 20 20 l 0 20", frame)).toBeUndefined();
    expect(lineShapeOf(`{\\p1}${box} m 300 0 l 400 0 400 50`, frame)).toBeUndefined();
    expect(lineShapeOf("{\\p1}m -50 -50 l 50 -50 50 50 -50 50", frame)).toBeUndefined();
  });
});

/** A script, its frame 1280 by 720, of one line of text 4 s long in a blue style. */
function scriptOf(text: string): string {
  return [
    "[Script Info]",
    "PlayResX: 1280",
    "PlayResY: 720",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, Alignment",
    "Style: Default,Arial,20,&H00FF0000,&H00FFFFFF,&H0,2",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    `Dialogue: 0,0:00:01.00,0:00:05.00,Default,,0,0,0,,${text}`,
  ].join("\n");
}

describe("Simple draws a plain drawing at its place (D706 §3)", () => {
  it("reads a placed drawing as a drawn line with its shape, and leaves out one that is not placed or not plain", () => {
    const read = (text: string): unknown =>
      simpleLinesOf(scriptOf(text)).get(simpleLineKey(400, text.replace(/\{[^}]*\}/g, "")));
    expect(read(`{\\an7\\pos(540,400)\\p1}${box}{\\p0}`)).toMatchObject({
      kind: "drawn",
      at: { alignment: 7 },
      shape: { width: 200 / 1280 },
    });
    expect(read(`{\\p1}${box}{\\p0}`)).toEqual({ kind: "leftOut" });
    expect(read("{\\pos(540,400)\\p1}m 0 0 b 10 0 20 10 20 20{\\p0}")).toEqual({ kind: "leftOut" });
  });

  it("draws it as a block with no words, in its line's colour, cut to its figure and sized by the picture, 1000 by 500, with no padding round it", () => {
    const video = playingVideoOnPage();
    const cue = cueOf(box);
    const simple = simpleLinesOf(scriptOf(`{\\an7\\pos(540,400)\\p1}${box}{\\p0}`));
    const track = Object.assign(trackOf(), { cues: [cue] });
    drawPageCaption(video, track, { className: "test-caption", simple });
    video.at(11);
    track.set([cue]);
    const shape = document.querySelector<HTMLElement>("[class*='--placed'] span");
    expect(shape?.textContent).toBe("");
    expect(shape?.style.backgroundColor).toBe("rgb(0 0 255)");
    expect(shape?.style.clipPath).toBe("polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)");
    expect(shape?.style.width).toBe("156.25px");
    expect(shape?.style.height).toBe("83.33px");
    expect(shape?.parentElement?.style.padding).toBe("0px");
  });

  it("draws its outline as eight copies of the figure in the outline's colour, moved out by its width, under the figure in the line's (D710)", () => {
    const video = playingVideoOnPage();
    const cue = cueOf(box);
    // The style's Outline, 4 of the script's points, in the red the line gives it.
    const simple = simpleLinesOf(
      scriptOf(`{\\an7\\pos(540,400)\\3c&H0000FF&\\p1}${box}{\\p0}`)
        .replace("OutlineColour, Alignment", "OutlineColour, Outline, Alignment")
        .replace("&H0,2", "&H0,4,2"),
    );
    const track = Object.assign(trackOf(), { cues: [cue] });
    drawPageCaption(video, track, { className: "test-caption", simple });
    video.at(11);
    track.set([cue]);
    const shape = document.querySelector<HTMLElement>("[class*='--placed'] span");
    // The line itself is not cut: a cut would take the outline with it.
    expect(shape?.style.clipPath).toBe("");
    expect(shape?.style.position).toBe("relative");
    expect(shape?.style.width).toBe("156.25px");
    const copies = [...(shape?.children ?? [])] as HTMLElement[];
    const figure = "polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)";
    expect(copies.map((copy) => copy.style.clipPath)).toEqual(
      Array.from({ length: 9 }, () => figure),
    );
    expect(copies.map((copy) => copy.style.backgroundColor)).toEqual([
      ...Array.from({ length: 8 }, () => "rgb(255 0 0)"),
      "rgb(0 0 255)",
    ]);
    // 4 of the script's points round a style of 20: a fifth of the line's size, each way round.
    expect(copies.map((copy) => copy.style.transform)).toEqual([
      "translate(-0.2em, 0em)",
      "translate(0.2em, 0em)",
      "translate(0em, -0.2em)",
      "translate(0em, 0.2em)",
      "translate(-0.141em, -0.141em)",
      "translate(0.141em, -0.141em)",
      "translate(-0.141em, 0.141em)",
      "translate(0.141em, 0.141em)",
      "",
    ]);
  });
});
