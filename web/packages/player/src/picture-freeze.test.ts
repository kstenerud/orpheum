// SPDX-License-Identifier: MPL-2.0

import Hls from "hls.js";
import { describe, expect, it } from "vitest";

import type { PlayPictureFreeze } from "./report.ts";
import {
  canWatchPictureFreezes,
  chunksAtFreezeOf,
  followChunksForFreezes,
  pictureFreezeAtLeastMs,
  startupDeviceOf,
  watchPictureFreezes,
  type ChunkFollowedHls,
  type FreezeWatchedVideo,
  type PresentedFrame,
} from "./picture-freeze.ts";

/** A stand-in video whose frames the test presents, as a test sets it. */
type FakeVideo = { -readonly [Key in keyof FreezeWatchedVideo]: FreezeWatchedVideo[Key] } & {
  /**
   * The browser presents a frame at atMs, the clock at positionS, the frame's own time mediaS
   * (positionS unless said) and its count of presented frames moved on by presentedSince (1 unless
   * said), and tells the waiting callbacks.
   */
  present: (
    atMs: number,
    positionS: number,
    frame?: { readonly mediaS?: number; readonly presentedSince?: number },
  ) => void;
};

/** A playing stand-in video, its frames presented as the test says. */
function fakeVideo(): FakeVideo {
  let callbacks: ((nowMs: number, frame: PresentedFrame) => void)[] = [];
  let presented = 0;
  const video: FakeVideo = Object.assign(new EventTarget(), {
    paused: false,
    seeking: false,
    ended: false,
    readyState: 4,
    currentTime: 0,
    buffered: { length: 1, start: () => 50, end: () => 72.5 },
    getVideoPlaybackQuality: () => ({ totalVideoFrames: 1440, droppedVideoFrames: 9 }),
    requestVideoFrameCallback: (callback: (nowMs: number, frame: PresentedFrame) => void) => {
      callbacks.push(callback);
      return callbacks.length;
    },
    present: (
      atMs: number,
      positionS: number,
      frame: { readonly mediaS?: number; readonly presentedSince?: number } = {},
    ) => {
      video.currentTime = positionS;
      presented += frame.presentedSince ?? 1;
      const waiting = callbacks;
      callbacks = [];
      for (const callback of waiting) {
        callback(atMs, {
          presentationTime: atMs,
          mediaTime: frame.mediaS ?? positionS,
          presentedFrames: presented,
        });
      }
    },
  });
  return video;
}

/** A watch of a fake video on a fake page, with the freezes it told. */
function watched(): {
  video: FakeVideo;
  page: EventTarget;
  freezes: PlayPictureFreeze[];
  hide: (isHidden: boolean) => void;
  stop: () => void;
} {
  const video = fakeVideo();
  const page = new EventTarget();
  const freezes: PlayPictureFreeze[] = [];
  let isHiddenNow = false;
  const stop = watchPictureFreezes(video, {
    onFreeze: (freeze) => freezes.push(freeze),
    isHidden: () => isHiddenNow,
    page,
    // The main thread hears of the next frame 12 ms after it is shown.
    nowMs: () => 61_547 + 12,
    longestTaskWithin: (fromMs, toMs) => (fromMs === 60_012 && toMs === 61_547 ? 88 : undefined),
    chunksAt: (positionS) => (positionS > 0 ? { playingLevel: 4, loadingBytes: 16_900_000 } : {}),
    heap: () => ({ usedJSHeapSize: 41_000_000, jsHeapSizeLimit: 1_024_000_000 }),
  });
  return {
    video,
    page,
    freezes,
    hide: (isHidden) => {
      isHiddenNow = isHidden;
      page.dispatchEvent(new Event("visibilitychange"));
    },
    stop,
  };
}

