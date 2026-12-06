// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning, type GroupView, type TogetherSnapshot } from "@orpheum/sdk";
import { describe, expect, it } from "vitest";

import {
  firstJoinLeadMs,
  startAheadOfPointMs,
  startWindowAtMostMs,
  viewersStartOf,
  viewersStartPlace,
} from "./together-start.ts";
import { soloStartWindow } from "./watching.ts";

/** A viewer's snapshot of its group, in state at 600 s as it arrived at 0 ms. */
function groupAt600s(state: GroupView["state"]): TogetherSnapshot {
  return {
    status: "connected",
    memberId: 2,
    deviceId: 8,
    isHost: false,
    rights: noRight,
    group: {
      state,
      positionMs: 600_000,
      rate: 1,
      fileId: 5,
      event: undefined,
      seekedFromMs: 0,
      byMemberId: undefined,
      isHeldPlaying: false,
    },
    groupReceivedAtMs: 0,
    groupPlacedByRttMs: undefined,
    roster: [],
    endReason: undefined,
    minimumRttMs: undefined,
    lastRejectionCode: undefined,
    answersHeard: 0,
    tuning: startingTuning,
  };
}

describe("a Watch Together viewer's start (D628 §4)", () => {
  it("first joining a playing group, asks 2 s ahead of where it is now, its window back to the group and 8 s ahead", () => {
    const start = viewersStartOf(groupAt600s("playing"), 1500, undefined);
    expect(start).toEqual({
      asked: { startPointMs: 603_500, startBehindMs: 2000, startAheadMs: 8000 },
      isAheadOfPlayingGroup: true,
    });
    expect(firstJoinLeadMs + startAheadOfPointMs).toBe(startWindowAtMostMs);
  });

  it("starting again, asks ahead by the lead its catch-up measured, its window at most 10 s wide", () => {
    expect(viewersStartOf(groupAt600s("playing"), 0, 4200).asked).toEqual({
      startPointMs: 604_200,
      startBehindMs: 4200,
      startAheadMs: 5800,
    });
    expect(viewersStartOf(groupAt600s("playing"), 0, 12_000).asked).toEqual({
      startPointMs: 612_000,
      startBehindMs: startWindowAtMostMs,
      startAheadMs: 0,
    });
  });

  it("with its group paused, asks where the group is in a person's own window, whatever lead it kept", () => {
    expect(viewersStartOf(groupAt600s("paused"), 1500, 4200)).toEqual({
      asked: { startPointMs: 600_000, ...soloStartWindow },
      isAheadOfPlayingGroup: false,
    });
  });

  it("begins at the place the core answered, and waits there only where it asked ahead of a playing group", () => {
    const playing = viewersStartOf(groupAt600s("playing"), 0, undefined);
    expect(viewersStartPlace(playing, 610_000)).toEqual({
      ladderStartMs: 610_000,
      startsAheadAtMs: 610_000,
    });
    const paused = viewersStartOf(groupAt600s("paused"), 0, undefined);
    expect(viewersStartPlace(paused, 590_000)).toEqual({
      ladderStartMs: 590_000,
      startsAheadAtMs: undefined,
    });
  });
});
