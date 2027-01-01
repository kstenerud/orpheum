// SPDX-License-Identifier: MPL-2.0

/**
 * How a following player copes with what particular browsers do: refusing a film's sound without a
 * recent tap, and losing time whenever its rate goes back to its group's (Safari, WebKit 163433).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FakeMedia,
  fakeConnection,
  paused,
  followGroup,
  stopEveryFollower,
} from "./test-follow.ts";
import { noRight, startingTuning } from "./together.ts";
import { checkDriftEveryMs } from "./together-follow.ts";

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

describe("a following player the browser will not start with sound", () => {
  it("plays muted when its group plays, as playOrPlayMuted does", async () => {
    const media = new FakeMedia();
    media.play = function refusingSound(this: FakeMedia): Promise<void> {
      if (!this.muted) {
        return Promise.reject(new DOMException("no recent tap", "NotAllowedError"));
      }
      this.paused = false;
      return Promise.resolve();
    };
    const { connection } = fakeConnection({ ...paused, state: "playing" });
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    await vi.waitFor(() => {
      expect(media.paused).toBe(false);
    });
    expect(media.muted).toBe(true);
  });
});

describe("a following player that loses time whenever its rate goes back to its group's", () => {
  it("learns the loss, and is nudged a few times in a minute, not every other second", () => {
    const media = new FakeMedia();
    // As an iPhone's does: 220 ms lost each time a nudge ends (the owner's tests, 2026-10-08).
    let rate = 1;
    Object.defineProperty(media, "playbackRate", {
      get: () => rate,
      set: (next: number) => {
        if (rate !== 1 && next === 1) {
          media.currentTime -= 0.22;
        }
        rate = next;
      },
    });
    const { connection, setGroup, notes } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    media.currentTime = 59.6; // 400 ms behind
    for (let second = 0; second < 60; second++) {
      monotonicNowMs += checkDriftEveryMs;
      media.currentTime += (rate * checkDriftEveryMs) / 1000;
      vi.advanceTimersByTime(checkDriftEveryMs);
    }
    const nudgedAtMs = notes.flatMap((note) => (note.kind === "nudged" ? [note.positionMs] : []));
    expect(nudgedAtMs.length).toBeLessThanOrEqual(8);
    // In step after the first returns taught it the loss: no nudge in the last 40 s.
    expect(Math.max(...nudgedAtMs)).toBeLessThan(80_000);
    const expectedSeconds = 60 + (monotonicNowMs - 1000) / 1000;
    expect(Math.abs(expectedSeconds - media.currentTime)).toBeLessThanOrEqual(
      startingTuning.leaveDriftUpToMs / 1000,
    );
  });
});

describe("a following player whose rate's returns cost it more than the drift left alone", () => {
  it("corrects by seeks alone, each aimed past the group by what its seeks lose (D268 §2)", () => {
    const media = new FakeMedia();
    // As an iPhone's does: 220 ms lost each time a nudge ends, and each seek landing 200 ms short.
    let rate = 1;
    let positionSeconds = 0;
    /** How far past the group each seek aimed, in ms. */
    const aimsPastMs: number[] = [];
    Object.defineProperty(media, "playbackRate", {
      get: () => rate,
      set: (next: number) => {
        if (rate !== 1 && next === 1) {
          positionSeconds -= 0.22;
        }
        rate = next;
      },
    });
    Object.defineProperty(media, "currentTime", {
      get: () => positionSeconds,
      set: (toSeconds: number) => {
        aimsPastMs.push(Math.round((toSeconds - expectedSeconds()) * 1000));
        positionSeconds = toSeconds - 0.2;
      },
    });
    const expectedSeconds = (): number => 60 + Math.max(0, monotonicNowMs - 1000) / 1000;
    const { connection, setGroup, notes } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    positionSeconds = 59.6; // 400 ms behind
    aimsPastMs.length = 0; // the hold's seek, before it played
    for (let second = 1; second <= 60; second++) {
      monotonicNowMs += checkDriftEveryMs;
      positionSeconds += (rate * checkDriftEveryMs) / 1000;
      if (second === 30 || second === 45) {
        positionSeconds -= 0.6; // a hiccup: 600 ms lost
      }
      vi.advanceTimersByTime(checkDriftEveryMs);
    }
    const kinds = notes.map((note) => note.kind);
    const switchedAt = kinds.indexOf("correctsBySeeks");
    expect(notes[switchedAt]).toEqual({ kind: "correctsBySeeks", returnCostMs: 220 });
    expect(kinds.slice(switchedAt).filter((kind) => kind === "nudged")).toEqual([]);
    const skips = notes.flatMap((note) =>
      note.kind === "sought" && note.why === "skip" ? [note] : [],
    );
    expect(skips).toHaveLength(2);
    // The first skip aims at the group and lands 200 ms short; the second aims 200 ms past it.
    expect(aimsPastMs).toEqual([0, 200]);
    expect(Math.abs(expectedSeconds() - positionSeconds)).toBeLessThan(0.05);
  });

  it("tells the core the drift its seeks leave alone once it corrects by them, the number they act on (D911 §1)", () => {
    const media = new FakeMedia();
    // As an iPhone's does: 220 ms lost each time a nudge ends (the owner's tests, 2026-10-08).
    let rate = 1;
    Object.defineProperty(media, "playbackRate", {
      get: () => rate,
      set: (next: number) => {
        if (rate !== 1 && next === 1) {
          media.currentTime -= 0.22;
        }
        rate = next;
      },
    });
    const { connection, setGroup, notes, reports } = fakeConnection(paused);
    followGroup(media, connection, { fileId: 5, leads: noRight, monotonicMs });
    monotonicNowMs = 1000;
    setGroup({ ...paused, state: "playing" }, 1000);
    connection.reportState();
    expect(reports.at(-1)?.leavesDriftUpToMs).toBe(startingTuning.leaveDriftUpToMs);
    media.currentTime = 59.6; // 400 ms behind
    for (let second = 0; second < 60; second++) {
      monotonicNowMs += checkDriftEveryMs;
      media.currentTime += (rate * checkDriftEveryMs) / 1000;
      vi.advanceTimersByTime(checkDriftEveryMs);
    }
    expect(notes.some((note) => note.kind === "correctsBySeeks")).toBe(true);
    connection.reportState();
    expect(reports.at(-1)?.leavesDriftUpToMs).toBe(startingTuning.seekOnlyLeaveDriftUpToMs);
  });
});
