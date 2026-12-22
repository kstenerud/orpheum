// SPDX-License-Identifier: MPL-2.0

/**
 * What a problem report says of the player (D524 §2), read from a video a real browser plays in
 * chunks: its player keeps the history hls.js gives it, which the report carries (D761 §2).
 */

import { playChunked } from "@orpheum/player";
import { expect, it } from "vitest";

import { playbackNow } from "./reported-playback.ts";

it("carries the player's history where it played in chunks, and none where it has none", () => {
  const video = document.createElement("video");
  document.body.append(video);
  // Its chunks are never answered here: the history it keeps is the video's own waiting.
  const playback = playChunked(video, "/api/v1/chunks/token/master.m3u8", {
    onFailed: () => undefined,
    startBitRateKbps: 1_992,
    startPositionSeconds: 0,
    monotonicMs: () => 0,
    fetch: () => new Promise<Response>(() => undefined),
  });
  try {
    video.dispatchEvent(new Event("waiting"));
    expect(playbackNow({ fileId: 3 }, video, undefined).history?.map((each) => each.kind)).toEqual([
      "waiting",
    ]);
    expect(
      playbackNow({ fileId: 3 }, document.createElement("video"), undefined),
    ).not.toHaveProperty("history");
  } finally {
    playback.destroy();
    video.remove();
  }
});
