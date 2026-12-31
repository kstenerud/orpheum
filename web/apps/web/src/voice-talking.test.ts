// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning, type RosterMember } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { feedSession, readSessionState } from "./session-store.ts";
import { followOthersTalking, heardTalking } from "./voice-talking.ts";

function member(id: number, name: string): RosterMember {
  return { id, name, joinOrder: id - 1, isHost: id === 1, devices: [] };
}

/** Ann (1) and Cy (3), heard by this tab's Bo (2). */
const snapshot: TogetherSnapshot = {
  status: "connected",
  memberId: 2,
  isHost: false,
  rights: noRight,
  group: undefined,
  groupReceivedMonoMs: 0,
  groupPlacedByRttMs: undefined,
  roster: [member(1, "Ann"), member(2, "Bo"), member(3, "Cy")],
  endReason: undefined,
  minimumRttMs: undefined,
  lastRejectionCode: undefined,
  answersHeard: 0,
  tracks: [],
  tuning: startingTuning,
};

let levels = new Map<number, number>();
let stops: (() => void)[] = [];

/** Who the store says talks: Ann's, Bo's and Cy's isTalking. */
function talking(): (boolean | undefined)[] | undefined {
  return readSessionState("guest")?.people.map((each) => each.isTalking);
}

beforeEach(() => {
  vi.useFakeTimers();
  levels = new Map([
    [1, 0],
    [3, 0],
  ]);
  stops.push(feedSession("guest", { subscribe: () => () => undefined, snapshot: () => snapshot }));
  stops.push(
    followOthersTalking("guest", { readHeardLevels: () => Promise.resolve(levels) }, () =>
      Date.now(),
    ),
  );
});

afterEach(() => {
  for (const stop of stops.reverse()) {
    stop();
  }
  stops = [];
  vi.useRealTimers();
});

describe("who of the others talks, as this tab hears them (D742 §1)", () => {
  it("lights another as their voice comes louder than the threshold, and not at or below it", async () => {
    levels.set(1, heardTalking.threshold);
    levels.set(3, heardTalking.threshold + 0.01);
    await vi.advanceTimersByTimeAsync(heardTalking.readEveryMs);

    expect(talking()).toEqual([false, false, true]);
  });

  it("holds another lit for the hold after their voice falls quiet, then lets them go", async () => {
    levels.set(3, 0.2);
    await vi.advanceTimersByTimeAsync(heardTalking.readEveryMs);
    levels.set(3, 0);

    await vi.advanceTimersByTimeAsync(heardTalking.holdMs - heardTalking.readEveryMs);
    expect(talking()).toEqual([false, false, true]);
    await vi.advanceTimersByTimeAsync(heardTalking.readEveryMs);
    expect(talking()).toEqual([false, false, false]);
  });

  it("knows nobody's talk once it stops", async () => {
    levels.set(3, 0.2);
    await vi.advanceTimersByTimeAsync(heardTalking.readEveryMs);

    stops.pop()?.();

    expect(talking()).toEqual([undefined, false, undefined]);
  });
});
