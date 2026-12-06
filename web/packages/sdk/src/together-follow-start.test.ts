// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { noRight } from "./together.ts";
import { checkDriftEveryMs } from "./together-follow.ts";
import { catchUpLeadKept } from "./together-load-speed.ts";
import {
  FakeMedia,
  fakeConnection,
  paused,
  followGroup,
  stopEveryFollower,
} from "./test-follow.ts";

let monotonicNowMs = 0;
const monotonicMs = (): number => monotonicNowMs;

beforeEach(() => {
  vi.useFakeTimers();
  monotonicNowMs = 0;
});

afterEach(() => {
  stopEveryFollower();
  vi.useRealTimers();
});

// A Watch Together viewer's start asks a point ahead of its playing group, by the lead its last
// catch-up measured, and waits where it began for the group to arrive (D628 §4).
describe("a viewer's start ahead of its group", () => {
  it("waits paused where it began for the group, and plays on from there as the group arrives", () => {
    const media = new FakeMedia();
    media.currentTime = 62; // the chunk the core answered, 2 s ahead of the group
    media.loaded = [[62, 70]];
    const { connection } = fakeConnection({ ...paused, state: "playing" });
    followGroup(media, connection, {
      fileId: 5,
      leads: noRight,
      monotonicMs,
      startsAheadAtMs: 62_000,
    });
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(media.paused).toBe(true); // not nudged slower nor sought back to the group
    expect(media.currentTime).toBe(62);
    monotonicNowMs = 1950;
    vi.advanceTimersByTime(checkDriftEveryMs);
    expect(media.paused).toBe(false); // the group arrived
    expect(media.currentTime).toBe(62);
  });

  it("keeps the lead its catch-up measured for the next start to ask by, none before one measured", () => {
    const media = new FakeMedia();
    const { connection } = fakeConnection({ ...paused, state: "playing" });
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    expect(catchUpLeadKept()).toBeUndefined(); // its first seek, with no load timed yet
    media.loaded = [[0, 1]];
    media.readyState = 2;
    media.fire("seeking");
    monotonicNowMs = 2000; // its seek took 2 s to load
    media.currentTime = 0;
    media.readyState = 4;
    media.fire("canplay");
    expect(media.currentTime).toBe(62 + 2);
    expect(catchUpLeadKept()).toBe(2000);
  });
});
