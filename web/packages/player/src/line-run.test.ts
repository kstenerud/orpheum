// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { placedChangeOf } from "./line-animation.ts";
import type { LineInRun } from "./line-run.ts";
import { drawPageCaption } from "./page-caption.ts";
import { simpleLineOfCue } from "./simple-cue.ts";
import { nthLineKey, simpleLineKey, simpleLinesOf, type SimpleLine } from "./subtitle-styling.ts";
import {
  playingVideoOnPage,
  recordAnimations,
  trackOf,
  withoutAnimate,
  fakeClock,
} from "./test-caption.ts";

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

/** A script whose frame is 384 by 288, of one white style, and these events. */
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

/** A Dialogue of text from start to end, each a time of the first minute as "ss.cc". */
const said = (start: string, end: string, text: string): string =>
  `Dialogue: 0,0:00:${start},0:00:${end},Default,,0,0,0,,${text}`;

/** A cue of words from startTime to endTime, as the browser holds one. */
const cueOf = (startTime: number, endTime: number, text: string): object => ({
  getCueAsHTML: () => {
    const parts = document.createDocumentFragment();
    parts.append(text);
    return parts;
  },
  text,
  startTime,
  endTime,
});

/** The run of each of the cues of a track of events, in the order of their starts. */
function runsOf(events: string[], cues: object[]): (LineInRun | undefined)[] {
  const simple = simpleLinesOf(scriptOf(...events));
  return cues.map((cue) => {
    const drawn = simpleLineOfCue(cue, simple, cues)?.drawn;
    return drawn?.kind === "drawn" ? drawn.at?.run : undefined;
  });
}

describe("a run of lines Simple reads as one (D704 §1)", () => {
  it("joins lines of the same words and look that follow each other with no gap, each at its point, by their times from the run's start", () => {
    const runs = runsOf(
      [
        said("01.00", "01.04", "{\\pos(96,72)}sign"),
        said("01.04", "01.08", "{\\pos(192,72)}sign"),
        said("01.08", "01.13", "{\\pos(288,144)}sign"),
      ],
      [cueOf(1, 1.04, "sign"), cueOf(1.04, 1.08, "sign"), cueOf(1.08, 1.13, "sign")],
    );
    expect(runs[0]?.points).toEqual([
      { seconds: 0, x: 0.25, y: 0.25 },
      { seconds: 0.04, x: 0.5, y: 0.25 },
      { seconds: 0.08, x: 0.75, y: 0.5 },
    ]);
    expect(runs.map((run) => run?.startsAt)).toEqual([0, 0.04, 0.08]);
    expect(runs[1]?.points).toBe(runs[0]?.points);
    expect(runs[2]?.points).toBe(runs[0]?.points);
  });

  it("joins no line to one it does not follow at once, nor to one of other words or another colour, nor one that moves", () => {
    const cues = [cueOf(1, 1.04, "sign"), cueOf(1.05, 1.08, "sign")];
    const apart = [
      said("01.00", "01.04", "{\\pos(96,72)}sign"),
      said("01.05", "01.08", "{\\pos(192,72)}sign"),
    ];
    expect(runsOf(apart, cues)).toEqual([undefined, undefined]);
    const following = (first: string, second: string, words = "sign"): unknown[] =>
      runsOf(
        [said("01.00", "01.04", first), said("01.04", "01.08", second)],
        [cueOf(1, 1.04, "sign"), cueOf(1.04, 1.08, words)],
      );
    expect(following("{\\pos(96,72)}sign", "{\\pos(192,72)}sign")).not.toContain(undefined);
    expect(following("{\\pos(96,72)}sign", "{\\pos(192,72)}other", "other")).toEqual([
      undefined,
      undefined,
    ]);
    expect(following("{\\pos(96,72)}sign", "{\\pos(192,72)\\c&H0000FF&}sign")).toEqual([
      undefined,
      undefined,
    ]);
    expect(following("{\\pos(96,72)}sign", "{\\move(192,72,200,72)}sign")).toEqual([
      undefined,
      undefined,
    ]);
    expect(following("{\\an8}sign", "{\\an8}sign")).toEqual([undefined, undefined]);
  });
});

