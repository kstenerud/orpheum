// SPDX-License-Identifier: MPL-2.0

import { soloStartWindow } from "@orpheum/sdk/start-window";
import { noRight, startingTuning, type GroupView } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { describe, expect, it } from "vitest";

import {
  firstJoinLeadMs,
  startAheadOfPointMs,
  startLeadAtLeastMs,
  startLeadAtMostMs,
  startLeadMarginMs,
  startLeadOf,
  startWindowAtMostMs,
  viewersStartOf,
  viewersStartPlace,
} from "./together-start.ts";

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
    groupReceivedMonoMs: 0,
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

  it("asks ahead by what its device's last starts needed and half a second, its window at most 10 s wide (D631 §3)", () => {
    expect(viewersStartOf(groupAt600s("playing"), 0, 3700).asked).toEqual({
      startPointMs: 604_200,
      startBehindMs: 4200,
      startAheadMs: 5800,
    });
    expect(viewersStartOf(groupAt600s("playing"), 0, 12_000).asked).toEqual({
      startPointMs: 608_000,
      startBehindMs: startLeadAtMostMs,
      startAheadMs: startWindowAtMostMs - startLeadAtMostMs,
    });
  });

  it("asks at least 1 s ahead however fast its device's starts were (D631 §3)", () => {
    expect(viewersStartOf(groupAt600s("playing"), 0, 200).asked).toEqual({
      startPointMs: 601_000,
      startBehindMs: startLeadAtLeastMs,
      startAheadMs: startAheadOfPointMs,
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
      ladderStartPositionMs: 610_000,
      aheadStartPositionMs: 610_000,
    });
    const paused = viewersStartOf(groupAt600s("paused"), 0, undefined);
    expect(viewersStartPlace(paused, 590_000)).toEqual({
      ladderStartPositionMs: 590_000,
      aheadStartPositionMs: undefined,
    });
  });
});

describe("how far ahead of its playing group a viewer's start asks (D631 §3)", () => {
  it("is what the device's starts needed and the margin, between 1 s and 8 s", () => {
    expect(startLeadMarginMs).toBe(500);
    expect(startLeadOf(2000)).toBe(2500);
    expect(startLeadOf(0)).toBe(startLeadAtLeastMs);
    expect(startLeadOf(499)).toBe(startLeadAtLeastMs);
    expect(startLeadOf(7500)).toBe(startLeadAtMostMs);
    expect(startLeadOf(30_000)).toBe(startLeadAtMostMs);
  });

  it("is 2 s on a device that has measured no start", () => {
    expect(startLeadOf(undefined)).toBe(firstJoinLeadMs);
    expect(firstJoinLeadMs).toBe(2000);
  });
});
