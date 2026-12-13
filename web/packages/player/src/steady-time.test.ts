// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { steadyTimeOf } from "./steady-time.ts";

/** A video whose time, pause, readiness and rate the test sets, and the page's clock beside it. */
function videoAndClock(): {
  video: HTMLVideoElement;
  state: { currentTime: number; isPaused: boolean; readyState: number; playbackRate: number };
  clock: { ms: number };
} {
  const state = { currentTime: 10, isPaused: false, readyState: 4, playbackRate: 1 };
  const video = new EventTarget();
  Object.defineProperties(video, {
    currentTime: { get: () => state.currentTime },
    paused: { get: () => state.isPaused },
    readyState: { get: () => state.readyState },
    playbackRate: { get: () => state.playbackRate },
  });
  return { video: video as unknown as HTMLVideoElement, state, clock: { ms: 0 } };
}

describe("a video's steady time (D708 §1)", () => {
  it("goes on by the page's clock while currentTime stands, and on past its jump, not back", () => {
    const { video, state, clock } = videoAndClock();
    const steady = steadyTimeOf(video, () => clock.ms);
    expect(steady.now()).toBeCloseTo(10, 6);
    clock.ms = 100;
    expect(steady.now()).toBeCloseTo(10.1, 6);
    clock.ms = 200;
    expect(steady.now()).toBeCloseTo(10.2, 6);
    // A Chromecast's currentTime, standing for frames, then gone on by 230 ms at once (D706 §5).
    clock.ms = 230;
    state.currentTime = 10.23;
    expect(steady.now()).toBeCloseTo(10.23, 6);
    clock.ms = 250;
    expect(steady.now()).toBeCloseTo(10.25, 6);
  });

  it("counts at the video's rate", () => {
    const { video, state, clock } = videoAndClock();
    const steady = steadyTimeOf(video, () => clock.ms);
    steady.now();
    state.playbackRate = 2;
    video.dispatchEvent(new Event("ratechange"));
    expect(steady.now()).toBeCloseTo(10, 6);
    clock.ms = 100;
    expect(steady.now()).toBeCloseTo(10.2, 6);
  });

  it("takes a new reading at a seek, and at a reading further from it than the bound", () => {
    const { video, state, clock } = videoAndClock();
    const steady = steadyTimeOf(video, () => clock.ms);
    steady.now();
    clock.ms = 100;
    state.currentTime = 10.05;
    video.dispatchEvent(new Event("seeked"));
    expect(steady.now()).toBeCloseTo(10.05, 6);
    clock.ms = 200;
    expect(steady.now()).toBeCloseTo(10.15, 6);
    // No event, but 0.85 s from it: taken as the time.
    state.currentTime = 11;
    expect(steady.now()).toBeCloseTo(11, 6);
    clock.ms = 300;
    expect(steady.now()).toBeCloseTo(11.1, 6);
  });

  it("stands at currentTime while the video is paused, or waits for data", () => {
    const { video, state, clock } = videoAndClock();
    const steady = steadyTimeOf(video, () => clock.ms);
    steady.now();
    state.isPaused = true;
    clock.ms = 100;
    expect(steady.now()).toBeCloseTo(10, 6);
    clock.ms = 5000;
    expect(steady.now()).toBeCloseTo(10, 6);
    state.isPaused = false;
    state.readyState = 2;
    clock.ms = 6000;
    expect(steady.now()).toBeCloseTo(10, 6);
    state.readyState = 4;
    expect(steady.now()).toBeCloseTo(10, 6);
    clock.ms = 6100;
    expect(steady.now()).toBeCloseTo(10.1, 6);
  });

  it("falls back to currentTime once it has stood longer than a Chromecast's ever does while playing", () => {
    const { video, clock } = videoAndClock();
    const steady = steadyTimeOf(video, () => clock.ms);
    steady.now();
    clock.ms = 250;
    expect(steady.now()).toBeCloseTo(10.25, 6);
    clock.ms = 600;
    expect(steady.now()).toBeCloseTo(10, 6);
  });

  it("takes no reading at an event once stopped", () => {
    const { video, state, clock } = videoAndClock();
    const steady = steadyTimeOf(video, () => clock.ms);
    steady.now();
    steady.stop();
    clock.ms = 100;
    state.currentTime = 10.05;
    video.dispatchEvent(new Event("seeked"));
    // Not taken at the seek: still counted from 10 s.
    expect(steady.now()).toBeCloseTo(10.1, 6);
  });

  it("takes a reading ahead of it at once, a standing currentTime being behind the video", () => {
    const { video, state, clock } = videoAndClock();
    const steady = steadyTimeOf(video, () => clock.ms);
    steady.now();
    clock.ms = 100;
    state.currentTime = 10.17;
    expect(steady.now()).toBeCloseTo(10.17, 6);
    clock.ms = 150;
    expect(steady.now()).toBeCloseTo(10.22, 6);
  });

  it("is set back by the least it led the readings, once it has led them for two seconds", () => {
    const { video, state, clock } = videoAndClock();
    const steady = steadyTimeOf(video, () => clock.ms);
    steady.now();
    // A video going on a hundredth slower than the page's clock, read every 100 ms.
    for (clock.ms = 100; clock.ms < 2000; clock.ms += 100) {
      state.currentTime = 10 + (clock.ms / 1000) * 0.99;
      expect(steady.now()).toBeCloseTo(10 + clock.ms / 1000, 6);
    }
    state.currentTime = 11.98;
    // It led by 1 ms at the least, at the first reading after its own.
    expect(steady.now()).toBeCloseTo(11.999, 6);
  });

  it("tells of a reading at a timeupdate that moves it on by more than the clock's step", () => {
    const { video, state, clock } = videoAndClock();
    let told = 0;
    const steady = steadyTimeOf(
      video,
      () => clock.ms,
      () => {
        told += 1;
      },
    );
    steady.now();
    clock.ms = 100;
    state.currentTime = 10.13;
    video.dispatchEvent(new Event("timeupdate"));
    expect(told).toBe(0);
    expect(steady.now()).toBeCloseTo(10.13, 6);
    clock.ms = 200;
    state.currentTime = 10.3;
    video.dispatchEvent(new Event("timeupdate"));
    expect(told).toBe(1);
    expect(steady.now()).toBeCloseTo(10.3, 6);
  });
});
