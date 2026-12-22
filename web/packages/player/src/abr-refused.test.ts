// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Hls, {
  ErrorDetails,
  ErrorTypes,
  Events,
  Fragment,
  PlaylistLevelType,
  type ErrorData,
} from "hls.js";

import { isAppendRefused, orpheumAbr, type OrpheumAbr } from "./abr-controller.ts";
import { levels, scene, useScene, videoAt } from "./test-choosing.ts";

useScene({ beforeEach, afterEach, vi });

beforeEach(() => {
  // hls.js's error controller reads the page's clock through self, which a page has and node has not.
  vi.stubGlobal("self", globalThis);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A playback at its top quality, 3, whose hls.js's own recovery is told to rebuild the media. */
function playingTheTop(positionSeconds = 43): {
  readonly hls: Hls;
  readonly abr: OrpheumAbr;
  readonly unplayable: unknown[];
  readonly rebuilds: number[];
} {
  const unplayable: unknown[] = [];
  const abr = orpheumAbr({
    startBitRateKbps: 0,
    monotonicMs: () => scene.nowMs,
    isVoiceLive: () => false,
    fromCache: () => undefined,
    onUnplayable: (quality) => unplayable.push(quality),
  });
  const hls = new Hls({ abrController: abr.controller });
  Object.defineProperty(hls, "media", {
    value: videoAt(positionSeconds, { isPaused: false, readyState: 4 }),
  });
  Object.defineProperty(hls, "hasEnoughToStart", { value: true });
  Object.defineProperty(hls, "loadLevel", { value: 3, writable: true });
  Object.defineProperty(hls, "levels", { value: levels });
  Object.defineProperty(hls, "minAutoLevel", { value: 0 });
  Object.defineProperty(hls, "maxAutoLevel", { value: 3 });
  Object.defineProperty(hls, "startLoad", { value: () => undefined });
  const rebuilds: number[] = [];
  Object.defineProperty(hls, "recoverMediaError", {
    value: () => rebuilds.push(hls.loadLevel),
  });
  return { hls, abr, unplayable, rebuilds };
}

/** A chunk of level, of the picture (MAIN) or of the sound (AUDIO). */
function chunkOf(level: number, type: PlaylistLevelType = PlaylistLevelType.MAIN): Fragment {
  const frag = new Fragment(type, "");
  frag.level = level;
  frag.sn = 17;
  frag.start = 40.8;
  frag.duration = 2.4;
  return frag;
}

/** The error hls.js makes of a SourceBuffer's error event with the media source ended, as on the stick. */
function refusal(
  frag: Fragment,
  details: ErrorDetails,
  errorName = "SourceBufferError",
): ErrorData {
  const error = new Error("video SourceBuffer error. MediaSource readyState: ended");
  error.name = errorName;
  return {
    type: ErrorTypes.MEDIA_ERROR,
    details,
    sourceBufferName: "video",
    frag,
    fatal: false,
    error,
  };
}

// A Fire TV stick refused film 219's own picture as it was appended; hls.js switched down and rebuilt
// the media, and its choosing stepped back up to the refused picture 42 s later, to be refused again
// (the lead, staging, 2026-12-06).
describe("a quality whose chunk the browser refused to append (failing-files.md, film 219)", () => {
  it("is chosen no more in the playback, the core told and hls.js's own recovery the one rebuild", () => {
    const { hls, abr, unplayable, rebuilds } = playingTheTop();
    const choosing = abr.choosing();
    expect(choosing?.topLevel()).toBe(3);
    hls.trigger(Events.ERROR, refusal(chunkOf(3), ErrorDetails.MEDIA_SOURCE_REQUIRES_RESET));
    expect(choosing?.topLevel()).toBe(2);
    expect(hls.nextAutoLevel).toBeLessThanOrEqual(2);
    hls.nextAutoLevel = 3; // hls.js forcing it again, as after another error, is not obeyed
    expect(choosing?.forcedLevel()).not.toBe(3);
    expect(unplayable).toHaveLength(1);
    expect(unplayable[0]).toMatchObject({ positionMs: 43000 }); // where the video stands
    expect(rebuilds).toEqual([3]);
    hls.destroy();
  });

  // Playback 13 of file 59121, sought to 17 s, its chunk at 65.08 s, loaded ahead, refused: its own
  // picture given up there, the page opened it again at 65 s (Chrome on a Mac, staging, 2026-12-11).
  it("is told given up where the video stands, not where the chunk refused starts", () => {
    const { hls, unplayable } = playingTheTop(17);
    const ahead = chunkOf(3);
    ahead.start = 65.08;
    hls.trigger(Events.ERROR, refusal(ahead, ErrorDetails.MEDIA_SOURCE_REQUIRES_RESET));
    expect(unplayable).toEqual([expect.objectContaining({ positionMs: 17000 })]);
    hls.destroy();
  });

  it("is an append error too, where the media source was not ended", () => {
    const { hls, abr } = playingTheTop();
    hls.trigger(Events.ERROR, refusal(chunkOf(3), ErrorDetails.BUFFER_APPEND_ERROR));
    expect(abr.choosing()?.topLevel()).toBe(2);
    hls.destroy();
  });

  // hls.js tells one refusal again: at the media source's close (_onMediaSourceClose), and for each
  // SourceBuffer a chunk of picture and sound is appended to.
  it("is given up and told once, however often it is refused", () => {
    const { hls, abr, unplayable } = playingTheTop();
    hls.trigger(Events.ERROR, refusal(chunkOf(3), ErrorDetails.MEDIA_SOURCE_REQUIRES_RESET));
    hls.trigger(Events.ERROR, refusal(chunkOf(3), ErrorDetails.MEDIA_SOURCE_REQUIRES_RESET));
    expect([abr.choosing()?.topLevel(), unplayable.length]).toEqual([2, 1]);
    hls.destroy();
  });

  it("is never the lowest, which hls.js's own handling is left with", () => {
    const { hls, abr } = playingTheTop();
    hls.trigger(Events.ERROR, refusal(chunkOf(0), ErrorDetails.MEDIA_SOURCE_REQUIRES_RESET));
    expect(abr.choosing()?.topLevel()).toBe(3);
    hls.destroy();
  });
});

describe("isAppendRefused", () => {
  it("is a chunk of picture refused, not a full buffer, a SourceBuffer's state, or a sound chunk", () => {
    const picture = chunkOf(3);
    expect(isAppendRefused(refusal(picture, ErrorDetails.MEDIA_SOURCE_REQUIRES_RESET))).toBe(true);
    expect(isAppendRefused(refusal(picture, ErrorDetails.BUFFER_APPEND_ERROR))).toBe(true);
    for (const name of ["QuotaExceededError", "InvalidStateError"]) {
      expect(isAppendRefused(refusal(picture, ErrorDetails.BUFFER_APPEND_ERROR, name))).toBe(false);
    }
    expect(isAppendRefused(refusal(picture, ErrorDetails.BUFFER_FULL_ERROR))).toBe(false);
    const init = chunkOf(3);
    init.sn = "initSegment";
    expect(isAppendRefused(refusal(init, ErrorDetails.MEDIA_SOURCE_REQUIRES_RESET))).toBe(true);
    const sound = chunkOf(0, PlaylistLevelType.AUDIO);
    expect(isAppendRefused(refusal(sound, ErrorDetails.BUFFER_APPEND_ERROR))).toBe(false);
    const { details, error } = refusal(picture, ErrorDetails.MEDIA_SOURCE_REQUIRES_RESET);
    expect(isAppendRefused({ details, error })).toBe(false);
  });
});
