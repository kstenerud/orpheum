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
 * the picture. Nor is a gap across which the browser's own count of frames shown
 * (getVideoPlaybackQuality) rose as a playing picture's does: a Chromecast's browser tells of a
 * frame after a seek and of none in plain play, its picture playing on, and each such gap was
 * reported as a freeze (measured, 2026-12-09).
 *
 * Where the count rises and no frame is told of, the count alone is watched, at each timeupdate: a
 * freeze there is the clock run on by countedFreezeAtLeastMs or more while the count stood. That
 * browser moves its count about once a second, in a lump, so no shorter freeze shows in it. A
 * browser with neither requestVideoFrameCallback nor the count is watched for none.
 */

import { firstCharacters } from "@orpheum/sdk/characters";
import { isPageHidden, longTasksOf } from "@orpheum/sdk-web";
import Hls from "hls.js";

import { BusyPage, type LongTask } from "./abr-busy.ts";
import { deviceFactsOf } from "./forward-buffer.ts";
import { framesShownOf, type FrameCountingMedia } from "./frames.ts";
import type { PlayPictureFreeze, PlayStartup } from "./report.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** How long a picture stands still, in ms, before it is reported as a freeze. */
export const pictureFreezeAtLeastMs = 250;

/**
 * How far a video's clock runs, in ms, while its browser's count of frames shown stands, before it
 * is reported as a freeze where no frame is told of: twice the second at which a Chromecast's count
 * moves. A justified constant.
 */
const countedFreezeAtLeastMs = 2000;

/**
 * The most frames a second the count may rise across a gap in the frames told of for the gap to be
 * a freeze: under half of the slowest film's 24, so a picture that stood for most of the gap; above
 * it the picture played and the browser told of no frame.
 */
const shownPerSecondInFreezeAtMost = 10;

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
  Pick<VideoElement, "paused" | "seeking" | "ended" | "readyState" | "currentTime"> & {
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

/**
 * The longest of the page's long tasks overlapping fromMs to toMs, its length in ms and what took
 * its time where the browser says; undefined for none.
 */
type LongestTaskWithin = (
  fromMs: number,
  toMs: number,
) => Pick<LongTask, "durationMs" | "cause"> | undefined;

/** How long a long task's cause may be, as the server takes it (PictureFreezeBody.LongestTaskCause). */
const longestTaskCauseMost = 300;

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
  readonly chunksAt?: (positionSeconds: number, nowMs: number) => ChunksAtFreeze;
  /** The page's script heap; performance.memory. */
  readonly heap?: () => ScriptHeap | undefined;
}

/** What of a video says whether its freezes can be watched. */
type FreezeWatchable = Pick<FreezeWatchedVideo, "requestVideoFrameCallback"> & FrameCountingMedia;

/**
 * Whether video's browser tells when its frames are presented or counts those it showed, so its
 * freezes can be watched.
 */
export function canWatchPictureFreezes(video: FreezeWatchable): boolean {
  return (
    typeof video.requestVideoFrameCallback === "function" ||
    typeof video.getVideoPlaybackQuality === "function"
  );
}

/**
 * What a playback's start tells of its device and its picture's watching: the device's memory and
 * processors, where its browser says them, and whether video's freezes are watched (a Fire TV Stick
 * of 922 MB froze its picture with its memory short; the owner, 2026-12-01).
 */
