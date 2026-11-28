// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { filmLengthMs, hearStanding, tellFilmLength } from "./video-standing.ts";

/** A video whose own length is duration seconds; NaN before it has read its film's. */
function videoOf(duration: number): HTMLVideoElement {
  const video = document.createElement("video");
  Object.defineProperty(video, "duration", { configurable: true, get: () => duration });
  return video;
}

describe("a film's length", () => {
  it("is the one its playback's answer said until the video knows its own", () => {
    const video = videoOf(Number.NaN);
    expect(filmLengthMs(video)).toBe(0);
    tellFilmLength(video, 1_200_000);
    expect(filmLengthMs(video)).toBe(1_200_000);
    const heard: number[] = [];
    const stop = hearStanding(video, ["timeupdate"], (standing) => heard.push(standing.durationMs));
    video.dispatchEvent(new Event("timeupdate"));
    stop();
    expect(heard).toEqual([1_200_000]);
  });

  it("is the video's own once known, whatever was said", () => {
    const video = videoOf(60);
    tellFilmLength(video, 1_200_000);
    expect(filmLengthMs(video)).toBe(60_000);
  });
});
