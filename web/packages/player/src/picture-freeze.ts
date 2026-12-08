// SPDX-License-Identifier: MPL-2.0

/**
 * Where a playing video's picture stood still while its clock ran, and what the player read as the
 * next frame came, for the play report (pictureFreezes). A Fire TV's picture stopped for half a
 * second now and then, the sound playing on, and no report said so; the owner asked for the
 * evidence before anything is changed (the owner, 2026-12-01). It reads only: it changes nothing of
 * how the video plays.
 *
 * A freeze is a gap of at least pictureFreezeAtLeastMs between two frames the browser presented
 * (requestVideoFrameCallback), across which the video stayed playing (not paused, seeking, ended or
 * waiting for data, readyState at least HAVE_FUTURE_DATA, its page shown) and its position moved
 * on, and which the browser counts as one frame presented after the other: a page's main thread
 * busy while the compositor shows frames hears of them late, many at once, and that is no freeze of
 * the picture. A browser without requestVideoFrameCallback is watched for none.
 */

import { firstCharacters } from "@orpheum/sdk";
import { isPageHidden, longTasksOf } from "@orpheum/sdk-web";
import Hls from "hls.js";

import { BusyPage } from "./abr-busy.ts";
import { deviceFactsOf } from "./forward-buffer.ts";
import { framesShownOf, type FrameCountingMedia } from "./frames.ts";
import type { PlayPictureFreeze, PlayStartup } from "./report.ts";

/** How long a picture stands still, in ms, before it is reported as a freeze. */
export const pictureFreezeAtLeastMs = 250;

/** HTMLMediaElement.HAVE_FUTURE_DATA, the least a video playing on holds. */
const haveFutureData = 3;

/** How long a codec's name may be, as the server takes it (PictureFreezeBody.VideoCodec). */
const videoCodecMost = 100;

/** A frame the browser presented, as requestVideoFrameCallback tells it. */
export interface PresentedFrame {
  readonly presentationTime: number;
  readonly mediaTime: number;
  readonly presentedFrames?: number;
}

/** Ranges of media held, as a video's buffered and a source buffer's are read. */
type Ranges = Pick<TimeRanges, "length" | "start" | "end">;

/** The part of a video a freeze is watched on. */
export type FreezeWatchedVideo = EventTarget &
  FrameCountingMedia &
  Pick<HTMLVideoElement, "paused" | "seeking" | "ended" | "readyState" | "currentTime"> & {
    readonly buffered: Ranges;
    readonly requestVideoFrameCallback?:
      ((callback: (nowMs: number, frame: PresentedFrame) => void) => number) | undefined;
    readonly cancelVideoFrameCallback?: (handle: number) => void;
  };

/** What a chunked playback read of its chunks at a freeze (chunksAtFreezeOf). */
export type ChunksAtFreeze = Pick<
  PlayPictureFreeze,
  | "videoAheadMs"
  | "videoBehindMs"
  | "audioAheadMs"
  | "audioBehindMs"
  | "playingLevel"
  | "playingLevelKbps"
  | "videoCodec"
  | "loadingLevel"
  | "loadingForMs"
  | "loadingBytes"
  | "lastChunkLevel"
  | "lastChunkBytes"
  | "lastChunkMs"
  | "lastChunkLoadMs"
  | "lastChunkKbps"
  | "lastChunkAgoMs"
  | "lastAppendMs"
  | "lastAppendAgoMs"
>;

/** The page's script heap, as Chromium says it (performance.memory); undefined elsewhere. */
interface ScriptHeap {
  readonly usedJSHeapSize: number;
  readonly jsHeapSizeLimit: number;
}

/** The longest of the page's long tasks overlapping fromMs to toMs, in ms; undefined for none. */
type LongestTaskWithin = (fromMs: number, toMs: number) => number | undefined;

