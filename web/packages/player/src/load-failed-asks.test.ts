// SPDX-License-Identifier: MPL-2.0

import {
  mediaBackAfterFailureMs,
  reopenAtMostEveryMs,
  type ReopenAt,
} from "@orpheum/sdk/playback-reopen";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LoadFailedAsks, loadFailedAsksAtMost } from "./load-failed-asks.ts";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Asks over a clock the test moves, with what they asked, in order. */
function asksOf(): { readonly asks: LoadFailedAsks; readonly asked: number[] } {
  const asked: number[] = [];
  const asks = new LoadFailedAsks(
    () => Date.now(),
    (at: ReopenAt) => asked.push(at.positionMs),
  );
  return { asks, asked };
}

describe("a film's playback asked again after a load failed for good (playback-assembled-once.md phase 3c)", () => {
  it("asks at once after the first, and after one that played on, else after a short wait", () => {
    const { asks, asked } = asksOf();
    asks.failed({ positionMs: 1000, isPaused: false });
    vi.advanceTimersByTime(0);
    expect(asked).toEqual([1000]);
    asks.failed({ positionMs: 2000, isPaused: false });
    vi.advanceTimersByTime(mediaBackAfterFailureMs - 1);
    expect(asked).toEqual([1000]);
    vi.advanceTimersByTime(1);
    expect(asked).toEqual([1000, 2000]);
    vi.advanceTimersByTime(reopenAtMostEveryMs);
    asks.failed({ positionMs: 3000, isPaused: false });
    vi.advanceTimersByTime(0);
    expect(asked).toEqual([1000, 2000, 3000]);
  });

  it(`asks at most ${String(loadFailedAsksAtMost)} times, and takes no other while one waits`, () => {
    const { asks, asked } = asksOf();
    asks.failed({ positionMs: 1000, isPaused: false });
    asks.failed({ positionMs: 1500, isPaused: false });
    vi.runAllTimers();
    for (const positionMs of [2000, 3000, 4000]) {
      asks.failed({ positionMs, isPaused: false });
      vi.runAllTimers();
    }
    expect(asked).toEqual([1000, 2000, 3000]);
  });

  it("asks nothing once stopped, the one waiting included", () => {
    const { asks, asked } = asksOf();
    asks.failed({ positionMs: 1000, isPaused: false });
    asks.stop();
    asks.failed({ positionMs: 2000, isPaused: false });
    vi.runAllTimers();
    expect(asked).toEqual([]);
  });
});
