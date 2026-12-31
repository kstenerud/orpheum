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
} from "./picture-freeze.ts";
import type { PresentedFrame } from "@orpheum/sdk/media-element";

/** A stand-in video whose frames the test presents, as a test sets it. */
type FakeVideo = { -readonly [Key in keyof FreezeWatchedVideo]: FreezeWatchedVideo[Key] } & {
  /**
   * The browser presents a frame at seenMonoMs, the clock at positionSeconds, the frame's own time mediaSeconds
   * (positionSeconds unless said) and its count of presented frames moved on by presentedSince (1 unless
   * said), and tells the waiting callbacks.
   */
  present: (
    seenMonoMs: number,
    positionSeconds: number,
    frame?: { readonly mediaSeconds?: number; readonly presentedSince?: number },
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
      seenMonoMs: number,
      positionSeconds: number,
      frame: { readonly mediaSeconds?: number; readonly presentedSince?: number } = {},
    ) => {
      video.currentTime = positionSeconds;
      presented += frame.presentedSince ?? 1;
      const waiting = callbacks;
      callbacks = [];
      for (const callback of waiting) {
        callback(seenMonoMs, {
          presentationTime: seenMonoMs,
          expectedDisplayTime: seenMonoMs,
          mediaTime: frame.mediaSeconds ?? positionSeconds,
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
    longestTaskWithin: (fromMs, toMs) =>
      fromMs === 60_012 && toMs === 61_547
        ? { durationMs: 88, cause: `longest script appended 80 ms${" ".repeat(400)}` }
        : undefined,
    chunksAt: (positionSeconds) =>
      positionSeconds > 0 ? { playingLevel: 4, loadingBytes: 16_900_000 } : {},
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
    video.present(61_547, 61.532, { mediaSeconds: 61.554 });
    expect(freezes).toEqual<PlayPictureFreeze[]>([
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
        // What took the task's time, no longer than the server takes.
        longestTaskCause: `longest script appended 80 ms${" ".repeat(300)}`.slice(0, 300),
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

  it("reports no gap from a frame shown before a start waiting for its press", () => {
    const { video, freezes } = watched();
    // A start that may not play by itself shows its first frame paused, and fires no pause event.
    video.paused = true;
    video.present(60_000, 60);
    video.paused = false;
    video.present(87_791, 60.043);
    expect(freezes).toEqual([]);
    video.present(87_791 + pictureFreezeAtLeastMs, 60.293);
    expect(freezes.map((freeze) => freeze.stoodStillMs)).toEqual([pictureFreezeAtLeastMs]);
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

  it("reports no gap across which the browser counted the frames of a playing picture", () => {
    const { video, freezes } = watched();
    let total = 1440;
    video.getVideoPlaybackQuality = () => ({ totalVideoFrames: total, droppedVideoFrames: 9 });
    video.present(60_000, 60);
    // A Chromecast's browser tells of the next frame 30 s on, having shown 520 meanwhile.
    total += 520;
    video.present(90_000, 90);
    expect(freezes).toEqual([]);
  });

  it("reports a gap across which the count rose by the frames either side of it alone", () => {
    const { video, freezes } = watched();
    let total = 1440;
    video.getVideoPlaybackQuality = () => ({ totalVideoFrames: total, droppedVideoFrames: 9 });
    video.present(60_000, 60);
    total += 2;
    video.present(60_300, 60.3);
    expect(freezes.map((freeze) => freeze.stoodStillMs)).toEqual([300]);
  });

  it("reports a gap whose frames the browser counted as dropped, not shown", () => {
    const { video, freezes } = watched();
    let dropped = 9;
    video.getVideoPlaybackQuality = () => ({
      totalVideoFrames: 1431 + dropped,
      droppedVideoFrames: dropped,
    });
    video.present(60_000, 60);
    dropped += 36;
    video.present(61_500, 61.5);
    expect(freezes.map((freeze) => freeze.stoodStillMs)).toEqual([1500]);
  });

  describe("where the browser shows frames and tells of none (a Chromecast)", () => {
    /** A watch of a video telling of no frame, its clock and count moved by the test. */
    function counted(isToldOfFrames = false): {
      video: FakeVideo;
      freezes: PlayPictureFreeze[];
      /** A timeupdate at seenMonoMs, the clock at positionSeconds, the count of frames shown at total. */
      update: (seenMonoMs: number, positionSeconds: number, total: number) => void;
    } {
      const video = fakeVideo();
      if (!isToldOfFrames) {
        video.requestVideoFrameCallback = undefined;
      }
      const freezes: PlayPictureFreeze[] = [];
      let nowMs = 0;
      let shown = 0;
      video.getVideoPlaybackQuality = () => ({ totalVideoFrames: shown, droppedVideoFrames: 0 });
      watchPictureFreezes(video, {
        onFreeze: (freeze) => freezes.push(freeze),
        isHidden: () => false,
        page: new EventTarget(),
        nowMs: () => nowMs,
        longestTaskWithin: () => undefined,
        chunksAt: () => ({}),
        heap: () => undefined,
      });
      return {
        video,
        freezes,
        update: (seenMonoMs, positionSeconds, total) => {
          nowMs = seenMonoMs;
          shown = total;
          video.currentTime = positionSeconds;
          video.dispatchEvent(new Event("timeupdate"));
        },
      };
    }

    it("reports the clock run on while the count stood, as the count next rises", () => {
      const { freezes, update } = counted();
      update(60_000, 60, 1440);
      update(61_000, 61, 1465);
      update(62_000, 62, 1465);
      update(63_000, 63, 1465);
      expect(freezes).toEqual([]);
      update(64_100, 64.05, 1490);
      expect(freezes).toEqual([
        {
          positionMs: 61_000,
          stoodStillMs: 3100,
          clockRanMs: 3050,
          mediaJumpMs: 3050,
          decodedFrames: 1490,
          droppedFrames: 0,
          aheadMs: 8450,
          behindMs: 14_050,
        },
      ]);
    });

    it("reports nothing of a count that moves once a second, a beat late now and then", () => {
      const { freezes, update } = counted();
      for (let second = 0; second < 40; second += 1) {
        // Read four times a second; the count's lump comes each 1.03 s.
        for (let quarter = 0; quarter < 4; quarter += 1) {
          const seenMonoMs = 60_000 + second * 1000 + quarter * 250;
          update(
            seenMonoMs,
            seenMonoMs / 1000,
            1440 + Math.floor((seenMonoMs - 60_000) / 1030) * 25,
          );
        }
      }
      expect(freezes).toEqual([]);
    });

    it("reports no stretch under the least, nor one the clock stood through", () => {
      const { freezes, update } = counted();
      update(60_000, 60, 1440);
      update(61_000, 61, 1465);
      update(62_900, 62.9, 1490);
      update(66_000, 62.9, 1490);
      update(66_100, 63, 1492);
      expect(freezes).toEqual([]);
    });

    it("reports no stretch across a pause, a seek or a wait", () => {
      const { video, freezes, update } = counted();
      update(60_000, 60, 1440);
      update(61_000, 61, 1465);
      video.dispatchEvent(new Event("seeking"));
      update(64_000, 90, 1465);
      update(65_000, 91, 1490);
      video.paused = true;
      update(70_000, 91, 1490);
      video.paused = false;
      update(75_000, 96, 1500);
      expect(freezes).toEqual([]);
    });

    it("leaves a freeze to the frames told of where they are, reporting it once", () => {
      const { video, freezes, update } = counted(true);
      update(60_000, 60, 1440);
      video.present(60_000, 60);
      update(61_000, 61, 1465);
      video.present(61_000, 61);
      // The picture stands 5 s; the count rises as its next frame comes, told of just after.
      update(63_500, 63.5, 1465);
      update(66_000, 66, 1466);
      video.present(66_000, 66);
      expect(freezes.map((freeze) => freeze.stoodStillMs)).toEqual([5000]);
      expect(freezes[0]?.frameCallbackLateMs).toBe(0);
    });
  });

  it("watches nothing where the browser neither tells of its frames nor counts them", () => {
    const video = Object.assign(fakeVideo(), { requestVideoFrameCallback: undefined });
    Reflect.deleteProperty(video, "getVideoPlaybackQuality");
    const freezes: PlayPictureFreeze[] = [];
    const stop = watchPictureFreezes(video, { onFreeze: (freeze) => freezes.push(freeze) });
    stop();
    expect(canWatchPictureFreezes(video)).toBe(false);
    expect(canWatchPictureFreezes(fakeVideo())).toBe(true);
    expect(
      canWatchPictureFreezes(Object.assign(fakeVideo(), { requestVideoFrameCallback: undefined })),
    ).toBe(true);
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
