// SPDX-License-Identifier: MPL-2.0

import Hls from "hls.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { playChunked } from "./chunked.ts";
import { isStartedByItsPlayback } from "./starts-itself.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

// hls.js seeks a chunked playback's video to its start itself, on the chunk's first frame (D626).
describe("a video played in chunks by hls.js", () => {
  it("is put where it starts by its playback, until the playback is over", () => {
    vi.spyOn(Hls, "isSupported").mockReturnValue(true);
    // hls.js loads and attaches nothing here.
    vi.spyOn(Hls.prototype, "loadSource").mockImplementation(() => undefined);
    vi.spyOn(Hls.prototype, "attachMedia").mockImplementation(() => undefined);
    const video = Object.assign(new EventTarget(), {
      currentTime: 0,
      paused: true,
      readyState: 0,
      canPlayType: () => "",
    }) as unknown as HTMLVideoElement;
    expect(isStartedByItsPlayback(video)).toBe(false);
    const playback = playChunked(video, "/api/v1/chunks/token/master.m3u8", {
      onFailed: () => undefined,
      startAtBps: 1_992_000,
      startPositionS: 538.079,
      monotonicMs: () => 0,
      fetch: () => new Promise<Response>(() => undefined),
    });
    expect(isStartedByItsPlayback(video)).toBe(true);
    playback.destroy();
    expect(isStartedByItsPlayback(video)).toBe(false);
  });
});
