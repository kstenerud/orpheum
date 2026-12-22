// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Hls, {
  ErrorDetails,
  ErrorTypes,
  Events,
  Fragment,
  PlaylistLevelType,
  type ErrorData,
} from "hls.js";

import { startGateOf } from "@orpheum/sdk/start-gate";

import { lookAtChunkEveryMs } from "./abr.ts";
import { orpheumAbr, type OrpheumAbr } from "./abr-controller.ts";
import { failOrLoadOn } from "./chunked.ts";
import { levels, scene, useScene } from "./test-choosing.ts";

useScene({ beforeEach, afterEach, vi });

beforeEach(() => {
  // hls.js's error controller reads the page's clock through self, which a page has and node has not.
  vi.stubGlobal("self", globalThis);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * A chunked playback loading and playing ladder quality 2 at 14.651 s, its video played, everything
 * from 10 s to 30 s loaded. A rebuild leaves the video paused with no pause event, as the load
 * algorithm does, and its new media source is attached at once, as hls.js tells it.
 */
function playingALadderQuality(): {
  readonly hls: Hls;
  readonly abr: OrpheumAbr;
  readonly video: HTMLVideoElement;
  readonly rebuilds: number[];
  /** Whether the video is played on: played, or its start gate's play waiting to. */
  readonly isPlayedOn: () => boolean;
} {
  const video = document.createElement("video");
  const state = { paused: false, plays: 0 };
  Object.defineProperty(video, "currentTime", { value: 14.651 });
  Object.defineProperty(video, "readyState", { value: 1 });
  Object.defineProperty(video, "paused", { get: () => state.paused });
  Object.defineProperty(video, "buffered", {
    value: { length: 1, start: () => 10, end: () => 30 },
  });
  Object.defineProperty(video, "play", {
    value: () => {
      state.plays += 1;
      return Promise.resolve();
    },
  });
  const abr = orpheumAbr({
    startBitRateKbps: 0,
    monotonicMs: () => scene.nowMs,
    isVoiceLive: () => false,
    fromCache: () => undefined,
  });
  const hls = new Hls({ abrController: abr.controller });
  Object.defineProperty(hls, "media", { value: video });
  Object.defineProperty(hls, "hasEnoughToStart", { value: true });
  Object.defineProperty(hls, "currentLevel", { value: 2 });
  Object.defineProperty(hls, "loadLevel", { value: 2, writable: true });
  Object.defineProperty(hls, "levels", { value: levels });
  Object.defineProperty(hls, "minAutoLevel", { value: 0 });
  Object.defineProperty(hls, "maxAutoLevel", { value: 3 });
  Object.defineProperty(hls, "mainForwardBufferInfo", { value: { len: 15 } });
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
    writable: true, // as hls.js's own method is: the playback plays on at each rebuild
    value: () => {
      rebuilds.push(hls.loadLevel);
      state.paused = true;
      for (const listener of attached.splice(0)) {
        listener();
      }
    },
  });
  failOrLoadOn(hls, video, { abr, onFailed: () => undefined });
  video.dispatchEvent(new Event("play"));
  return {
    hls,
    abr,
    video,
    rebuilds,
    isPlayedOn: () => state.plays > 0 || startGateOf(video).isAskedToPlay(),
  };
}

/** The refusal hls.js makes of a chunk of quality 2 appended to an ended media source. */
function refusedAppend(): ErrorData {
  const frag = new Fragment(PlaylistLevelType.MAIN, "");
  frag.level = 2;
  frag.sn = 6;
  frag.start = 12;
  frag.duration = 2.4;
  const error = new Error("video SourceBuffer error. MediaSource readyState: ended");
  error.name = "SourceBufferError";
  return {
    type: ErrorTypes.MEDIA_ERROR,
    details: ErrorDetails.MEDIA_SOURCE_REQUIRES_RESET,
    sourceBufferName: "video",
    frag,
    fatal: false,
    error,
  };
}

// The rebuilds in place other than a decoding error's left a playing film paused: a rebuild's new
// media source pauses the video with no pause event (the agent that built the decoding error's play
// on, 2026-12-11). Each passes hls.recoverMediaError, where the play on is made.
describe("a ladder quality's media rebuilt in place, the person having it playing", () => {
  it("plays on after a standstill gives the quality up", () => {
    const { hls, abr, rebuilds, isPlayedOn } = playingALadderQuality();
    abr.choosing()?.firstLevel();
    vi.advanceTimersByTime(lookAtChunkEveryMs); // it stands still from here
    scene.nowMs = 6000;
    vi.advanceTimersByTime(lookAtChunkEveryMs);
    expect(rebuilds).toEqual([2]);
    expect(isPlayedOn()).toBe(true);
    startGateOf(hls.media!).cancel();
    hls.destroy();
  });

  it("plays on after a hole hls.js cannot step over gives the quality up", () => {
    const { hls, rebuilds, isPlayedOn } = playingALadderQuality();
    hls.trigger(Events.ERROR, {
      type: ErrorTypes.MEDIA_ERROR,
      details: ErrorDetails.BUFFER_SEEK_OVER_HOLE,
      fatal: true,
      error: new Error("hole"),
    });
    vi.advanceTimersByTime(0);
    expect(rebuilds).toEqual([2]);
    expect(isPlayedOn()).toBe(true);
    startGateOf(hls.media!).cancel();
    hls.destroy();
  });

  it("plays on after hls.js's own rebuild at a chunk the browser refused to append", () => {
    const { hls, rebuilds, isPlayedOn } = playingALadderQuality();
    hls.trigger(Events.ERROR, refusedAppend());
    expect(rebuilds).toContain(2); // hls.js's own, beside any recovery of ours
    expect(isPlayedOn()).toBe(true);
    startGateOf(hls.media!).cancel();
    hls.destroy();
  });

  // Here the refusal above is made fatal too, and the decoding recovery's rebuild played on before;
  // hls.js's own rebuild alone, as its error controller makes it at a refusal it switches down from
  // (ResetMediaSource), did not.
  it("plays on after a rebuild hls.js makes itself", () => {
    const { hls, rebuilds, isPlayedOn } = playingALadderQuality();
    hls.recoverMediaError();
    expect(rebuilds).toEqual([2]);
    expect(isPlayedOn()).toBe(true);
    startGateOf(hls.media!).cancel();
    hls.destroy();
  });

  it("stays paused where the person paused it", () => {
    const { hls, video, rebuilds, isPlayedOn } = playingALadderQuality();
    video.dispatchEvent(new Event("pause")); // the person's
    hls.trigger(Events.ERROR, refusedAppend());
    expect(rebuilds).toContain(2); // hls.js's own, beside any recovery of ours
    expect(isPlayedOn()).toBe(false);
    hls.destroy();
  });
});
