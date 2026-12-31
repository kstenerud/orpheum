// SPDX-License-Identifier: MPL-2.0

import Hls, { type BufferAppendedData, type BufferCreatedData } from "hls.js";

import { rangesText } from "./diagnosis.ts";
import type { MediaElement } from "@orpheum/sdk/media-element";

/**
 * Looks for a hole in a chunked playback's sound that its picture does not share, after each seek and
 * each chunk appended (D898 §2): a guest's sound went quiet after hls.js flushed its sound and the
 * guest scrubbed back fast, and the log showed a 0.38 s hole in the sound's buffer alone, found only
 * in a stall's buffers. Each hole is told once, by playerFoundSoundHoleEvent on the video, which the
 * play reports carry (play-reports.ts).
 */

/**
 * The shortest hole told: hls.js's own maxBufferHole (0.1 s by default), the hole it plays over by
 * itself; the few ms between two chunks' sound are no hole.
 */
export const soundHoleLeastS = 0.1;

/** Buffered ranges, as a SourceBuffer's and the element's are read. */
export type Ranges = Pick<TimeRanges, "length" | "start" | "end">;

/** A hole in the sound alone, in seconds of the film. */
export interface SoundHole {
  readonly startS: number;
  readonly endS: number;
}

/**
 * The first hole in audio that video does not share, at or ahead of positionS: a gap between two of
 * the sound's ranges, soundHoleLeastS long at the least, that one of the picture's ranges spans whole,
 * clipped at positionS. Sound not loaded as far as the picture, or not yet from where a seek went, has
 * no range after it, and is no hole.
 */
export function soundHoleOf(
  audio: Ranges,
  video: Ranges,
  positionS: number,
): SoundHole | undefined {
  for (let index = 0; index + 1 < audio.length; index++) {
    const startS = Math.max(audio.end(index), positionS);
    const endS = audio.start(index + 1);
    if (endS - startS < soundHoleLeastS) {
      continue;
    }
    for (let each = 0; each < video.length; each++) {
      if (video.start(each) <= startS && video.end(each) >= endS) {
        return { startS, endS };
      }
    }
  }
  return undefined;
}

/** The event a video is sent with each hole in its sound alone, its detail a SoundHoleFound. */
export const playerFoundSoundHoleEvent = "orpheumplayerfoundsoundhole";

/** A hole found, where the video was, after what, and both buffers as "from-to" ranges. */
export interface SoundHoleFound extends SoundHole {
  readonly positionS: number;
  readonly after: "seek" | "append";
  readonly videoBuffered: string;
  readonly audioBuffered: string;
}

/** The hole an event of playerFoundSoundHoleEvent carries; undefined for any other. */
export function soundHoleFoundOf(event: Event): SoundHoleFound | undefined {
  if (event.type !== playerFoundSoundHoleEvent || !(event instanceof CustomEvent)) {
    return undefined;
  }
  const detail: unknown = event.detail;
  if (typeof detail !== "object" || detail === null) {
    return undefined;
  }
  return holeOf(new Map<string, unknown>(Object.entries(detail)));
}

/** The hole an event's detail names, field by field; undefined where any is missing or wrong. */
function holeOf(fields: ReadonlyMap<string, unknown>): SoundHoleFound | undefined {
  const [startS, endS, positionS] = [
    fields.get("startS"),
    fields.get("endS"),
    fields.get("positionS"),
  ];
  const [after, videoBuffered, audioBuffered] = [
    fields.get("after"),
    fields.get("videoBuffered"),
    fields.get("audioBuffered"),
  ];
  if (typeof startS !== "number" || typeof endS !== "number" || typeof positionS !== "number") {
    return undefined;
  }
  if (
    (after !== "seek" && after !== "append") ||
    typeof videoBuffered !== "string" ||
    typeof audioBuffered !== "string"
  ) {
    return undefined;
  }
  return { startS, endS, positionS, after, videoBuffered, audioBuffered };
}

/** What the watch hears of hls.js. */
export interface SoundHoleHls {
  on(
    event: typeof Hls.Events.BUFFER_CREATED,
    listener: (_event: unknown, data: BufferCreatedData) => void,
  ): void;
  on(
    event: typeof Hls.Events.BUFFER_APPENDED,
    listener: (_event: unknown, data: BufferAppendedData) => void,
  ): void;
  off(
    event: typeof Hls.Events.BUFFER_CREATED,
    listener: (_event: unknown, data: BufferCreatedData) => void,
  ): void;
  off(
    event: typeof Hls.Events.BUFFER_APPENDED,
    listener: (_event: unknown, data: BufferAppendedData) => void,
  ): void;
}

/** A buffer's ranges, none where its SourceBuffer was taken from its source, as reading it then throws. */
function rangesOf(buffer: { readonly buffered: Ranges } | undefined): Ranges | undefined {
  try {
    return buffer?.buffered;
  } catch {
    return undefined;
  }
}

/**
 * Looks, after each of video's seeks and each chunk hls.js appends, for a hole in its sound's buffer
 * that its picture's does not share (soundHoleOf), and sends video playerFoundSoundHoleEvent with each
 * hole once. Returns the stopping.
 */
export function watchSoundHoles(
  hls: SoundHoleHls,
  video: Pick<
    MediaElement,
    "currentTime" | "addEventListener" | "removeEventListener" | "dispatchEvent"
  >,
): () => void {
  let buffers: {
    readonly audio?: { readonly buffered: Ranges } | undefined;
    readonly video?: { readonly buffered: Ranges } | undefined;
  } = {};
  const told = new Set<string>();
  const look = (after: SoundHoleFound["after"]): void => {
    const audio = rangesOf(buffers.audio);
    const picture = rangesOf(buffers.video);
    if (audio === undefined || picture === undefined) {
      return;
    }
    const positionS = video.currentTime;
    const hole = soundHoleOf(audio, picture, positionS);
    if (hole === undefined) {
      return;
    }
    const key = `${hole.startS.toFixed(2)}-${hole.endS.toFixed(2)}`;
    if (told.has(key)) {
      return;
    }
    told.add(key);
    const found: SoundHoleFound = {
      ...hole,
      positionS,
      after,
      videoBuffered: rangesText(picture),
      audioBuffered: rangesText(audio),
    };
    video.dispatchEvent(new CustomEvent(playerFoundSoundHoleEvent, { detail: found }));
  };
  const onCreated = (_event: unknown, data: BufferCreatedData): void => {
    // Each created is told, the rest kept: hls.js may tell of one track's buffer alone.
    buffers = {
      audio: data.tracks.audio?.buffer ?? buffers.audio,
      video: data.tracks.video?.buffer ?? buffers.video,
    };
  };
  const onAppended = (): void => {
    look("append");
  };
  const onSeeked = (): void => {
    look("seek");
  };
  hls.on(Hls.Events.BUFFER_CREATED, onCreated);
  hls.on(Hls.Events.BUFFER_APPENDED, onAppended);
  video.addEventListener("seeked", onSeeked);
  return () => {
    hls.off(Hls.Events.BUFFER_CREATED, onCreated);
    hls.off(Hls.Events.BUFFER_APPENDED, onAppended);
    video.removeEventListener("seeked", onSeeked);
  };
}