/** A run of three points, a 25th of a second apart, and a line of it starting at startsAt. */
const points = [
  { seconds: 0, x: 0.1, y: 0.2 },
  { seconds: 0.04, x: 0.2, y: 0.2 },
  { seconds: 0.08, x: 0.3, y: 0.4 },
];

describe("a run's steps as the browser animates them (D704 §1)", () => {
  it("jumps to each point at its time from where the line stands as it is drawn, and holds the last", () => {
    const change = placedChangeOf(
      { at: { x: 0.2, y: 0.2, run: { points, startsAt: 0.04 } }, turn: undefined },
      { seconds: 0.04, picture: { width: 1000, height: 500 }, anchor: "translate(0%, 0%)" },
    );
    expect(change?.durationMs).toBeCloseTo(80);
    expect(change?.keyframes.map((keyframe) => [keyframe.offset, keyframe["transform"]])).toEqual([
      [0, "translate(-100px, 0px) rotate(0deg) translate(0%, 0%)"],
      [0.5, "translate(-100px, 0px) rotate(0deg) translate(0%, 0%)"],
      [0.5, "translate(0px, 0px) rotate(0deg) translate(0%, 0%)"],
      [1, "translate(0px, 0px) rotate(0deg) translate(0%, 0%)"],
      [1, "translate(100px, 100px) rotate(0deg) translate(0%, 0%)"],
    ]);
  });
});

describe("the page's caption draws a run as one line (D704 §1)", () => {
  const lineAt = (index: number): SimpleLine => {
    const point = points[index] ?? { seconds: 0, x: 0, y: 0 };
    return {
      kind: "drawn",
      shown: undefined,
      at: { x: point.x, y: point.y, alignment: 7, run: { points, startsAt: point.seconds } },
    };
  };
  // Cues of 4, 4 and 5 hundredths, 30 s after the file's times, as an offset moves them.
  const cues = [cueOf(30, 30.04, "sign"), cueOf(30.04, 30.08, "sign"), cueOf(30.08, 30.13, "sign")];
  const simple = new Map([
    [simpleLineKey(4, "sign"), lineAt(0)],
    [nthLineKey(simpleLineKey(4, "sign"), 1), lineAt(1)],
    [simpleLineKey(5, "sign"), lineAt(2)],
  ]);
  const placedLines = (): HTMLElement[] => [
    ...document.querySelectorAll<HTMLElement>(".test-caption--placed"),
  ];
  const drawn = (): {
    video: ReturnType<typeof playingVideoOnPage>;
    track: ReturnType<typeof trackOf>;
    caption: ReturnType<typeof drawPageCaption>;
  } => {
    // The page's clock goes on with the video's time, which the caption counts by (D708 §1).
    vi.useFakeTimers(fakeClock);
    const video = playingVideoOnPage();
    const track = trackOf(cues);
    const caption = drawPageCaption(video, track, { className: "test-caption", simple });
    return { video, track, caption };
  };

  it("keeps one element through the run's cues, its steps given to the browser once, by the run's start", () => {
    const animations = recordAnimations();
    try {
      const { video, track } = drawn();
      video.at(30.04);
      track.set([cues[1] ?? {}]);
      const [line] = placedLines();
      expect(animations.started).toHaveLength(1);
      expect(animations.started[0]?.currentTime).toBeCloseTo(40);
      video.at(30.08);
      vi.advanceTimersByTime(40);
      track.set([cues[2] ?? {}]);
      expect(placedLines()).toEqual([line]);
      expect(animations.started).toHaveLength(1);
      // Past the run's last cue.
      video.at(30.13);
      vi.advanceTimersByTime(50);
      track.set([]);
      expect(placedLines()).toEqual([]);
    } finally {
      animations.restore();
    }
  });

  it("stands the line at the point due at the video's time where the browser animates nothing", () => {
    const restore = withoutAnimate();
    try {
      const { video, track } = drawn();
      video.at(30);
      track.set([cues[0] ?? {}]);
      const [line] = placedLines();
      expect(line?.style.left).toBe("100px");
      video.at(30.09);
      vi.advanceTimersByTime(90);
      track.set([cues[2] ?? {}]);
      expect(placedLines()).toEqual([line]);
      expect([line?.style.left, line?.style.top]).toEqual(["300px", "200px"]);
    } finally {
      restore();
    }
  });
});
