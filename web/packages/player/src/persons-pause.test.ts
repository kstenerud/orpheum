// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { startGateOf } from "@orpheum/sdk/start-gate";
import { describe, expect, it } from "vitest";

import { playerFoundUnplayableEvent } from "./unplayable.ts";
import { whenCopyGivenUp } from "./persons-pause.ts";
import { playerOwnSoundGivenUpEvent } from "./skip-unmade.ts";

describe("a copy of the film's own given up (D323 §2, D533 §2)", () => {
  it("tells the page where the video stood when the film's own picture is given up, and only then (D323 §2)", () => {
    const video = document.createElement("video");
    const told: unknown[] = [];
    const stop = whenCopyGivenUp(video, (at) => told.push(at));
    const at = (detail: object): void => {
      video.dispatchEvent(new CustomEvent(playerFoundUnplayableEvent, { detail }));
    };
    at({ qualityKbps: 2000, positionMs: 100_000, isFilmsOwnPicture: false });
    at({ qualityKbps: 3096, positionMs: 420_500, isPaused: false, isFilmsOwnPicture: true });
    stop();
    at({ qualityKbps: 3096, positionMs: 500_000, isFilmsOwnPicture: true });
    expect(told).toEqual([{ positionMs: 420_500, isPaused: false }]);
  });

  it("asks the page to start again where the video stood, saying the own sound was given up, when its player is refused it (D533 §2)", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "readyState", { value: 4 });
    const told: unknown[] = [];
    const stop = whenCopyGivenUp(video, (at, cause) => told.push([at, cause]));
    video.dispatchEvent(
      new CustomEvent(playerFoundUnplayableEvent, {
        detail: { qualityKbps: 3096, positionMs: 20_000, isFilmsOwnPicture: true },
      }),
    );
    video.dispatchEvent(new Event("pause"));
    video.dispatchEvent(
      new CustomEvent(playerOwnSoundGivenUpEvent, { detail: { positionMs: 35_200 } }),
    );
    stop();
    video.dispatchEvent(
      new CustomEvent(playerOwnSoundGivenUpEvent, { detail: { positionMs: 40_000 } }),
    );
    expect(told).toEqual([
      [{ positionMs: 20_000, isPaused: false }, "ownPictureGivenUp"],
      [{ positionMs: 35_200, isPaused: true }, "ownSoundGivenUp"],
    ]);
  });

  it("opens the twin playing when the own picture is given up before its first frame, which reads as paused (the owner's test, 2026-11-03)", () => {
    const video = document.createElement("video");
    const told: unknown[] = [];
    const stop = whenCopyGivenUp(video, (at) => told.push(at));
    video.dispatchEvent(
      new CustomEvent(playerFoundUnplayableEvent, {
        detail: {
          qualityKbps: 9412,
          positionMs: 0,
          readyState: 1,
          isPaused: true,
          isFilmsOwnPicture: true,
        },
      }),
    );
    stop();
    expect(told).toEqual([{ positionMs: 0, isPaused: false }]);
  });

  it("opens the twin paused when the person paused the own picture before it was given up", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "readyState", { value: 4 });
    const told: unknown[] = [];
    const stop = whenCopyGivenUp(video, (at) => told.push(at));
    video.dispatchEvent(new Event("pause"));
    video.dispatchEvent(
      new CustomEvent(playerFoundUnplayableEvent, {
        detail: { qualityKbps: 9412, positionMs: 61_000, isPaused: true, isFilmsOwnPicture: true },
      }),
    );
    stop();
    expect(told).toEqual([{ positionMs: 61_000, isPaused: true }]);
  });

  it("opens the twin playing when the own picture is given up while its start gate holds it paused after a seek", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "readyState", { value: 4 });
    const told: unknown[] = [];
    const stop = whenCopyGivenUp(video, (at) => told.push(at));
    const gate = startGateOf(video);
    Object.defineProperty(video, "paused", { value: false, writable: true });
    Object.defineProperty(video, "duration", { value: 5652 });
    video.pause = () => {
      Object.defineProperty(video, "paused", { value: true });
      video.dispatchEvent(new Event("pause"));
    };
    video.currentTime = 713;
    video.dispatchEvent(new Event("seeking")); // playing, to where nothing is loaded: the gate holds it
    video.dispatchEvent(
      new CustomEvent(playerFoundUnplayableEvent, {
        detail: { qualityKbps: 9412, positionMs: 713_000, isPaused: true, isFilmsOwnPicture: true },
      }),
    );
    stop();
    gate.cancel();
    expect(told).toEqual([{ positionMs: 713_000, isPaused: false }]);
  });
});