export function startupDeviceOf(
  navigatorLike: { readonly userAgent: string; readonly hardwareConcurrency?: number },
  video: FreezeWatchable,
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

/** What ranges hold ahead of and behind positionSeconds, in ms; both 0 where they hold nothing there. */
function heldAroundMs(
  ranges: Ranges,
  positionSeconds: number,
): { readonly aheadMs: number; readonly behindMs: number } {
  for (let index = 0; index < ranges.length; index++) {
    const start = ranges.start(index);
    const end = ranges.end(index);
    if (start <= positionSeconds && positionSeconds <= end) {
      return {
        aheadMs: whole((end - positionSeconds) * 1000),
        behindMs: whole((positionSeconds - start) * 1000),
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
  readonly seenMonoMs: number;
  readonly mediaSeconds: number;
  readonly presented: number | undefined;
  readonly positionSeconds: number;
  /** The frames the browser counts as shown since the video began, where it counts them. */
  readonly shown: number | undefined;
}

/** The frames video's browser counts as shown, not dropped, since it began; undefined for no count. */
function shownOf(video: FrameCountingMedia): number | undefined {
  const frames = framesShownOf(video);
  return frames === undefined ? undefined : frames.total - frames.dropped;
}

/**
 * Whether the browser's count of frames shown rose from before to seen as a playing picture's
 * does; false where it counts none, or began its count again.
 */
function playedBetween(before: SeenFrame, seen: SeenFrame): boolean {
  if (before.shown === undefined || seen.shown === undefined || seen.shown < before.shown) {
    return false;
  }
  const gapSeconds = (seen.seenMonoMs - before.seenMonoMs) / 1000;
  return seen.shown - before.shown > gapSeconds * shownPerSecondInFreezeAtMost;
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
      options.longestTaskWithin ?? ((fromMs, toMs) => busy?.longestTaskWithin(fromMs, toMs)),
    chunksAt:
      options.chunksAt ??
      ((positionSeconds, nowMs) => chunksAtFreezeOf(video, positionSeconds, nowMs)),
    heap: options.heap ?? pageHeap,
    nowMs: options.nowMs ?? (() => performance.now()),
  };
  return { readers, stop: () => busy?.stop() };
}

/**
 * The freeze found from before to seen, or undefined for none: a gap of pictureFreezeAtLeastMs or
 * more, one frame presented after the other, the clock moved on, the count of frames shown not
 * risen as a playing picture's.
 */
function foundBetween(before: SeenFrame, seen: SeenFrame, nowMs: number): Found | undefined {
  const gapMs = seen.seenMonoMs - before.seenMonoMs;
  const clockRanMs = (seen.positionSeconds - before.positionSeconds) * 1000;
  const isFreeze =
    gapMs >= pictureFreezeAtLeastMs &&
    clockRanMs > 0 &&
    presentedBetween(before, seen) <= 1 &&
    !playedBetween(before, seen);
  return isFreeze ? { before, seen, gapMs, clockRanMs, nowMs, isCounted: false } : undefined;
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

/** A way of watching a video's picture, told of what stops or moves the video, and stopped. */
interface PictureWatch {
  readonly interrupt: () => void;
  readonly stop: () => void;
}

/** What a way of watching a picture is given: the page's readers, and where its freezes go. */
interface WatchGiven {
  readonly isHidden: () => boolean;
  readonly nowMs: () => number;
  readonly onFound: (found: Found) => void;
}

/**
 * Watches the frames video's browser tells of (requestVideoFrameCallback), where it tells of them.
 * isFresh says whether it told of one within countedFreezeAtLeastMs, so the count is not watched
 * beside it.
 */
function watchFramesTold(
  video: FreezeWatchedVideo,
  given: WatchGiven,
): PictureWatch & { readonly isFresh: () => boolean } {
  const request = video.requestVideoFrameCallback;
  if (typeof request !== "function") {
    return { interrupt: () => undefined, stop: () => undefined, isFresh: () => false };
  }
  let last: SeenFrame | undefined;
  // Whether the video played on as last was seen: a frame shown while paused (a start waiting for
  // its press fires no pause event) begins no gap, however long the press takes.
  let didLastPlayOn = false;
  let isInterrupted = false;
  let isStopped = false;
  let handle = 0;
  const onFrame = (_callbackNowMs: number, frame: PresentedFrame): void => {
    if (isStopped) {
      return;
    }
    const seen: SeenFrame = {
      seenMonoMs: frame.presentationTime,
      mediaSeconds: frame.mediaTime,
      presented: frame.presentedFrames,
      positionSeconds: video.currentTime,
      shown: shownOf(video),
    };
    const isPlayingOn = playsOn(video, given.isHidden);
    const before = !isInterrupted && isPlayingOn && didLastPlayOn ? last : undefined;
    const found = before === undefined ? undefined : foundBetween(before, seen, given.nowMs());
    if (found !== undefined) {
      given.onFound(found);
    }
    last = seen;
    didLastPlayOn = isPlayingOn;
    isInterrupted = false;
    handle = request.call(video, onFrame);
  };
  handle = request.call(video, onFrame);
  return {
    interrupt: () => {
      isInterrupted = true;
    },
    stop: () => {
      isStopped = true;
      video.cancelVideoFrameCallback?.call(video, handle);
    },
    isFresh: () => last !== undefined && given.nowMs() - last.seenMonoMs < countedFreezeAtLeastMs,
  };
}

/**
 * Watches the browser's count of frames shown at each of video's timeupdates, for the browser that
 * shows frames and tells of none: only a rise of the count with no frame fresh (areFramesFresh)
 * starts a stretch, so a freeze the frames told of measure is not reported twice. A stretch across
 * which the clock ran countedFreezeAtLeastMs or more is a freeze, found as the count next rises.
 */
function watchFramesCounted(
  video: FreezeWatchedVideo,
  given: WatchGiven & { readonly areFramesFresh: () => boolean },
): PictureWatch {
  let lastShown: number | undefined;
  let rose: SeenFrame | undefined;
  const interrupt = (): void => {
    lastShown = undefined;
    rose = undefined;
  };
  const onTimeUpdate = (): void => {
    const shown = playsOn(video, given.isHidden) ? shownOf(video) : undefined;
    if (shown === undefined || lastShown === undefined || shown < lastShown) {
      interrupt();
      lastShown = shown;
      return;
    }
    if (shown === lastShown) {
      return;
    }
    lastShown = shown;
    if (given.areFramesFresh()) {
      rose = undefined;
      return;
    }
    const nowMs = given.nowMs();
    const positionSeconds = video.currentTime;
    const seen: SeenFrame = {
      seenMonoMs: nowMs,
      mediaSeconds: positionSeconds,
      presented: undefined,
      positionSeconds,
      shown,
    };
    const clockRanMs = rose === undefined ? 0 : (positionSeconds - rose.positionSeconds) * 1000;
    if (rose !== undefined && clockRanMs >= countedFreezeAtLeastMs) {
      given.onFound({
        before: rose,
        seen,
        gapMs: nowMs - rose.seenMonoMs,
        clockRanMs,
        nowMs,
        isCounted: true,
      });
    }
    rose = seen;
  };
  video.addEventListener("timeupdate", onTimeUpdate);
  return {
    interrupt,
    stop: () => {
      video.removeEventListener("timeupdate", onTimeUpdate);
    },
  };
}

/**
 * Watches video's picture for freezes while it plays, telling onFreeze of each with what was read
 * as its next frame came: by the frames its browser tells of, and by its count of frames shown
 * where it tells of none. Returns the stop; where the browser has neither, it watches nothing.
 */
export function watchPictureFreezes(
  video: FreezeWatchedVideo,
  options: FreezeWatchOptions,
): () => void {
  if (!canWatchPictureFreezes(video)) {
    return () => undefined;
  }
  const page = options.page ?? (typeof document === "undefined" ? undefined : document);
  const { readers, stop: stopReading } = readersOf(video, options);
  const given: WatchGiven = {
    isHidden: options.isHidden ?? isPageHidden,
    nowMs: readers.nowMs,
    onFound: (found) => {
      options.onFreeze(freezeOf(video, found, readers));
    },
  };
  const told = watchFramesTold(video, given);
  const counted = watchFramesCounted(video, { ...given, areFramesFresh: told.isFresh });
  const interrupt = (): void => {
    told.interrupt();
    counted.interrupt();
  };
  for (const event of interruptions) {
    video.addEventListener(event, interrupt);
  }
  page?.addEventListener("visibilitychange", interrupt);
  return () => {
    told.stop();
    counted.stop();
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
  readonly chunksAt: (positionSeconds: number, nowMs: number) => ChunksAtFreeze;
  readonly heap: () => ScriptHeap | undefined;
  readonly nowMs: () => number;
}

/**
 * A freeze found: its frames either side, its gap, how far the clock ran, the clock now, and
 * whether it was found by the count of frames shown, with no frame told of.
 */
interface Found {
  readonly before: SeenFrame;
  readonly seen: SeenFrame;
  readonly gapMs: number;
  readonly clockRanMs: number;
  readonly nowMs: number;
  readonly isCounted: boolean;
}

/** A freeze as reported: what was found, and what the player read as the next frame came. */
function freezeOf(video: FreezeWatchedVideo, found: Found, readers: Readers): PlayPictureFreeze {
  const { before, seen } = found;
  const frames = framesShownOf(video);
  const held = heldAroundMs(video.buffered, seen.positionSeconds);
  const longestTask = readers.longestTaskWithin(before.seenMonoMs, seen.seenMonoMs);
  const heap = readers.heap();
  return {
    positionMs: whole(before.positionSeconds * 1000),
    stoodStillMs: whole(found.gapMs),
    clockRanMs: whole(found.clockRanMs),
    mediaJumpMs: whole((seen.mediaSeconds - before.mediaSeconds) * 1000),
    ...(frames === undefined
      ? {}
      : { decodedFrames: whole(frames.total), droppedFrames: whole(frames.dropped) }),
    aheadMs: held.aheadMs,
    behindMs: held.behindMs,
    ...readers.chunksAt(seen.positionSeconds, found.nowMs),
    ...(longestTask === undefined ? {} : { longestTaskMs: whole(longestTask.durationMs) }),
    ...(longestTask?.cause === undefined
      ? {}
      : { longestTaskCause: longestTask.cause.slice(0, longestTaskCauseMost) }),
    ...(found.isCounted ? {} : { frameCallbackLateMs: whole(found.nowMs - seen.seenMonoMs) }),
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

/** What a chunked playback's picture's and sound's buffers hold around positionSeconds. */
function heldAt(kept: ChunksKept, positionSeconds: number): ChunksAtFreeze {
  const pictureHeld =
    kept.video === undefined ? undefined : heldAroundMs(kept.video, positionSeconds);
  const soundHeld =
    kept.audio === undefined ? undefined : heldAroundMs(kept.audio, positionSeconds);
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
 * What video's chunked playback, followed by followChunksForFreezes, holds and loads at positionSeconds
 * at nowMs (performance.now's clock, hls.js's); nothing for a video not played in chunks.
 */
export function chunksAtFreezeOf(
  video: object,
  positionSeconds: number,
  nowMs: number,
): ChunksAtFreeze {
  const kept = chunksKept.get(video);
  if (kept === undefined) {
    return {};
  }
  const { lastAppend } = kept;
  return {
    ...heldAt(kept, positionSeconds),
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