/** What watching a video's picture needs; each but onFreeze has the page's own for its default. */
export interface FreezeWatchOptions {
  readonly onFreeze: (freeze: PlayPictureFreeze) => void;
  /** Whether the page is hidden; the SDK's isPageHidden. */
  readonly isHidden?: () => boolean;
  /** Where the page's visibilitychange is heard; the document. */
  readonly page?: EventTarget | undefined;
  /** performance.now's clock, which the browser times its frames by. */
  readonly nowMs?: () => number;
  /** The page's long tasks, where the browser reports them (BusyPage). */
  readonly longestTaskWithin?: LongestTaskWithin;
  /** What a chunked playback read of its chunks; chunksAtFreezeOf. */
  readonly chunksAt?: (positionS: number, nowMs: number) => ChunksAtFreeze;
  /** The page's script heap; performance.memory. */
  readonly heap?: () => ScriptHeap | undefined;
}

/** Whether video's browser tells when its frames are presented, so its freezes can be watched. */
export function canWatchPictureFreezes(
  video: Pick<FreezeWatchedVideo, "requestVideoFrameCallback">,
): boolean {
  return typeof video.requestVideoFrameCallback === "function";
}

/**
 * What a playback's start tells of its device and its picture's watching: the device's memory and
 * processors, where its browser says them, and whether video's freezes are watched (a Fire TV Stick
 * of 922 MB froze its picture with its memory short; the owner, 2026-12-01).
 */
export function startupDeviceOf(
  navigatorLike: { readonly userAgent: string; readonly hardwareConcurrency?: number },
  video: Pick<FreezeWatchedVideo, "requestVideoFrameCallback">,
): Pick<PlayStartup, "deviceMemoryGb" | "hardwareConcurrency" | "isPictureWatched"> {
  const { deviceMemoryGb } = deviceFactsOf(navigatorLike);
  const processors = navigatorLike.hardwareConcurrency;
  return {
    ...(deviceMemoryGb === undefined ? {} : { deviceMemoryGb }),
    ...(typeof processors === "number" && processors > 0
      ? { hardwareConcurrency: Math.round(processors) }
      : {}),
    isPictureWatched: canWatchPictureFreezes(video),
  };
}

/** The events after which the next frame's gap says nothing of a freeze: the video stopped or moved. */
const interruptions = ["pause", "seeking", "waiting", "ended", "emptied"] as const;

/** A non-negative whole number. */
function whole(value: number): number {
  return Math.max(0, Math.round(value));
}

/** What ranges hold ahead of and behind positionS, in ms; both 0 where they hold nothing there. */
function heldAroundMs(
  ranges: Ranges,
  positionS: number,
): { readonly aheadMs: number; readonly behindMs: number } {
  for (let index = 0; index < ranges.length; index++) {
    const start = ranges.start(index);
    const end = ranges.end(index);
    if (start <= positionS && positionS <= end) {
      return {
        aheadMs: whole((end - positionS) * 1000),
        behindMs: whole((positionS - start) * 1000),
      };
    }
  }
  return { aheadMs: 0, behindMs: 0 };
}

/** The page's script heap where the browser says it (Chromium's performance.memory). */
function pageHeap(): ScriptHeap | undefined {
  const memory: unknown = Reflect.get(performance, "memory");
  if (typeof memory !== "object" || memory === null) {
    return undefined;
  }
  const used: unknown = Reflect.get(memory, "usedJSHeapSize");
  const limit: unknown = Reflect.get(memory, "jsHeapSizeLimit");
  return typeof used === "number" && typeof limit === "number"
    ? { usedJSHeapSize: used, jsHeapSizeLimit: limit }
    : undefined;
}

/** The last frame seen, and the video's position as it was seen. */
interface SeenFrame {
  readonly atMs: number;
  readonly mediaS: number;
  readonly presented: number | undefined;
  readonly positionS: number;
}

/** How many frames the browser presented from before to seen; 1 where it does not count them. */
function presentedBetween(before: SeenFrame, seen: SeenFrame): number {
  return seen.presented === undefined || before.presented === undefined
    ? 1
    : seen.presented - before.presented;
}

