// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { edgeShadowsIn, ownEdgeIn } from "./caption-edge.ts";
import { recolourChangesOf } from "./line-recolour.ts";
import { drawPageCaption, type CaptionLook } from "./page-caption.ts";
import type { LineRecolour } from "./subtitle-colours.ts";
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

/** A script of one style, white with a black outline, 20 high, and these events. */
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

/** How Simple reads a line of words, 2 s long, its text text. */
function readOf(text: string, words: string): SimpleLine | undefined {
  const track = scriptOf(`Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,${text}`);
  return simpleLinesOf(track).get(simpleLineKey(200, words));
}

/** How a line of words, its text text, changes its colours. */
function recolourOf(text: string, words: string): LineRecolour | undefined {
  const line = readOf(text, words);
  return line?.kind === "drawn" ? line.recolour : undefined;
}

const white = { red: 255, green: 255, blue: 255, alpha: 0 };
const black = { red: 0, green: 0, blue: 0, alpha: 0 };
const red = { red: 255, green: 0, blue: 0, alpha: 0 };
const green = { red: 0, green: 255, blue: 0, alpha: 0 };

describe("a line's colours over its time, read (D707 §2)", () => {
  it("reads a \\t of \\c or \\1c as its text's colour from its first to the one it names", () => {
    const turning = { from: 0, until: 1, acceleration: 1, text: { from: white, to: red } };
    expect(recolourOf("{\\t(0,1000,\\c&H0000FF&)}turns", "turns")).toEqual(turning);
    expect(recolourOf("{\\t(0,1000,\\1c&H0000FF&)}turns", "turns")).toEqual(turning);
  });

  it("reads a \\t of \\3c as its edge's colour, its text's kept", () => {
    expect(recolourOf("{\\t(1.5,\\3c&H00FF00&)}edged", "edged")).toEqual({
      from: 0,
      until: 2,
      acceleration: 1.5,
      text: { from: white, to: white },
      edge: { from: black, to: green },
    });
  });

  it("reads both the colour and the size of one \\t that changes both", () => {
    const line = readOf(
      "{\\t(0,1000,\\c&H0000FF&\\fs40)}turns red and grows",
      "turns red and grows",
    );
    expect(line).toMatchObject({ grow: { scale: 2 }, recolour: { text: { to: red } } });
  });

  it("reads no change of colour from two \\t that change it, nor from a \\t of \\2c", () => {
    expect(
      recolourOf("{\\t(0,500,\\c&H0000FF&)\\t(500,1000,\\c&H00FF00&)}twice", "twice"),
    ).toBeUndefined();
    expect(recolourOf("{\\t(0,500,\\2c&H0000FF&)}karaoke", "karaoke")).toBeUndefined();
  });
});

describe("a line's colours over its time, as the browser animates them (D707 §2)", () => {
  const recolour = { from: 0, until: 1, acceleration: 1, text: { from: white, to: red } };

  it("animates its text's colour, and its edge's text-shadows where the edge is drawn by them", () => {
    const changes = recolourChangesOf({
      recolour: { ...recolour, edge: { from: black, to: green } },
      edgeIn: (colour) => `0 0 1px ${colour}`,
    });
    expect(changes).toEqual([
      {
        property: "color",
        keyframes: [
          { offset: 0, color: "rgb(255 255 255)" },
          { offset: 1, color: "rgb(255 0 0)" },
        ],
        durationMs: 1000,
      },
      {
        property: "textShadow",
        keyframes: [
          { offset: 0, textShadow: "0 0 1px rgb(0 0 0)" },
          { offset: 1, textShadow: "0 0 1px rgb(0 255 0)" },
        ],
        durationMs: 1000,
      },
    ]);
  });

  it("leaves an edge drawn as a box in its first colour", () => {
    const changes = recolourChangesOf({
      recolour: { ...recolour, edge: { from: black, to: green } },
      edgeIn: () => undefined,
    });
    expect(changes.map((change) => change.property)).toEqual(["color"]);
  });

  it("draws an edge in a colour as it draws it, the caption's own where none is read, none for a box", () => {
    expect(edgeShadowsIn(undefined, false, "rgb(1 2 3)")).toBe(ownEdgeIn("rgb(1 2 3)"));
    const edge = { colour: "rgb(0 0 0)", width: 0.1, shadow: 0, shadowColour: "rgb(0 0 0)" };
    expect(edgeShadowsIn({ ...edge, isBox: true }, true, "rgb(1 2 3)")).toBeUndefined();
    const shadows = edgeShadowsIn({ ...edge, isBox: false }, true, "rgb(1 2 3)");
    expect(shadows).toContain("0.1em 0 0 rgb(1 2 3)");
    expect(shadows).not.toContain("rgb(0 0 0)");
  });
});

/** The test's caption drawn Simple: one white line at the foot turning red, its edge green. */
const turningAtFoot: CaptionLook = {
  className: "test-caption",
  simple: new Map([
    [
      simpleLineKey(400, "turns"),
      {
        kind: "drawn",
        at: undefined,
        shown: undefined,
        look: { colours: { text: "rgb(255 255 255)", outline: "rgb(0 0 0)" }, karaoke: undefined },
        recolour: {
          from: 0,
          until: 1,
          acceleration: 1,
          text: { from: white, to: red },
          edge: { from: black, to: green },
        },
      },
    ],
  ]),
};

describe("a line whose colours change on the page (D707 §2, §4)", () => {
  it("gives the browser its words' colour and their edge to animate", () => {
    const animations = recordAnimations();
    restoreAnimate = animations.restore;
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, turningAtFoot);
    video.at(10.5);
    track.set([cueOf("turns")]);
    const words = video.nextElementSibling?.firstElementChild;
    const [colour, edge] = animations.started.filter((one) => one.element === words);
    expect(colour?.keyframes.at(-1)).toEqual({ offset: 1, color: "rgb(255 0 0)" });
    expect(edge?.keyframes.at(-1)).toEqual({ offset: 1, textShadow: ownEdgeIn("rgb(0 255 0)") });
    expect(colour?.currentTime).toBeCloseTo(500, 6);
  });

  it("draws its colours as they stand at each draw where the browser animates nothing", () => {
    vi.useFakeTimers(fakeClock);
    restoreAnimate = withoutAnimate();
    const video = playingVideoOnPage();
    const track = trackOf();
    drawPageCaption(video, track, turningAtFoot);
    video.at(10.5);
    track.set([cueOf("turns")]);
    const words = video.nextElementSibling?.firstElementChild;
    const style = words instanceof HTMLElement ? words.style : undefined;
    expect(style?.color).toBe("rgb(255 128 128)");
    expect(style?.textShadow).toBe(ownEdgeIn("rgb(0 128 0)"));
    video.at(12);
    video.dispatchEvent(new Event("seeked"));
    expect(style?.color).toBe("rgb(255 0 0)");
  });
});
