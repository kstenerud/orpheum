// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { resumes, startAt } from "./router.ts";
import { entersPlay } from "./navigation.ts";
import { startStepFields } from "./play-state-video-events.ts";
import {
  noteScreenCodeLoaded,
  noteStartEntered,
  noteStartMounted,
  takeStartMarks,
} from "./start-marks.ts";

describe("where a start's time went before it asked (the owner, 2026-12-06)", () => {
  it("says the way's time to the ask, the Play code's load after the way began, and the mount", () => {
    noteScreenCodeLoaded("play", 50, 400);
    noteScreenCodeLoaded("title", 0, 1000);
    noteStartEntered(100);
    noteStartMounted(80); // a page kept from before the way began
    noteStartMounted(450);
    // A warm-up asked before the press leaves the marks to the start the press makes.
    expect(takeStartMarks(90)).toBeUndefined();
    expect(takeStartMarks(500)).toEqual({
      pressedBeforeAskMs: 400,
      screenCodeMs: 300,
      mountedBeforeAskMs: 50,
    });
    // Taken once: a start made again in place has no way of its own.
    expect(takeStartMarks(600)).toBeUndefined();
  });

  it("says a Play code loaded before the way began took nothing", () => {
    noteScreenCodeLoaded("play", 10, 20);
    noteStartEntered(100);
    expect(takeStartMarks(350)).toEqual({ pressedBeforeAskMs: 250, screenCodeMs: 0 });
  });

  it("begins a way at a route's change to a Play page, or to another film's", () => {
    const play = (fileId: number) => ({ screen: "play" as const, fileId, start: resumes });
    expect(entersPlay({ screen: "home" }, play(1))).toBe(true);
    expect(entersPlay(play(1), play(2))).toBe(true);
    expect(entersPlay(play(1), { ...play(1), start: startAt(5000) })).toBe(false);
    expect(entersPlay(play(1), { screen: "home" })).toBe(false);
  });
});

describe("where a start's time went after it asked (the owner, 2026-12-06)", () => {
  const times = {
    askedMs: 1000,
    decidedMs: 1200,
    beforeAsk: { pressedBeforeAskMs: 300, screenCodeMs: 0 },
  };

  it("says a chunked start's steps from its ask, and its first chunk's own load", () => {
    expect(
      startStepFields(
        times,
        {
          manifestMs: 1300,
          firstFragmentMs: 1600.4,
          firstFragmentLoadMs: 250.6,
          firstAppendMs: 1700,
        },
        1900,
      ),
    ).toEqual({
      pressedBeforeAskMs: 300,
      screenCodeMs: 0,
      manifestAfterMs: 300,
      firstFragmentAfterMs: 600,
      firstFragmentLoadMs: 251,
      firstAppendAfterMs: 700,
    });
  });

  it("says when its first media chunk was first asked for, and when its last stream's first came", () => {
    expect(
      startStepFields(
        { askedMs: 1000, decidedMs: 1100 },
        { firstFragmentAskedMs: 1140.2, firstFragmentMs: 2450, lastFirstFragmentMs: 3690.6 },
        undefined,
      ),
    ).toEqual({
      firstFragmentAskedAfterMs: 140,
      firstFragmentAfterMs: 1450,
      lastFirstFragmentAfterMs: 2691,
    });
  });

  it("says a direct start's metadata, and no step it did not reach", () => {
    expect(startStepFields({ askedMs: 1000, decidedMs: 1100 }, undefined, 1450)).toEqual({
      metadataAfterMs: 450,
    });
    expect(startStepFields({ askedMs: 1000, decidedMs: 1100 }, { manifestMs: 1200 }, 1450)).toEqual(
      {
        manifestAfterMs: 200,
      },
    );
  });
});
