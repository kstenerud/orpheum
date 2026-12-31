// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  lastMinuteOf,
  playerEventsOf,
  recentEventMost,
  recentEventsMost,
  rememberPlayerEvent,
} from "./recent-events.ts";

describe("a video's recent events (D898 §4)", () => {
  it("names the minute's events before now, oldest first, each with how long before", () => {
    const video = {};
    rememberPlayerEvent(video, "seek to 10.0 s", 0);
    rememberPlayerEvent(video, "flush audio 0-90 s", 30_000);
    rememberPlayerEvent(video, "seek to 57.0 s", 65_800);
    expect(lastMinuteOf(video, 70_000)).toEqual([
      "flush audio 0-90 s -40.0 s",
      "seek to 57.0 s -4.2 s",
    ]);
  });

  it("keeps each video's own, the latest recentEventsMost, each cut to recentEventMost", () => {
    const video = {};
    const other = {};
    rememberPlayerEvent(other, "pause at 1.0 s", 0);
    for (let each = 0; each < recentEventsMost + 5; each++) {
      rememberPlayerEvent(video, `level ${String(each)}`, each);
    }
    rememberPlayerEvent(video, "x".repeat(recentEventMost + 50), 200);
    const kept = playerEventsOf(video);
    expect(kept).toHaveLength(recentEventsMost);
    expect(kept[0]?.text).toBe("level 6");
    expect(kept.at(-1)?.text).toHaveLength(recentEventMost);
    expect(playerEventsOf(other).map((event) => event.text)).toEqual(["pause at 1.0 s"]);
  });
});
