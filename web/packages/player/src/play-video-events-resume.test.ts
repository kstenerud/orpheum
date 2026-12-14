// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { reportVideoEvents } from "./play-video-events.ts";
import { PlayReporter } from "./report.ts";
import { attachedStartingItself } from "./starts-itself.ts";

/** A video at 0:00, and a reporter its events are told to, which sends nowhere. */
function loadedVideo(): { video: HTMLVideoElement; reporter: PlayReporter } {
  const video = document.createElement("video");
  let currentTime = 0;
  Object.defineProperty(video, "currentTime", {
    get: () => currentTime,
    set: (seconds: number) => {
      currentTime = seconds;
    },
  });
  let seq = 0;
  const reporter = new PlayReporter(
    () => Promise.resolve(),
    () => ++seq,
    () => 0,
  );
  return { video, reporter };
}

const contexts = { paused: () => ({}), seeked: () => ({}), started: () => ({}) };

/** hls.js's part of a chunked playback's attach: nothing, as the test plays no media. */
const hlsStandIn = { attachMedia: () => undefined, destroy: () => undefined };

// A file played as it is, and a playlist its browser plays by itself, are sought to where they resume
// by the assembly; a chunked playback's hls.js seeks its own, to its chunk's first frame, and a seek
// of the page's before it left the video waiting before that frame (D626).
describe("a video resuming partway through its film", () => {
  it("is sought there by the page where its playback does not start it itself", () => {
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
    const { video, reporter } = loadedVideo();
    const detach = attachedStartingItself(hlsStandIn, video, 538.079); // the chunked playback's own attach
    const reporting = reportVideoEvents(video, reporter, {
      mediaToken: "token",
      resumePositionMs: 538_079,
      contexts,
    });
    video.dispatchEvent(new Event("loadedmetadata"));
    expect(video.currentTime).toBe(0);
    reporting.stop();
    detach();
  });
});
