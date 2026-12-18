// SPDX-License-Identifier: MPL-2.0

import { afterEach, expect, it, vi } from "vitest";

import { measuredAtRest } from "./test-at-rest.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Frames this test draws itself, only when a callback asked for one, each laying the page out one
 * step further: what the page measures is the frames drawn so far, up to `laidOutAfter`.
 */
function framesOnRequest(laidOutAfter: number): {
  readonly measure: () => number;
  readonly stop: () => void;
} {
  let asked: FrameRequestCallback[] = [];
  let drawn = 0;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    asked.push(callback);
    return asked.length;
  });
  const drawing = setInterval(() => {
    const due = asked;
    asked = [];
    if (due.length === 0) {
      return;
    }
    drawn += 1;
    for (const callback of due) {
      callback(performance.now());
    }
  }, 10);
  return {
    measure: () => Math.min(drawn, laidOutAfter),
    stop: () => {
      clearInterval(drawing);
    },
  };
}

it("takes a page as at rest only once its readings agree over frames drawn, not over a timer's ticks with none between", async () => {
  const frames = framesOnRequest(2);
  try {
    // With no frame drawn the page reads 0 at every tick: two readings a timer apart agreed on the
    // page before its layout (check-pr-time-2026-12-18.md §3, item 2).
    expect(await measuredAtRest(expect, frames.measure)).toBe(2);
  } finally {
    frames.stop();
  }
});

it("reads no rest from fewer than three frames that agree", async () => {
  const readings: number[] = [];
  const frames = framesOnRequest(4);
  try {
    await measuredAtRest(expect, () => {
      const now = frames.measure();
      readings.push(now);
      return now;
    });
  } finally {
    frames.stop();
  }
  expect(readings.slice(-3)).toEqual([4, 4, 4]);
  expect(readings.filter((each) => each === 4)).toHaveLength(3);
});
