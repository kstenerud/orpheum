// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { PlayReporter } from "@orpheum/player";
import { describe, expect, it, vi } from "vitest";

const marks = vi.hoisted(() => ({ startedByPlayback: false }));
vi.mock(import("@orpheum/player"), async (original) => ({
  ...(await original()),
  isStartedByItsPlayback: () => marks.startedByPlayback,
}));

const { reportVideoEvents } = await import("./play-state-video-events.ts");

/** A video at 0:00, and the reporter its events are told to. */
function loadedVideo(): { video: HTMLVideoElement; reporter: PlayReporter } {
  const video = document.createElement("video");
  let currentTime = 0;
  Object.defineProperty(video, "currentTime", {
    get: () => currentTime,
    set: (seconds: number) => {
      currentTime = seconds;
    },
  });
  const reporter = new Proxy({}, { get: () => () => undefined }) as unknown as PlayReporter;
  return { video, reporter };
}

const contexts = { paused: () => ({}), seeked: () => ({}), started: () => ({}) };

// A file played as it is, and a playlist its browser plays by itself, are sought to where they resume
// by the page; a chunked playback's hls.js seeks its own, to its chunk's first frame, and a seek of
// the page's before it left the video waiting before that frame (D626).
describe("a video resuming partway through its film", () => {
  it("is sought there by the page where its playback does not start it itself", () => {
    marks.startedByPlayback = false;
    const { video, reporter } = loadedVideo();
    const reporting = reportVideoEvents(video, reporter, {
      mediaToken: "token",
      resumePositionMs: 538_079,
      contexts,
    });
    video.dispatchEvent(new Event("loadedmetadata"));
    expect(video.currentTime).toBeCloseTo(538.079, 3);
    reporting.stop();
  });

  it("is left to its chunked playback, which starts it there itself", () => {
    marks.startedByPlayback = true;
    const { video, reporter } = loadedVideo();
    const reporting = reportVideoEvents(video, reporter, {
      mediaToken: "token",
      resumePositionMs: 538_079,
      contexts,
    });
    video.dispatchEvent(new Event("loadedmetadata"));
    expect(video.currentTime).toBe(0);
    reporting.stop();
  });
});