/** The readers a watch of video's freezes uses, options' or the page's own, and their stop. */
function readersOf(
  video: FreezeWatchedVideo,
  options: FreezeWatchOptions,
): { readonly readers: Readers; readonly stop: () => void } {
  const busy =
    options.longestTaskWithin === undefined ? new BusyPage(longTasksOf(globalThis)) : undefined;
  const readers: Readers = {
    longestTaskWithin:
      options.longestTaskWithin ?? ((fromMs, toMs) => busy?.longestWithin(fromMs, toMs)),
    chunksAt: options.chunksAt ?? ((positionS, atMs) => chunksAtFreezeOf(video, positionS, atMs)),
    heap: options.heap ?? pageHeap,
    nowMs: options.nowMs ?? (() => performance.now()),
  };
  return { readers, stop: () => busy?.stop() };
}

/**
 * The freeze found from before to seen, or undefined for none: a gap of pictureFreezeAtLeastMs or
 * more, one frame presented after the other, the clock moved on.
 */
function foundBetween(before: SeenFrame, seen: SeenFrame, nowMs: number): Found | undefined {
  const gapMs = seen.atMs - before.atMs;
  const clockRanMs = (seen.positionS - before.positionS) * 1000;
  const isFreeze =
    gapMs >= pictureFreezeAtLeastMs && clockRanMs > 0 && presentedBetween(before, seen) <= 1;
  return isFreeze ? { before, seen, gapMs, clockRanMs, nowMs } : undefined;
}

/** Whether video plays on, on a shown page, so a gap in its frames is a freeze. */
function playsOn(video: FreezeWatchedVideo, isHidden: () => boolean): boolean {
  return (
    !video.paused &&
    !video.seeking &&
    !video.ended &&
    video.readyState >= haveFutureData &&
    !isHidden()
  );
}

/**
 * Watches video's picture for freezes while it plays, telling onFreeze of each with what was read
 * as its next frame came. Returns the stop; where the browser cannot tell of its frames, it watches
 * nothing.
 */
export function watchPictureFreezes(
  video: FreezeWatchedVideo,
  options: FreezeWatchOptions,
): () => void {
  const request = video.requestVideoFrameCallback;
  if (typeof request !== "function") {
    return () => undefined;
  }
  const isHidden = options.isHidden ?? isPageHidden;
  const page = options.page ?? (typeof document === "undefined" ? undefined : document);
  const { readers, stop: stopReading } = readersOf(video, options);
  let last: SeenFrame | undefined;
  let isInterrupted = false;
  let isStopped = false;
  let handle = 0;
  const interrupt = (): void => {
    isInterrupted = true;
  };
  const onFrame = (_callbackNowMs: number, frame: PresentedFrame): void => {
    if (isStopped) {
      return;
    }
    const seen: SeenFrame = {
      atMs: frame.presentationTime,
      mediaS: frame.mediaTime,
      presented: frame.presentedFrames,
      positionS: video.currentTime,
    };
    const before = !isInterrupted && playsOn(video, isHidden) ? last : undefined;
    const found = before === undefined ? undefined : foundBetween(before, seen, readers.nowMs());
    if (found !== undefined) {
      options.onFreeze(freezeOf(video, found, readers));
    }
    last = seen;
    isInterrupted = false;
    handle = request.call(video, onFrame);
  };
  for (const event of interruptions) {
    video.addEventListener(event, interrupt);
  }
  page?.addEventListener("visibilitychange", interrupt);
  handle = request.call(video, onFrame);
  return () => {
    isStopped = true;
    video.cancelVideoFrameCallback?.call(video, handle);
    for (const event of interruptions) {
      video.removeEventListener(event, interrupt);
    }
    page?.removeEventListener("visibilitychange", interrupt);
    stopReading();
  };
}

/** What a freeze's report reads besides its video. */
interface Readers {
  readonly longestTaskWithin: LongestTaskWithin;
  readonly chunksAt: (positionS: number, nowMs: number) => ChunksAtFreeze;
  readonly heap: () => ScriptHeap | undefined;
  readonly nowMs: () => number;
}

/** A freeze found: its frames either side, its gap, how far the clock ran, and the clock now. */
interface Found {
  readonly before: SeenFrame;
  readonly seen: SeenFrame;
  readonly gapMs: number;
  readonly clockRanMs: number;
  readonly nowMs: number;
}