describe("watchPictureFreezes", () => {
  it("reports a picture that stood still while the clock ran, with what it read there", () => {
    const { video, freezes } = watched();
    video.present(59_970, 59.97);
    video.present(60_012, 60.012);
    // 1535 ms on, one frame later, the clock 1.52 s on and the frame 1.542 s on.
    video.present(61_547, 61.532, { mediaS: 61.554 });
    expect(freezes).toEqual([
      {
        positionMs: 60_012,
        stoodStillMs: 1535,
        clockRanMs: 1520,
        mediaJumpMs: 1542,
        decodedFrames: 1440,
        droppedFrames: 9,
        aheadMs: 10_968,
        behindMs: 11_532,
        playingLevel: 4,
        loadingBytes: 16_900_000,
        longestTaskMs: 88,
        frameCallbackLateMs: 12,
        jsHeapUsedMb: 41,
        jsHeapLimitMb: 1024,
      },
    ]);
  });

  it("reports no gap shorter than a freeze", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.present(60_000 + pictureFreezeAtLeastMs - 1, 60.249);
    expect(freezes).toEqual([]);
  });

  it("reports a gap of a freeze's length at once", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.present(60_000 + pictureFreezeAtLeastMs, 60.25);
    expect(freezes.map((freeze) => freeze.stoodStillMs)).toEqual([pictureFreezeAtLeastMs]);
  });

  it("reports no gap of a paused video", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.paused = true;
    video.dispatchEvent(new Event("pause"));
    video.paused = false;
    video.present(62_000, 60.5);
    expect(freezes).toEqual([]);
  });

  it("reports no gap still paused as the frame comes", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.paused = true;
    video.present(62_000, 60.5);
    expect(freezes).toEqual([]);
  });

  it("reports no gap across a seek", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.dispatchEvent(new Event("seeking"));
    video.present(62_000, 90);
    expect(freezes).toEqual([]);
  });

  it("reports no gap of a video seeking as the frame comes", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.seeking = true;
    video.present(62_000, 90);
    expect(freezes).toEqual([]);
  });

  it("reports no gap while the page is hidden, nor the gap it was hidden across", () => {
    const { video, freezes, hide } = watched();
    video.present(60_000, 60);
    hide(true);
    video.present(62_000, 62);
    hide(false);
    video.present(64_000, 64);
    expect(freezes).toEqual([]);
  });

  it("reports no gap of a video waiting for data", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.dispatchEvent(new Event("waiting"));
    video.present(62_000, 60.1);
    video.readyState = 2;
    video.present(64_000, 60.2);
    expect(freezes).toEqual([]);
  });

  it("reports no gap of a video ended", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.ended = true;
    video.present(62_000, 60.5);
    video.ended = false;
    video.dispatchEvent(new Event("ended"));
    video.present(64_000, 61);
    expect(freezes).toEqual([]);
  });

  it("reports no gap whose clock stood still too", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.present(62_000, 60);
    expect(freezes).toEqual([]);
  });

  it("reports no gap across which the browser presented many frames, heard late", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.present(61_000, 61, { presentedSince: 24 });
    expect(freezes).toEqual([]);
  });

  it("watches again after an interruption, from the next frame", () => {
    const { video, freezes } = watched();
    video.present(60_000, 60);
    video.dispatchEvent(new Event("seeking"));
    video.present(62_000, 90);
    video.present(62_600, 90.6);
    expect(freezes.map((freeze) => freeze.positionMs)).toEqual([90_000]);
  });

  it("hears no frame once stopped", () => {
    const { video, freezes, stop } = watched();
    video.present(60_000, 60);
    stop();
    video.present(62_000, 62);
    expect(freezes).toEqual([]);
  });

  it("watches nothing where the browser does not tell of its frames", () => {
    const video = Object.assign(fakeVideo(), { requestVideoFrameCallback: undefined });
    const freezes: PlayPictureFreeze[] = [];
    const stop = watchPictureFreezes(video, { onFreeze: (freeze) => freezes.push(freeze) });
    stop();
    expect(canWatchPictureFreezes(video)).toBe(false);
    expect(canWatchPictureFreezes(fakeVideo())).toBe(true);
    expect(freezes).toEqual([]);
  });
});

/** A stand-in hls.js that tells its listeners what the test says, its level 1 of codec. */
function fakeHls(
  codec = "hvc1.1.6.L120.90",
): ChunkFollowedHls & { tell: (event: string, data: unknown) => void } {
  const listeners = new Map<string, ((event: string, data: never) => void)[]>();
  return {
    levels: [
      { bitrate: 3_000_000, videoCodec: "avc1.64001f" },
      { bitrate: 27_500_000, videoCodec: codec },
    ],
    on: (event: string, listener: (event: string, data: never) => void) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    },
    tell: (event, data) => {
      for (const listener of listeners.get(event) ?? []) {
        listener(event, data as never);
      }
    },
  };
}

