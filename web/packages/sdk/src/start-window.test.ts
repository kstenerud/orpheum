// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  soloStartWindow,
  startPlaceOf,
  startWindowCauseOf,
  startWindowOf,
  windowAskedFor,
  type StartPlace,
  type StartWindow,
  type StartWindowCause,
} from "./start-window.ts";

/** A film 100 minutes long, in ms. */
const filmMs = 6_000_000;

describe("a start's window by what caused it (D633)", () => {
  it("asks each row of the owner's table", () => {
    const cases: readonly (readonly [string, StartWindowCause, StartPlace, StartWindow])[] = [
      ["a resume, the core's place", "resume", {}, { startBehindMs: 3000, startAheadMs: 0 }],
      [
        "a resume from a place the page knows",
        "resume",
        { pointMs: 600_000, durationMs: filmMs },
        { startBehindMs: 3000, startAheadMs: 0 },
      ],
      [
        "a place the person picked",
        "placePicked",
        { pointMs: 600_000, durationMs: filmMs },
        { startBehindMs: 3000, startAheadMs: 0 },
      ],
      [
        "a restart in the middle of play",
        "restartMidPlay",
        { pointMs: 600_000, durationMs: filmMs },
        { startBehindMs: 500, startAheadMs: 0 },
      ],
      [
        "a restart in the middle of play, its place the core's",
        "restartMidPlay",
        {},
        { startBehindMs: 500, startAheadMs: 0 },
      ],
      [
        "a restart after a stall or a give-up",
        "restartAfterStall",
        { pointMs: 600_000 },
        { startBehindMs: 3000, startAheadMs: 0 },
      ],
      [
        "a restart after a stall, its place the core's",
        "restartAfterStall",
        {},
        { startBehindMs: 3000, startAheadMs: 0 },
      ],
      [
        "start over, at 0:00",
        "placePicked",
        { pointMs: 0 },
        { startBehindMs: 0, startAheadMs: 500 },
      ],
      [
        "a restart within 3 s of the film's start, back to 0",
        "restartMidPlay",
        { pointMs: 2400 },
        { startBehindMs: 2400, startAheadMs: 500 },
      ],
      [
        "a place picked 3 s in, past the start's row",
        "placePicked",
        { pointMs: 3000 },
        { startBehindMs: 3000, startAheadMs: 0 },
      ],
      [
        "a resume within 0.5 s of the film's end",
        "resume",
        { pointMs: filmMs - 500, durationMs: filmMs },
        { startBehindMs: 3000, startAheadMs: 0 },
      ],
      [
        "a restart in the middle of play within 0.5 s of the end",
        "restartMidPlay",
        { pointMs: filmMs - 200, durationMs: filmMs },
        { startBehindMs: 3000, startAheadMs: 0 },
      ],
      [
        "a resume 0.6 s from the end, past the end's row",
        "resume",
        { pointMs: filmMs - 600, durationMs: filmMs },
        { startBehindMs: 3000, startAheadMs: 0 },
      ],
    ];
    for (const [name, cause, place, want] of cases) {
      expect(startWindowOf(cause, place), name).toEqual(want);
    }
  });

  it("never goes behind a skip's end the start lands at: the skip's end is the floor", () => {
    const cases: readonly (readonly [string, StartPlace, StartWindow])[] = [
      [
        "at the skip's end",
        { pointMs: 95_000, skipEndMs: 95_000 },
        { startBehindMs: 0, startAheadMs: 0 },
      ],
      [
        "1.2 s past the skip's end",
        { pointMs: 96_200, skipEndMs: 95_000 },
        { startBehindMs: 1200, startAheadMs: 0 },
      ],
      [
        "further past it than 3 s, the cause's own",
        { pointMs: 120_000, skipEndMs: 95_000 },
        { startBehindMs: 3000, startAheadMs: 0 },
      ],
      [
        "near the film's start, past a skip ending at 1 s",
        { pointMs: 1800, skipEndMs: 1000 },
        { startBehindMs: 800, startAheadMs: 500 },
      ],
    ];
    for (const [name, place, want] of cases) {
      expect(startWindowOf("placePicked", place), name).toEqual(want);
    }
  });

  it("names the window of every cause a page asks with", () => {
    const cases: readonly (readonly [
      Parameters<typeof startWindowCauseOf>[0],
      StartWindowCause,
    ])[] = [
      ["filmPage", "resume"],
      ["upNext", "resume"],
      ["playPage", "resume"],
      ["warmUpStale", "resume"],
      ["warmUpOffLadder", "resume"],
      ["warmUpFailed", "resume"],
      ["castOver", "placePicked"],
      ["subtitleFetched", "restartMidPlay"],
      ["audioChosen", "restartMidPlay"],
      ["originalChosen", "restartMidPlay"],
      ["linkCarriesOriginal", "restartMidPlay"],
      ["boostChosen", "restartMidPlay"],
      ["soundRangeModeChosen", "restartMidPlay"],
      ["raiseWanted", "restartMidPlay"],
      ["dataCapStarted", "restartMidPlay"],
      ["castTakenBack", "restartMidPlay"],
      ["playbackGone", "restartAfterStall"],
      ["ownPictureGivenUp", "restartAfterStall"],
      ["ownSoundGivenUp", "restartAfterStall"],
      ["mediaBack", "restartAfterStall"],
    ];
    for (const [cause, want] of cases) {
      expect(startWindowCauseOf(cause), cause).toBe(want);
    }
  });

  it("asks a page's ask by its cause, its point and the film's length", () => {
    expect(windowAskedFor({ cause: "playPage" })).toEqual(soloStartWindow);
    expect(windowAskedFor({ cause: "audioChosen", startPositionMs: 90_500 })).toEqual({
      startBehindMs: 500,
      startAheadMs: 0,
    });
    // A cast taken back plays on half a second back from where the television stood (the owner,
    // 2026-12-07), not as a place picked.
    expect(windowAskedFor({ cause: "castTakenBack", startPositionMs: 1_200_000 })).toEqual({
      startBehindMs: 500,
      startAheadMs: 0,
    });
    expect(windowAskedFor({ cause: "upNext", startPositionMs: 0 })).toEqual({
      startBehindMs: 0,
      startAheadMs: 500,
    });
    expect(
      windowAskedFor({
        cause: "subtitleFetched",
        startPositionMs: filmMs - 100,
        durationMs: filmMs,
      }),
    ).toEqual({ startBehindMs: 3000, startAheadMs: 0 });
  });
});

describe("where a start at the page's place plays from (D633)", () => {
  it("plays from the chunk start the core answered where it lies in the window, else from the place", () => {
    const midPlay = { startBehindMs: 500, startAheadMs: 0 };
    expect(startPlaceOf(90_500, midPlay, 90_000)).toBe(90_000);
    // The chunk holding the place began 4.5 s back, further than a restart in the middle of play goes.
    expect(startPlaceOf(94_500, midPlay, 90_000)).toBe(94_500);
    expect(startPlaceOf(0, { startBehindMs: 0, startAheadMs: 500 }, 0)).toBe(0);
    expect(startPlaceOf(302_500, { startBehindMs: 3000, startAheadMs: 0 }, 300_000)).toBe(300_000);
  });
});