/** A freeze as reported: what was found, and what the player read as the next frame came. */
function freezeOf(video: FreezeWatchedVideo, found: Found, readers: Readers): PlayPictureFreeze {
  const { before, seen } = found;
  const frames = framesShownOf(video);
  const held = heldAroundMs(video.buffered, seen.positionS);
  const longestTaskMs = readers.longestTaskWithin(before.atMs, seen.atMs);
  const heap = readers.heap();
  return {
    positionMs: whole(before.positionS * 1000),
    stoodStillMs: whole(found.gapMs),
    clockRanMs: whole(found.clockRanMs),
    mediaJumpMs: whole((seen.mediaS - before.mediaS) * 1000),
    ...(frames === undefined
      ? {}
      : { decodedFrames: whole(frames.total), droppedFrames: whole(frames.dropped) }),
    aheadMs: held.aheadMs,
    behindMs: held.behindMs,
    ...readers.chunksAt(seen.positionS, found.nowMs),
    ...(longestTaskMs === undefined ? {} : { longestTaskMs: whole(longestTaskMs) }),
    frameCallbackLateMs: whole(found.nowMs - seen.atMs),
    ...(heap === undefined
      ? {}
      : {
          jsHeapUsedMb: whole(heap.usedJSHeapSize / 1_000_000),
          jsHeapLimitMb: whole(heap.jsHeapSizeLimit / 1_000_000),
        }),
  };
}

/** A chunk as hls.js tells of it. */
interface ToldChunk {
  readonly type: string;
  readonly level: number;
  readonly duration: number;
  readonly stats: {
    readonly loaded: number;
    readonly loading: { readonly start: number; readonly end: number };
  };
}

/** A quality in the master playlist, as hls.js keeps it. */
interface ToldLevel {
  readonly bitrate: number;
  readonly videoCodec?: string | undefined;
}

/** What a chunked playback keeps of its chunks for a freeze's report. */
interface ChunksKept {
  loading: ToldChunk | undefined;
  last:
    | {
        readonly chunk: ToldChunk;
        readonly bytes: number;
        readonly loadMs: number;
        readonly endMs: number;
      }
    | undefined;
  playingLevel: number | undefined;
  video: Ranges | undefined;
  audio: Ranges | undefined;
  lastAppend: { readonly ms: number; readonly endMs: number } | undefined;
  readonly levels: () => readonly ToldLevel[];
}

/** Each chunked playback's video's chunks, kept for its freezes. */
const chunksKept = new WeakMap<object, ChunksKept>();

/** An append's timing, as hls.js tells it, on performance.now's clock. */
interface AppendTiming {
  readonly executeStart: number;
  readonly executeEnd: number;
}

/** What following a chunked playback's chunks for its freezes needs of hls.js. */
export interface ChunkFollowedHls {
  readonly levels: readonly ToldLevel[];
  on: ((
    event:
      | typeof Hls.Events.FRAG_LOADING
      | typeof Hls.Events.FRAG_LOADED
      | typeof Hls.Events.FRAG_CHANGED,
    listener: (event: string, data: { readonly frag: ToldChunk }) => void,
  ) => void) &
    ((
      event: typeof Hls.Events.BUFFER_APPENDED,
      listener: (
        event: string,
        data: {
          readonly type: string;
          readonly timeRanges: Partial<Record<string, TimeRanges>>;
          readonly chunkMeta: { readonly buffering: Partial<Record<string, AppendTiming>> };
        },
      ) => void,
    ) => void);
}

/**
 * Keeps what video's chunked playback tells of its picture's chunks, its playing quality and its
 * buffers, as chunksAtFreezeOf reads them. Its listeners go with hls.js.
 */
