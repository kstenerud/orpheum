// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Hls, { ErrorDetails, ErrorTypes, Events, type ErrorData } from "hls.js";

import { startGateOf } from "@orpheum/sdk/start-gate";

import { isRecovered, orpheumAbr, type OrpheumAbr } from "./abr-controller.ts";
import { failOrLoadOn, sendUnplayable } from "./chunked.ts";
import { whenCopyGivenUp } from "./persons-pause.ts";
import { levels, scene, useScene } from "./test-choosing.ts";

useScene({ beforeEach, afterEach, vi });

/** The ladder with the film's own picture at its top, 3. */
const withOwnPicture = levels.map((level, index) =>
  index === 3 ? { ...level, uri: "picture/stream.m3u8" } : level,
);

/**
 * A playback of the film's own picture at its top, 3, both playing and loading (or the qualities
 * playing gives), its video at positionSeconds with everything ahead loaded, the page told where to open it again
 * (whenCopyGivenUp). A rebuild's new media source is attached at once, as hls.js tells it.
 */
function playingTheOwnPicture(
  positionSeconds: number,
  playing: { readonly currentLevel: number; readonly loadLevel?: number } = { currentLevel: 3 },
): {
  readonly hls: Hls;
  readonly abr: OrpheumAbr;
  readonly video: HTMLVideoElement;
  readonly errs: (code: number) => void;
  readonly reopened: unknown[];
  readonly rebuilds: number[];
} {
  const video = document.createElement("video");
  Object.defineProperty(video, "currentTime", { value: positionSeconds });
  Object.defineProperty(video, "readyState", { value: 4 });
  let error: Pick<MediaError, "code" | "message"> | null = null;
  Object.defineProperty(video, "error", { get: () => error });
  const abr = orpheumAbr({
    startBitRateKbps: 0,
    monotonicMs: () => scene.nowMs,
    isVoiceLive: () => false,
    fromCache: () => undefined,
    onUnplayable: sendUnplayable(video),
  });
  const hls = new Hls({ abrController: abr.controller });
  Object.defineProperty(hls, "media", { value: video });
  Object.defineProperty(hls, "hasEnoughToStart", { value: true });
  Object.defineProperty(hls, "currentLevel", { value: playing.currentLevel });
  Object.defineProperty(hls, "loadLevel", { value: playing.loadLevel ?? 3, writable: true });
  Object.defineProperty(hls, "levels", { value: withOwnPicture });
  Object.defineProperty(hls, "minAutoLevel", { value: 0 });
  Object.defineProperty(hls, "maxAutoLevel", { value: 3 });
  Object.defineProperty(hls, "startLoad", { value: () => undefined });
  const rebuilds: number[] = [];
  const attached: (() => void)[] = [];
  const once = hls.once.bind(hls);
  Object.defineProperty(hls, "once", {
    value: (event: Events, listener: () => void) => {
      if (event === Events.MEDIA_ATTACHED) {
        attached.push(listener);
        return;
      }
      once(event, listener);
    },
  });
  Object.defineProperty(hls, "recoverMediaError", {
    writable: true, // as hls.js's own method is, which playOnAfterEachRebuild wraps
    value: () => {
      rebuilds.push(hls.loadLevel);
      for (const listener of attached.splice(0)) {
        listener();
      }
    },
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
  return { hls, abr, video, errs, reopened, rebuilds };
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

  it("is no other error of the video, nor a ladder quality's, which is recovered instead", () => {
    const aborted = playingTheOwnPicture(14.651);
    aborted.errs(1);
    expect(aborted.reopened).toEqual([]);
    aborted.hls.destroy();
    const ladder = playingTheOwnPicture(14.651, { currentLevel: 2 });
    ladder.errs(3);
    expect(ladder.reopened).toEqual([]);
    expect(ladder.rebuilds).toEqual([3]); // recovered: built anew, nothing given up
    expect(ladder.abr.choosing()?.topLevel()).toBe(3);
    ladder.hls.destroy();
  });
});

/** hls.js's fatal decoding error, as it makes one of an append to a video in error. */
function fatalDecodingError(): ErrorData {
  return {
    type: ErrorTypes.MEDIA_ERROR,
    details: ErrorDetails.BUFFER_APPEND_ERROR,
    fatal: true,
    error: new Error("MediaSource readyState: ended"),
  };
}

// The owner's choice for a ladder quality the video errors decoding (2026-12-11): recover once,
// then give up, as for hls.js's own fatal decoding error, in the same window.
describe("a video that errors decoding a ladder quality", () => {
  const ladder = { currentLevel: 2, loadLevel: 2 };

  it("is recovered once, and a second error within the window gives the quality up", () => {
    const { hls, abr, errs, rebuilds } = playingTheOwnPicture(14.651, ladder);
    errs(3);
    expect([rebuilds, abr.choosing()?.topLevel()]).toEqual([[2], 3]);
    errs(3); // the rebuilt video errs again
    expect([rebuilds, abr.choosing()?.topLevel()]).toEqual([[2, 2], 1]);
    hls.destroy();
  });

  it("counts once with hls.js's fatal error of the same fault, the video still in it", () => {
    const { hls, abr, errs, rebuilds } = playingTheOwnPicture(14.651, ladder);
    errs(3);
    const sameFault = fatalDecodingError();
    hls.trigger(Events.ERROR, sameFault);
    expect([rebuilds, abr.choosing()?.topLevel()]).toEqual([[2], 3]);
    expect(isRecovered(sameFault)).toBe(true); // failOnFatal passes it by
    hls.destroy();
  });

  it("plays on once rebuilt, through its start gate, where the person had it playing", () => {
    const { hls, video, errs } = playingTheOwnPicture(14.651, ladder);
    errs(3);
    expect(startGateOf(video).isAskedToPlay()).toBe(true);
    startGateOf(video).cancel();
    hls.destroy();
    const paused = playingTheOwnPicture(14.651, ladder);
    paused.video.dispatchEvent(new Event("pause")); // the person's
    paused.errs(3);
    expect(startGateOf(paused.video).isAskedToPlay()).toBe(false);
    paused.hls.destroy();
  });
});