/** A chunk as hls.js tells of it. */
function chunk(
  type: string,
  level: number,
  load: { readonly loaded: number; readonly startMs: number; readonly endMs: number },
): object {
  const loading = { start: load.startMs, end: load.endMs };
  return { type, level, duration: 6, stats: { loaded: load.loaded, loading } };
}

describe("chunksAtFreezeOf", () => {
  it("reads nothing of a video not played in chunks", () => {
    expect(chunksAtFreezeOf({}, 60, 1000)).toEqual({});
  });

  it("cuts a long codec's name by characters, as the server counts them, never halving one", () => {
    const hls = fakeHls(`a${"😀".repeat(60)}`);
    const video = {};
    followChunksForFreezes(hls, video);
    hls.tell(Hls.Events.FRAG_CHANGED, {
      frag: chunk("main", 1, { loaded: 0, startMs: 0, endMs: 0 }),
    });
    expect(chunksAtFreezeOf(video, 60, 1000).videoCodec).toBe(`a${"😀".repeat(60)}`);
  });

  it("reads the picture's chunk on its way, its last, its last append and its buffers", () => {
    const hls = fakeHls();
    const video = {};
    followChunksForFreezes(hls, video);
    hls.tell(Hls.Events.FRAG_CHANGED, {
      frag: chunk("main", 1, { loaded: 0, startMs: 0, endMs: 0 }),
    });
    hls.tell(Hls.Events.FRAG_LOADING, {
      frag: chunk("main", 1, { loaded: 0, startMs: 50_000, endMs: 0 }),
    });
    hls.tell(Hls.Events.FRAG_LOADED, {
      frag: chunk("main", 1, { loaded: 4_200_000, startMs: 50_000, endMs: 52_100 }),
    });
    hls.tell(Hls.Events.FRAG_LOADING, {
      frag: chunk("audio", 0, { loaded: 0, startMs: 53_000, endMs: 0 }),
    });
    hls.tell(Hls.Events.FRAG_LOADING, {
      frag: chunk("main", 1, { loaded: 16_900_000, startMs: 53_600, endMs: 0 }),
    });
    hls.tell(Hls.Events.BUFFER_APPENDED, {
      type: "video",
      timeRanges: {
        video: { length: 1, start: () => 50, end: () => 72.4 },
        audio: { length: 1, start: () => 40, end: () => 80.1 },
      },
      chunkMeta: { buffering: { video: { executeStart: 52_152, executeEnd: 52_200 } } },
    });
    expect(chunksAtFreezeOf(video, 60, 54_500)).toEqual({
      videoAheadMs: 12_400,
      videoBehindMs: 10_000,
      audioAheadMs: 20_100,
      audioBehindMs: 20_000,
      playingLevel: 1,
      playingLevelKbps: 27_500,
      videoCodec: "hvc1.1.6.L120.90",
      loadingLevel: 1,
      loadingForMs: 900,
      loadingBytes: 16_900_000,
      lastChunkLevel: 1,
      lastChunkBytes: 4_200_000,
      lastChunkMs: 6000,
      lastChunkLoadMs: 2100,
      lastChunkKbps: 5600,
      lastChunkAgoMs: 2400,
      lastAppendMs: 48,
      lastAppendAgoMs: 2300,
    });
  });
});

describe("startupDeviceOf", () => {
  it("tells the device's memory and processors where its browser says them", () => {
    const video = fakeVideo();
    expect(
      startupDeviceOf(
        Object.assign({ userAgent: "AFTSS", hardwareConcurrency: 4 }, { deviceMemory: 0.5 }),
        video,
      ),
    ).toEqual({ deviceMemoryGb: 0.5, hardwareConcurrency: 4, isPictureWatched: true });
    expect(startupDeviceOf({ userAgent: "Firefox" }, video)).toEqual({ isPictureWatched: true });
  });
});