export function followChunksForFreezes(hls: ChunkFollowedHls, video: object): void {
  const kept: ChunksKept = {
    loading: undefined,
    last: undefined,
    playingLevel: undefined,
    video: undefined,
    audio: undefined,
    lastAppend: undefined,
    levels: () => hls.levels,
  };
  chunksKept.set(video, kept);
  hls.on(Hls.Events.FRAG_LOADING, (_event, { frag }) => {
    if (frag.type === "main") {
      kept.loading = frag;
    }
  });
  hls.on(Hls.Events.FRAG_LOADED, (_event, { frag }) => {
    if (frag.type !== "main") {
      return;
    }
    const { loading } = frag.stats;
    kept.last = {
      chunk: frag,
      bytes: frag.stats.loaded,
      loadMs: loading.end - loading.start,
      endMs: loading.end,
    };
    if (kept.loading === frag) {
      kept.loading = undefined;
    }
  });
  hls.on(Hls.Events.FRAG_CHANGED, (_event, { frag }) => {
    kept.playingLevel = frag.level;
  });
  hls.on(Hls.Events.BUFFER_APPENDED, (_event, data) => {
    const { video: picture, audio, audiovideo } = data.timeRanges;
    kept.video = picture ?? audiovideo ?? kept.video;
    kept.audio = audio ?? audiovideo ?? kept.audio;
    const timing = data.chunkMeta.buffering[data.type];
    const isPicture = data.type === "video" || data.type === "audiovideo";
    if (isPicture && timing !== undefined && timing.executeEnd > 0) {
      kept.lastAppend = { ms: timing.executeEnd - timing.executeStart, endMs: timing.executeEnd };
    }
  });
}

/** What a chunked playback's picture's chunk on its way and its last loaded say at nowMs. */
function chunksLoadedAt(kept: ChunksKept, nowMs: number): ChunksAtFreeze {
  const { loading, last } = kept;
  return {
    ...(loading === undefined
      ? {}
      : {
          loadingLevel: loading.level,
          loadingForMs: whole(nowMs - loading.stats.loading.start),
          loadingBytes: whole(loading.stats.loaded),
        }),
    ...(last === undefined
      ? {}
      : {
          lastChunkLevel: last.chunk.level,
          lastChunkBytes: whole(last.bytes),
          lastChunkMs: whole(last.chunk.duration * 1000),
          lastChunkLoadMs: whole(last.loadMs),
          ...(last.chunk.duration > 0
            ? { lastChunkKbps: whole((last.bytes * 8) / last.chunk.duration / 1000) }
            : {}),
          lastChunkAgoMs: whole(nowMs - last.endMs),
        }),
  };
}

/** What a chunked playback's picture's and sound's buffers hold around positionS. */
function heldAt(kept: ChunksKept, positionS: number): ChunksAtFreeze {
  const pictureHeld = kept.video === undefined ? undefined : heldAroundMs(kept.video, positionS);
  const soundHeld = kept.audio === undefined ? undefined : heldAroundMs(kept.audio, positionS);
  return {
    ...(pictureHeld === undefined
      ? {}
      : { videoAheadMs: pictureHeld.aheadMs, videoBehindMs: pictureHeld.behindMs }),
    ...(soundHeld === undefined
      ? {}
      : { audioAheadMs: soundHeld.aheadMs, audioBehindMs: soundHeld.behindMs }),
  };
}

/** The quality a chunked playback plays, its rate and its codec, as its master playlist says. */
function playingOf(kept: ChunksKept): ChunksAtFreeze {
  const level = kept.playingLevel;
  if (level === undefined) {
    return {};
  }
  const playing = kept.levels()[level];
  const codec = playing?.videoCodec ?? "";
  return {
    playingLevel: level,
    ...(playing === undefined ? {} : { playingLevelKbps: whole(playing.bitrate / 1000) }),
    ...(codec === "" ? {} : { videoCodec: firstCharacters(codec, videoCodecMost) }),
  };
}

/**
 * What video's chunked playback, followed by followChunksForFreezes, holds and loads at positionS
 * at nowMs (performance.now's clock, hls.js's); nothing for a video not played in chunks.
 */
export function chunksAtFreezeOf(video: object, positionS: number, nowMs: number): ChunksAtFreeze {
  const kept = chunksKept.get(video);
  if (kept === undefined) {
    return {};
  }
  const { lastAppend } = kept;
  return {
    ...heldAt(kept, positionS),
    ...playingOf(kept),
    ...chunksLoadedAt(kept, nowMs),
    ...(lastAppend === undefined
      ? {}
      : {
          lastAppendMs: whole(lastAppend.ms),
          lastAppendAgoMs: whole(nowMs - lastAppend.endMs),
        }),
  };
}
