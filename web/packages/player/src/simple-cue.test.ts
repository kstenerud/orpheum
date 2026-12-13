// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { simpleLineOfCue } from "./simple-cue.ts";
import { simpleLinesOf } from "./subtitle-styling.ts";

/** A track whose frame is 384 by 288, of one white style, and these events. */
const trackOf = (...events: string[]): string =>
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

/** A Dialogue of text from start to end, each a time of the first minute as "ss.cc". */
const said = (start: string, end: string, text: string): string =>
  `Dialogue: 0,0:00:${start},0:00:${end},Default,,0,0,0,,${text}`;

/** The cue FFmpeg makes of a line of words from start to end, in seconds. */
const cueOf = (startTime: number, endTime: number, text: string): object => ({
  startTime,
  endTime,
  text,
});

describe("a cue's own line among a track's lines of the same words and length", () => {
  // The owner, 2026-12-13, of a sign set frame by frame: "they all end up in the same spot".
  it("is the one at its place among them, however far the cues were moved and whatever order the track wrote them in", () => {
    const simple = simpleLinesOf(
      trackOf(
        said("01.08", "01.12", "{\\pos(288,72)}sign"),
        said("01.00", "01.04", "{\\pos(96,72)}sign"),
        said("01.04", "01.08", "{\\pos(192,72)}sign"),
      ),
    );
    // The cues as the browser holds them, in the order of their starts, 30 s late by an offset.
    const cues = [
      cueOf(31, 31.04, "sign"),
      cueOf(31.04, 31.08, "sign"),
      cueOf(31.08, 31.12, "sign"),
    ];
    const xs = cues.map((cue) => {
      const drawn = simpleLineOfCue(cue, simple, cues)?.drawn;
      return drawn?.kind === "drawn" ? drawn.at?.x : undefined;
    });
    expect(xs).toEqual([0.25, 0.5, 0.75]);
  });

  // The owner, 2026-12-13, of a sign in two layers, the lower one its soft edge alone: "didn't show".
  it("is drawn where another of the same words at the same time is left out", () => {
    const simple = simpleLinesOf(
      trackOf(
        // No edge and unseen words: left out. (With an edge it is drawn for the edge, D705.)
        said("01.00", "02.00", "{\\pos(192,144)\\bord0\\1a&HFF&}SIGN"),
        said("01.00", "02.00", "{\\pos(192,144)}SIGN"),
      ),
    );
    const cues = [cueOf(1, 2, "SIGN"), cueOf(1, 2, "SIGN")];
    expect(cues.map((cue) => simpleLineOfCue(cue, simple, cues)?.drawn?.kind)).toEqual([
      "leftOut",
      "drawn",
    ]);
  });

  it("counts a line drawn plain at the foot among them", () => {
    const simple = simpleLinesOf(
      trackOf(said("01.00", "02.00", "again"), said("03.00", "04.00", "{\\pos(96,72)}again")),
    );
    const cues = [cueOf(1, 2, "again"), cueOf(3, 4, "again")];
    const [first, second] = cues.map((cue) => simpleLineOfCue(cue, simple, cues)?.drawn);
    expect(first?.kind === "drawn" ? first.at : "none").toBeUndefined();
    expect(second?.kind === "drawn" ? second.at?.x : undefined).toBe(0.25);
  });

  it("is the first of them for a track that does not give its cues", () => {
    const simple = simpleLinesOf(
      trackOf(
        said("01.00", "02.00", "{\\pos(96,72)}one"),
        said("03.00", "04.00", "{\\pos(192,72)}one"),
      ),
    );
    const drawn = simpleLineOfCue(cueOf(3, 4, "one"), simple)?.drawn;
    expect(drawn?.kind === "drawn" ? drawn.at?.x : undefined).toBe(0.25);
  });
});

describe("the colours of a line a transform reveals (D653)", () => {
  // The owner, 2026-12-13, of lines that start unseen and are shown part way: "didn't show".
  it("are those it is revealed to, not the unseen ones it starts in", () => {
    const simple = simpleLinesOf(
      trackOf(
        said("01.00", "02.00", "{\\alpha&HFF&\\t(200,600,\\alpha&H00&)}Appearing"),
        said("03.00", "04.00", "{\\1a&HFF&\\t(0,100,\\fs30)\\t(200,600,\\1a&H80&)}Half there"),
        said("05.00", "06.00", "{\\t(200,600,\\alpha&HFF&)}Vanishing"),
      ),
    );
    const coloursOf = (cue: object): unknown => {
      const drawn = simpleLineOfCue(cue, simple)?.drawn;
      return drawn?.kind === "drawn" ? drawn.look?.colours : undefined;
    };
    expect(coloursOf(cueOf(1, 2, "Appearing"))).toEqual({
      text: "rgb(255 255 255)",
      outline: "rgb(0 0 0)",
    });
    expect(coloursOf(cueOf(3, 4, "Half there"))).toEqual({
      text: "rgb(255 255 255 / 0.498)",
      outline: "rgb(0 0 0)",
    });
    expect(coloursOf(cueOf(5, 6, "Vanishing"))).toEqual({
      text: "rgb(255 255 255)",
      outline: "rgb(0 0 0)",
    });
  });
});
