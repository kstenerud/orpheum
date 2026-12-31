// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import Hls, { type BufferCreatedData } from "hls.js";

import { playChunked } from "./chunked.ts";
import {
  playerFoundSoundHoleEvent,
  soundHoleFoundOf,
  soundHoleOf,
  watchSoundHoles,
  type Ranges,
  type SoundHoleFound,
  type SoundHoleHls,
} from "./sound-hole.ts";
import { HlsEvents } from "./test-hls.ts";

/** Buffered ranges of [start, end] pairs, in seconds. */
function ranges(...pairs: readonly (readonly [number, number])[]): Ranges {
  return {
    length: pairs.length,
    start: (index) => pairs[index]?.[0] ?? Number.NaN,
    end: (index) => pairs[index]?.[1] ?? Number.NaN,
  };
}

describe("finding a hole in a film's sound alone (D898 §2)", () => {
  it("finds a gap in the sound that one of the picture's ranges spans, as production's 0.38 s", () => {
    expect(soundHoleOf(ranges([40, 58], [58.38, 90]), ranges([40, 90]), 57)).toEqual({
      startS: 58,
      endS: 58.38,
    });
  });

  it("clips the hole at the position, and finds none behind it", () => {
    expect(soundHoleOf(ranges([40, 58], [60, 90]), ranges([40, 90]), 59)).toEqual({
      startS: 59,
      endS: 60,
    });
    expect(soundHoleOf(ranges([40, 58], [60, 90]), ranges([40, 90]), 61)).toBeUndefined();
  });

  it("finds none where the picture has the same hole, or the gap is hls.js's own to play over", () => {
    expect(soundHoleOf(ranges([40, 58], [60, 90]), ranges([40, 58], [60, 90]), 50)).toBeUndefined();
    expect(soundHoleOf(ranges([40, 58], [58.05, 90]), ranges([40, 90]), 50)).toBeUndefined();
  });

  it("finds none where the sound is only loaded less far than the picture", () => {
    expect(soundHoleOf(ranges([40, 58]), ranges([40, 90]), 50)).toBeUndefined();
  });
});

/** A stand-in SourceBuffer whose ranges the test sets. */
class FakeBuffer {
  buffered: Ranges = ranges();
}

/** A stand-in video: where it is, and its events. */
class FakeVideo extends EventTarget {
  currentTime = 0;
}

describe("watching a chunked playback for holes in its sound (D898 §2)", () => {
  /** Watches a FakeVideo on hls.js's stand-in, its buffers created; the holes it tells are kept. */
  function watched(): {
    hls: HlsEvents;
    video: FakeVideo;
    audio: FakeBuffer;
    picture: FakeBuffer;
    found: SoundHoleFound[];
    stop: () => void;
  } {
    const hls = new HlsEvents();
    const video = new FakeVideo();
    const found: SoundHoleFound[] = [];
    video.addEventListener(playerFoundSoundHoleEvent, (event) => {
      const hole = soundHoleFoundOf(event);
      if (hole !== undefined) {
        found.push(hole);
      }
    });
    const stop = watchSoundHoles(hls as unknown as SoundHoleHls, video);
    const audio = new FakeBuffer();
    const picture = new FakeBuffer();
    // hls.js may tell of each track's buffer apart.
    hls.trigger(Hls.Events.BUFFER_CREATED, { tracks: { video: { buffer: picture } } });
    hls.trigger(Hls.Events.BUFFER_CREATED, { tracks: { audio: { buffer: audio } } });
    return { hls, video, audio, picture, found, stop };
  }

  it("tells of a hole found after a seek, once, with where the video was and both buffers", () => {
    const { video, audio, picture, found } = watched();
    audio.buffered = ranges([40, 58], [58.38, 90]);
    picture.buffered = ranges([40, 90]);
    video.currentTime = 57;
    video.dispatchEvent(new Event("seeked"));
    video.dispatchEvent(new Event("seeked"));
    expect(found).toEqual([
      {
        startS: 58,
        endS: 58.38,
        positionS: 57,
        after: "seek",
        videoBuffered: "40.00-90.00",
        audioBuffered: "40.00-58.00 58.38-90.00",
      },
    ]);
  });

  it("looks again after each chunk appended, and stops looking when stopped", () => {
    const { hls, audio, picture, found, stop } = watched();
    audio.buffered = ranges([0, 10], [12, 20]);
    picture.buffered = ranges([0, 20]);
    hls.trigger(Hls.Events.BUFFER_APPENDED, {});
    expect(found.map((hole) => [hole.startS, hole.endS, hole.after])).toEqual([[10, 12, "append"]]);
    stop();
    audio.buffered = ranges([0, 10], [12, 20], [21, 30]);
    picture.buffered = ranges([0, 30]);
    hls.trigger(Hls.Events.BUFFER_APPENDED, {});
    expect(hls.listening()).toBe(0);
    expect(found).toHaveLength(1);
  });
});

describe("a chunked playback (D898 §2)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("watches its sound for holes, until it is destroyed", () => {
    vi.spyOn(Hls, "isSupported").mockReturnValue(true);
    vi.spyOn(Hls.prototype, "loadSource").mockImplementation(() => undefined);
    const attached = vi.spyOn(Hls.prototype, "attachMedia").mockImplementation(() => undefined);
    const video = Object.assign(new FakeVideo(), {
      paused: true,
      readyState: 0,
      canPlayType: () => "",
    });
    const found: SoundHoleFound[] = [];
    video.addEventListener(playerFoundSoundHoleEvent, (event) => {
      const hole = soundHoleFoundOf(event);
      if (hole !== undefined) {
        found.push(hole);
      }
    });
    const playback = playChunked(
      video as unknown as HTMLVideoElement,
      "/api/v1/chunks/token/master.m3u8",
      {
        onFailed: () => undefined,
        startBitRateKbps: 1_992,
        startPositionSeconds: 0,
        monotonicMs: () => 0,
        fetch: () => new Promise<Response>(() => undefined),
      },
    );
    const audio = new FakeBuffer();
    const picture = new FakeBuffer();
    audio.buffered = ranges([40, 58], [58.38, 90]);
    picture.buffered = ranges([40, 90]);
    const played: unknown = attached.mock.contexts[0];
    if (!(played instanceof Hls)) {
      throw new Error("the playback attached no hls.js");
    }
    played.trigger(Hls.Events.BUFFER_CREATED, {
      tracks: { audio: { buffer: audio }, video: { buffer: picture } },
    } as unknown as BufferCreatedData);
    video.currentTime = 57;
    video.dispatchEvent(new Event("seeked"));
    expect(found.map((hole) => [hole.startS, hole.endS])).toEqual([[58, 58.38]]);
    playback.destroy();
    video.currentTime = 41;
    video.dispatchEvent(new Event("seeked"));
    expect(found).toHaveLength(1);
  });
});
