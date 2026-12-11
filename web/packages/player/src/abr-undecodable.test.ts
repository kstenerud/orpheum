// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Hls from "hls.js";

import { orpheumAbr } from "./abr-controller.ts";
import { failOrLoadOn, sendUnplayable } from "./chunked.ts";
import { whenCopyGivenUp } from "./persons-pause.ts";
import { levels, scene, useScene } from "./test-choosing.ts";

useScene({ beforeEach, afterEach, vi });

/** The ladder with the film's own picture at its top, 3. */
const withOwnPicture = levels.map((level, index) =>
  index === 3 ? { ...level, uri: "picture/stream.m3u8" } : level,
);

/**
 * A playback of the film's own picture at its top, 3, both playing and loading, its video at atS
 * with everything ahead loaded, the page told where to open it again (whenCopyGivenUp).
 */
function playingTheOwnPicture(
  atS: number,
  playing: { readonly currentLevel: number } = { currentLevel: 3 },
): {
  readonly hls: Hls;
  readonly video: HTMLVideoElement;
  readonly errs: (code: number) => void;
  readonly reopened: unknown[];
  readonly rebuilds: number[];
} {
  const video = document.createElement("video");
  Object.defineProperty(video, "currentTime", { value: atS });
  Object.defineProperty(video, "readyState", { value: 4 });
  let error: Pick<MediaError, "code" | "message"> | null = null;
  Object.defineProperty(video, "error", { get: () => error });
  const abr = orpheumAbr({
    startAtBps: 0,
    monotonicMs: () => scene.nowMs,
    isVoiceLive: () => false,
    fromCache: () => undefined,
    onUnplayable: sendUnplayable(video),
  });
  const hls = new Hls({ abrController: abr.controller });
  Object.defineProperty(hls, "media", { value: video });
  Object.defineProperty(hls, "hasEnoughToStart", { value: true });
  Object.defineProperty(hls, "currentLevel", { value: playing.currentLevel });
  Object.defineProperty(hls, "loadLevel", { value: 3, writable: true });
  Object.defineProperty(hls, "levels", { value: withOwnPicture });
  Object.defineProperty(hls, "minAutoLevel", { value: 0 });
  Object.defineProperty(hls, "maxAutoLevel", { value: 3 });
  Object.defineProperty(hls, "startLoad", { value: () => undefined });
  const rebuilds: number[] = [];
  Object.defineProperty(hls, "recoverMediaError", {
    value: () => rebuilds.push(hls.loadLevel),
  });
  failOrLoadOn(hls, video, { abr, onFailed: () => undefined });
  const reopened: unknown[] = [];
  whenCopyGivenUp(video, (at, cause) => reopened.push([at, cause]));
  video.dispatchEvent(new Event("play"));
  // The browser's decoding error, as Chrome told it: the element in error, paused by the browser, then its error event.
  const errs = (code: number): void => {
    error = { code, message: "PipelineStatus::PIPELINE_ERROR_DECODE: video" };
    video.dispatchEvent(new Event("pause"));
    video.dispatchEvent(new Event("error"));
  };
  return { hls, video, errs, reopened, rebuilds };
}

// Playback 16 of file 59121, its own picture coded as fields from 15 s: sought to 14 s, everything to
// 75 s loaded, Chrome on a Mac errored decoding it at 14.65 s and paused it, and only a press and the
// standstill, 17 s later, gave the picture up (staging, 2026-12-11).
describe("a video that errors decoding the film's own picture, nothing being appended (D266)", () => {
  it("gives the picture up at once where the video stands, the page opening it again playing", () => {
    const { hls, errs, reopened, rebuilds } = playingTheOwnPicture(14.651);
    errs(3);
    expect(reopened).toEqual([[{ positionMs: 14_651, isPaused: false }, "ownPictureGivenUp"]]);
    expect(rebuilds).toEqual([3]); // loaded again below it, from a new media source
    errs(3); // heard again: given up once
    expect(reopened).toHaveLength(1);
    hls.destroy();
  });

  it("is no other error of the video, and no ladder quality's, left to the standstill", () => {
    const aborted = playingTheOwnPicture(14.651);
    aborted.errs(1);
    expect(aborted.reopened).toEqual([]);
    aborted.hls.destroy();
    const ladder = playingTheOwnPicture(14.651, { currentLevel: 2 });
    ladder.errs(3);
    expect(ladder.reopened).toEqual([]);
    ladder.hls.destroy();
  });
});
