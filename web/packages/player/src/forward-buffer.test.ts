// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import Hls from "hls.js";

import {
  aheadTargetOf,
  deviceFactsOf,
  keepForwardBuffer,
  loadsAheadAtLeastSeconds,
  loadsAheadAtTopSeconds,
  loadsAheadBelowTopSeconds,
  soundLimitBytes,
  videoLimitBytes,
  bufferLimitKindOf,
  deeperShareOfBufferLimit,
  fullWithinSeconds,
  keptBehindSeconds,
  loadsAheadAfterOutageSeconds,
  type AheadHls,
  type DeviceFacts,
} from "./forward-buffer.ts";
import { deeperAfterOutageAtLeastMs, deeperForMs, LinkOutages } from "./link-outage.ts";
import { HlsEvents } from "./test-hls.ts";

/** A quality at averageMbps, its peak half again. */
function levelAt(averageMbps: number): { bitrate: number; averageBitrate: number } {
  return { bitrate: averageMbps * 1.5e6, averageBitrate: averageMbps * 1e6 };
}

const desktopChrome =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.3.1 like Chrome/138.0.7204.0 Safari/537.36";
const chromecast =
  "Mozilla/5.0 (X11; Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 CrKey/1.56.500000";
const macFirefox =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:144.0) Gecko/20100101 Firefox/144.0";
const macSafari =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15";
const iphoneChrome =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/141.0 Mobile/15E148 Safari/604.1";
const androidChrome =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36";

describe("how far ahead a quality loads (forward-buffer-2026-10-29.md P1)", () => {
  const desktop = videoLimitBytes.ordinary;

  it("loads 30 s ahead below the top, the step-up's 20 s and a chunk, and 60 s at the top", () => {
    expect(aheadTargetOf({ level: levelAt(0.5), isTop: false, limitBytes: desktop })).toEqual({
      aheadSeconds: loadsAheadBelowTopSeconds,
      by: "below top",
    });
    expect(aheadTargetOf({ level: levelAt(3), isTop: true, limitBytes: desktop })).toEqual({
      aheadSeconds: loadsAheadAtTopSeconds,
      by: "top",
    });
    expect([loadsAheadBelowTopSeconds, loadsAheadAtTopSeconds]).toEqual([30, 60]);
  });

  it("never loads a low quality further for its bytes, as hls.js's 60 MB did to ten minutes of 360p", () => {
    expect(
      aheadTargetOf({ level: levelAt(0.4), isTop: false, limitBytes: desktop }).aheadSeconds,
    ).toBe(30);
  });

  it("is lowered by its group's runway, hls.js's own cut and the page's own, whichever is least", () => {
    const top = { level: levelAt(3), isTop: true, limitBytes: desktop };
    expect(aheadTargetOf(top, { runwaySeconds: 10 })).toEqual({ aheadSeconds: 10, by: "runway" });
    expect(aheadTargetOf(top, { cutSeconds: 35, runwaySeconds: 40 })).toEqual({
      aheadSeconds: 35,
      by: "cut",
    });
    expect(aheadTargetOf(top, { atMostSeconds: 10, cutSeconds: 35 })).toEqual({
      aheadSeconds: 10,
      by: "page",
    });
    // Below the floor too: a runway is the group's, not a guess at the device's memory.
    expect(aheadTargetOf(top, { runwaySeconds: 5 }).aheadSeconds).toBe(5);
  });
});

describe("the bytes cap: a third of the browser's memory for a page's picture (forward-buffer-2026-10-29.md P2)", () => {
  it("holds the report's table: 46 s and 21 s at 9 and 20 Mb/s on a desktop, Firefox's 31 s, never below 20 s", () => {
    const at = (mbps: number, limitBytes: number): { aheadSeconds: number; by: string } => {
      const target = aheadTargetOf({ level: levelAt(mbps), isTop: true, limitBytes });
      return { aheadSeconds: Math.round(target.aheadSeconds), by: target.by };
    };
    expect(at(9, videoLimitBytes.ordinary)).toEqual({ aheadSeconds: 47, by: "bytes" });
    expect(at(20, videoLimitBytes.ordinary)).toEqual({ aheadSeconds: 21, by: "bytes" });
    expect(at(9, videoLimitBytes.firefox)).toEqual({ aheadSeconds: 31, by: "bytes" });
    expect(at(20, videoLimitBytes.firefox)).toEqual({
      aheadSeconds: loadsAheadAtLeastSeconds,
      by: "floor",
    });
    expect(at(9, videoLimitBytes.lowMemory)).toEqual({
      aheadSeconds: loadsAheadAtLeastSeconds,
      by: "floor",
    });
    expect(loadsAheadAtLeastSeconds).toBe(20);
  });

  it("caps below the top too, never above its own 30 s", () => {
    const target = aheadTargetOf({
      level: levelAt(9),
      isTop: false,
      limitBytes: videoLimitBytes.cast,
    });
    expect(target).toEqual({ aheadSeconds: loadsAheadAtLeastSeconds, by: "floor" });
  });

  it("assumes each device's limit from its browser and its memory", () => {
    const kindOf = (userAgent: string, deviceMemoryGb?: number): string =>
      bufferLimitKindOf({ userAgent, deviceMemoryGb });
    expect(kindOf(desktopChrome, 8)).toBe("ordinary");
    expect(kindOf(androidChrome, 4)).toBe("ordinary");
    expect(kindOf(fireTvSilk, 1)).toBe("lowMemory");
    expect(kindOf(fireTvSilk)).toBe("lowMemory"); // its Silk says no deviceMemory over http (D464 §2)
    expect(kindOf(androidChrome, 0.5)).toBe("lowMemory");
    expect(kindOf(chromecast)).toBe("cast");
    expect(kindOf(macFirefox)).toBe("firefox");
    expect(kindOf(macSafari)).toBe("webkit");
    expect(kindOf(iphoneChrome)).toBe("webkit");
    expect(videoLimitBytes).toEqual({
      ordinary: 157_286_400,
      lowMemory: 31_457_280,
      cast: 31_457_280,
      firefox: 104_857_600,
      webkit: 100_000_000,
    });
  });

  it("reads deviceMemory where the browser says it, and nothing where it does not", () => {
    const silk = { userAgent: fireTvSilk, deviceMemory: 1 };
    expect(deviceFactsOf(silk)).toEqual({
      userAgent: fireTvSilk,
      deviceMemoryGb: 1,
    });
    expect(deviceFactsOf({ userAgent: macFirefox })).toEqual({
      userAgent: macFirefox,
      deviceMemoryGb: undefined,
    });
  });
});

/** A stand-in for hls.js as the forward buffer reads it, its listeners called as hls.js would. */
class FakeHls extends HlsEvents implements AheadHls {
  readonly config = { maxBufferLength: 30, maxMaxBufferLength: 30 };
  readonly levels = [levelAt(0.5), levelAt(1.3), levelAt(9)];
  media: AheadHls["media"] = null;
}

/** A playback's forward buffer on a FakeHls whose top is level 2, on device, and its notes. */
function keptOn(device: DeviceFacts): {
  readonly hls: FakeHls;
  readonly notes: string[];
  readonly stop: () => void;
} {
  const hls = new FakeHls();
  const notes: string[] = [];
  const { stop } = keepForwardBuffer(hls as unknown as Parameters<typeof keepForwardBuffer>[0], {
    device,
    isTop: (level) => level >= 2,
    note: (note) => notes.push(note),
  });
  return { hls, notes, stop };
}

describe("keeping hls.js to the target as its quality changes (P1, P2, P6)", () => {
  it("sets the target as each quality begins loading, before hls.js reads it, and notes each change of it once, none for a quality whose target is the same", () => {
    const { hls, notes, stop } = keptOn({ userAgent: desktopChrome, deviceMemoryGb: 8 });
    expect(notes).toEqual([
      `device memory 8 GB, video buffer 157.3 MB, sound 12.6 MB assumed (ordinary); ${desktopChrome}`,
    ]);
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 0 });
    expect(hls.config).toEqual({ maxBufferLength: 30, maxMaxBufferLength: 30 });
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 1 });
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 2 });
    const atTopSeconds = (videoLimitBytes.ordinary * 8) / 3 / 9e6;
    expect(hls.config).toEqual({ maxBufferLength: atTopSeconds, maxMaxBufferLength: atTopSeconds });
    expect(notes.slice(1)).toEqual([
      "loads ahead 30.0 s (1.9 MB), by below top: level 0 of 0-2, 750/500 kb/s; cap 52.4 MB",
      "loads ahead 46.6 s (52.4 MB), by bytes: level 2 of 0-2, 13500/9000 kb/s; cap 52.4 MB",
    ]);
    stop();
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 0 });
    expect(hls.config.maxBufferLength).toBe(atTopSeconds);
  });

  it("holds a 1 GB Fire TV's top to 20 s ahead, as Chromium's low-end limit would need", () => {
    const { hls, notes } = keptOn({ userAgent: fireTvSilk, deviceMemoryGb: 1 });
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 2 });
    expect(hls.config.maxMaxBufferLength).toBe(20);
    expect(notes.at(-1)).toMatch(/^loads ahead 20\.0 s .*, by floor: level 2 /u);
  });

  it("notes a buffer run full with what was loaded, and keeps hls.js's cut at every quality after", () => {
    const { hls, notes } = keptOn({ userAgent: desktopChrome, deviceMemoryGb: 8 });
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 2 });
    hls.media = {
      currentTime: 100,
      buffered: { length: 1, start: () => 70, end: () => 140 } as unknown as TimeRanges,
    };
    hls.config.maxMaxBufferLength = 25; // hls.js's reduceMaxBufferLength, before its error is told
    hls.trigger(Hls.Events.ERROR, {
      details: Hls.ErrorDetails.BUFFER_FULL_ERROR,
      sourceBufferName: "video",
    });
    expect(notes.at(-2)).toBe(
      "buffer full on video: 30.0 s behind, 40.0 s ahead (about 78.8 MB at 9000 kb/s); cut to 25.0 s",
    );
    expect(notes.at(-1)).toMatch(/^loads ahead 25\.0 s .*, by cut: level 2 /u);
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 1 });
    expect(hls.config).toEqual({ maxBufferLength: 25, maxMaxBufferLength: 25 });
  });
});

/** hls.js's FRAG_LOADED for a chunk of 10 s of type from playlist, megabits long. */
function chunkLoaded(type: "audio" | "main", playlist: string, megabits: number): unknown {
  return {
    frag: { type, baseurl: playlist, duration: 10 },
    payload: new ArrayBuffer((megabits * 1e6) / 8),
  };
}

describe("the sound's own bytes cap it too: a third of the browser's memory for a page's sound (P2)", () => {
  /** A sound of rateMbps on a device of kind. */
  const soundAt = (
    rateMbps: number,
    kind: keyof typeof soundLimitBytes,
  ): { rateBitsPerSecond: number; limitBytes: number } => ({
    rateBitsPerSecond: rateMbps * 1e6,
    limitBytes: soundLimitBytes[kind],
  });

  it("holds a film's own 5.1 at 2.6 Mb/s on a 1 GB device to the floor, though its picture's bytes would allow 60 s", () => {
    const loading = { level: levelAt(1.2), isTop: true, limitBytes: videoLimitBytes.lowMemory };
    expect(aheadTargetOf(loading)).toEqual({ aheadSeconds: loadsAheadAtTopSeconds, by: "top" });
    expect(aheadTargetOf({ ...loading, sound: soundAt(2.6, "lowMemory") })).toEqual({
      aheadSeconds: loadsAheadAtLeastSeconds,
      by: "sound floor",
    });
  });

  it("caps by the sound's bytes where they bound more than the picture's, and not for a made 96 kb/s sound below the top", () => {
    const top = { level: levelAt(3), isTop: true, limitBytes: videoLimitBytes.ordinary };
    const bySound = aheadTargetOf({ ...top, sound: soundAt(1.3, "ordinary") });
    expect(bySound.by).toBe("sound bytes");
    expect(bySound.aheadSeconds).toBeCloseTo((soundLimitBytes.ordinary * 8) / 3 / 1.3e6);
    expect(
      aheadTargetOf({
        level: levelAt(1),
        isTop: false,
        limitBytes: videoLimitBytes.lowMemory,
        sound: soundAt(0.096, "lowMemory"),
      }),
    ).toEqual({ aheadSeconds: loadsAheadBelowTopSeconds, by: "below top" });
  });

  it("assumes Chromium's 12 MiB and its low-end 2 MiB, Firefox's 30 MiB and WebKit's 100 MB", () => {
    expect(soundLimitBytes).toEqual({
      ordinary: 12_582_912,
      lowMemory: 2_097_152,
      cast: 2_097_152,
      firefox: 31_457_280,
      webkit: 100_000_000,
    });
  });

  it("reads the sound's rate from its chunks as they load, sets the target again, and says when the floor is more than the buffer", () => {
    const { hls, notes } = keptOn({ userAgent: fireTvSilk, deviceMemoryGb: 1 });
    expect(notes[0]).toMatch(/video buffer 31\.5 MB, sound 2\.1 MB assumed \(lowMemory\)/u);
    hls.levels[2] = levelAt(1.2);
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 2 });
    expect(hls.config.maxMaxBufferLength).toBe(60);
    hls.trigger(Hls.Events.FRAG_LOADED, chunkLoaded("audio", "own.m3u8", 26));
    expect(hls.config).toEqual({ maxBufferLength: 20, maxMaxBufferLength: 20 });
    expect(notes.at(-1)).toBe(
      "loads ahead 20.0 s (3.0 MB), by sound floor: level 2 of 0-2, 1800/1200 kb/s; cap 10.5 MB;" +
        " sound 2600 kb/s, cap 0.7 MB; over its 2.1 MB, left to hls.js's cut",
    );
    // A picture's chunk is not the sound's.
    hls.trigger(Hls.Events.FRAG_LOADED, chunkLoaded("main", "picture.m3u8", 10));
    expect(hls.config.maxMaxBufferLength).toBe(20);
    // A made sound's playlist starts its rate afresh.
    hls.trigger(Hls.Events.FRAG_LOADED, chunkLoaded("audio", "made.m3u8", 0.96));
    expect(hls.config.maxMaxBufferLength).toBeCloseTo((soundLimitBytes.lowMemory * 8) / 3 / 96e3);
    expect(notes.at(-1)).toMatch(/, by sound bytes: .*; sound 96 kb\/s, cap 0\.7 MB$/u);
  });

  it("notes a sound buffer run full with the sound's own bytes, not the picture's", () => {
    const { hls, notes } = keptOn({ userAgent: desktopChrome, deviceMemoryGb: 8 });
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 1 });
    hls.trigger(Hls.Events.FRAG_LOADED, chunkLoaded("audio", "own.m3u8", 6.4));
    hls.media = {
      currentTime: 100,
      buffered: { length: 1, start: () => 90, end: () => 130 } as unknown as TimeRanges,
    };
    hls.trigger(Hls.Events.ERROR, {
      details: Hls.ErrorDetails.BUFFER_FULL_ERROR,
      sourceBufferName: "audio",
    });
    expect(notes.at(-1)).toMatch(
      /^buffer full on audio: 10\.0 s behind, 30\.0 s ahead \(about 3\.2 MB at 640 kb\/s\); no cut$/u,
    );
  });
});

describe("loading ahead by the picture's room (D464 §4)", () => {
  it("loads no further than lets the next chunk fit, below the floor, read again at each chunk of picture buffered", () => {
    const hls = new FakeHls();
    const notes: string[] = [];
    let roomSeconds: number | undefined = 6;
    keepForwardBuffer(hls as unknown as Parameters<typeof keepForwardBuffer>[0], {
      device: { userAgent: fireTvSilk, deviceMemoryGb: undefined },
      isTop: (level) => level >= 2,
      note: (note) => notes.push(note),
      room: {
        limitBytes: () => 20_000_000,
        limitSaid: () => "from 2 refusals",
        aheadSeconds: () => roomSeconds,
      },
    });
    expect(notes).toEqual([
      `device memory unsaid, video buffer 31.5 MB, 20.0 MB from 2 refusals, sound 2.1 MB assumed (lowMemory); ${fireTvSilk}`,
    ]);
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 2 });
    expect(hls.config).toEqual({ maxBufferLength: 6, maxMaxBufferLength: 6 });
    expect(notes.at(-1)).toMatch(/^loads ahead 6\.0 s .*, by room: level 2 .*; cap 6\.7 MB$/u);
    roomSeconds = 12;
    hls.trigger(Hls.Events.FRAG_BUFFERED, { frag: { type: "main" } });
    expect(hls.config.maxBufferLength).toBe(12);
    expect(notes).toHaveLength(2); // the room moves at every chunk: noted as it began to bound
    roomSeconds = 3;
    hls.trigger(Hls.Events.FRAG_BUFFERED, { frag: { type: "audio" } });
    expect(hls.config.maxBufferLength).toBe(12);
    roomSeconds = undefined;
    hls.trigger(Hls.Events.FRAG_BUFFERED, { frag: { type: "main" } });
    expect(hls.config.maxBufferLength).toBe(loadsAheadAtLeastSeconds);
    expect(notes.at(-1)).toMatch(/^loads ahead 20\.0 s .*, by floor: level 2 /u);
  });
});

// The owner's phone, out 6.4 minutes mid-film, held 30 s ahead and stalled (staging, 2026-11-14).
describe("loading deeper ahead once the link was out (D487)", () => {
  const desktop = videoLimitBytes.ordinary;
  /** What a buffer of limitBytes holds ahead loading deeper at rateBitsPerSecond, the rest beside it. */
  const deeperSeconds = (limitBytes: number, rateBitsPerSecond: number): number =>
    (limitBytes * deeperShareOfBufferLimit * 8) / rateBitsPerSecond - keptBehindSeconds - 10;

  it("loads loadsAheadAfterOutageSeconds ahead at a quality whose bytes fit, at the top or below it", () => {
    const below = { level: levelAt(0.7), isTop: false, limitBytes: desktop, isDeeper: true };
    expect(aheadTargetOf(below)).toEqual({
      aheadSeconds: loadsAheadAfterOutageSeconds,
      by: "deeper",
    });
    expect(aheadTargetOf({ ...below, isTop: true })).toEqual({
      aheadSeconds: loadsAheadAfterOutageSeconds,
      by: "deeper",
    });
    expect([loadsAheadAfterOutageSeconds, deeperShareOfBufferLimit]).toEqual([480, 2 / 3]);
  });

  it("holds all it loads, the 30 s behind and a chunk to two thirds of the picture's memory and of the sound's", () => {
    const top = { level: levelAt(9), isTop: true, limitBytes: desktop, isDeeper: true };
    const byPicture = aheadTargetOf(top);
    expect(byPicture.by).toBe("deeper bytes");
    expect(byPicture.aheadSeconds).toBeCloseTo(deeperSeconds(desktop, 9e6));
    const sound = { rateBitsPerSecond: 256_000, limitBytes: soundLimitBytes.ordinary };
    const bySound = aheadTargetOf({ ...top, level: levelAt(0.7), sound });
    expect(bySound.by).toBe("deeper sound bytes");
    expect(bySound.aheadSeconds).toBeCloseTo(deeperSeconds(soundLimitBytes.ordinary, 256_000));
  });

  it("never loads less than it would have, as a 1 GB Fire TV's top would", () => {
    const fireTvTop = { level: levelAt(9), isTop: true, limitBytes: videoLimitBytes.lowMemory };
    expect(aheadTargetOf({ ...fireTvTop, isDeeper: true })).toEqual(aheadTargetOf(fireTvTop));
  });

  it("is lowered by its group's runway, hls.js's own cut, the page's own and the picture's room", () => {
    const deeper = { level: levelAt(0.7), isTop: false, limitBytes: desktop, isDeeper: true };
    expect(aheadTargetOf(deeper, { runwaySeconds: 10 })).toEqual({
      aheadSeconds: 10,
      by: "runway",
    });
    expect(aheadTargetOf(deeper, { cutSeconds: 35 })).toEqual({ aheadSeconds: 35, by: "cut" });
    expect(aheadTargetOf(deeper, { atMostSeconds: 10 })).toEqual({ aheadSeconds: 10, by: "page" });
    expect(aheadTargetOf(deeper, { roomSeconds: 12 })).toEqual({ aheadSeconds: 12, by: "room" });
  });

  /** A forward buffer on a desktop whose page's outages are outages, read by the returned clock. */
  function keptWith(outages: LinkOutages): {
    readonly hls: FakeHls;
    readonly notes: string[];
    readonly stop: () => void;
    readonly clock: { nowMs: number };
  } {
    const hls = new FakeHls();
    const notes: string[] = [];
    const clock = { nowMs: 0 };
    const { stop } = keepForwardBuffer(hls as unknown as Parameters<typeof keepForwardBuffer>[0], {
      device: { userAgent: desktopChrome, deviceMemoryGb: 8 },
      isTop: (level) => level >= 2,
      note: (note) => notes.push(note),
      outages: { memory: outages, monotonicMs: () => clock.nowMs },
    });
    return { hls, notes, stop, clock };
  }

  it("loads deeper from the first chunk of picture after the outage, saying why, until the link stays good deeperForMs, saying so", () => {
    const outages = new LinkOutages();
    const { hls, notes, clock } = keptWith(outages);
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 0 });
    expect(hls.config.maxBufferLength).toBe(loadsAheadBelowTopSeconds);
    outages.lost("its loading stopped", 0);
    clock.nowMs = 381_300;
    hls.trigger(Hls.Events.FRAG_BUFFERED, { frag: { type: "main" } });
    expect(hls.config).toEqual({
      maxBufferLength: loadsAheadAfterOutageSeconds,
      maxMaxBufferLength: loadsAheadAfterOutageSeconds,
    });
    expect(notes.slice(-2)).toEqual([
      "loads deeper ahead: its link was out 381.3 s (its loading stopped), back 0.0 s ago; until it stays good 10 min",
      "loads ahead 480.0 s (30.0 MB), by deeper: level 0 of 0-2, 750/500 kb/s; cap 104.9 MB",
    ]);
    clock.nowMs = 381_300 + deeperForMs;
    hls.trigger(Hls.Events.FRAG_BUFFERED, { frag: { type: "main" } });
    expect(hls.config.maxBufferLength).toBe(loadsAheadBelowTopSeconds);
    expect(notes.slice(-2)).toEqual([
      "loads ahead as before: its link good 10 min since it was out 381.3 s (its loading stopped)",
      "loads ahead 30.0 s (1.9 MB), by below top: level 0 of 0-2, 750/500 kb/s; cap 52.4 MB",
    ]);
  });

  it("ends an outage its playback waited through as it stops, so the playback opened again loads deeper", () => {
    const outages = new LinkOutages();
    const gone = keptWith(outages);
    gone.hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 0 });
    outages.lost("a chunk failed (fragLoadError)", 0);
    gone.clock.nowMs = 20_000;
    gone.stop();
    const opened = keptWith(outages);
    opened.clock.nowMs = 22_000;
    opened.hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 0 });
    expect(opened.hls.config.maxBufferLength).toBe(loadsAheadAfterOutageSeconds);
    expect(opened.notes.at(-2)).toBe(
      "loads deeper ahead: its link was out 20.0 s (a chunk failed (fragLoadError)), back 2.0 s ago; until it stays good 10 min",
    );
  });

  it("loads as before after an outage shorter than deeperAfterOutageAtLeastMs, and without the page's outages", () => {
    const outages = new LinkOutages();
    const { hls, clock } = keptWith(outages);
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 0 });
    outages.lost("its loading stopped", 0);
    clock.nowMs = deeperAfterOutageAtLeastMs - 1;
    hls.trigger(Hls.Events.FRAG_BUFFERED, { frag: { type: "main" } });
    expect(hls.config.maxBufferLength).toBe(loadsAheadBelowTopSeconds);
    const without = keptOn({ userAgent: desktopChrome, deviceMemoryGb: 8 });
    without.hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 0 });
    expect(without.hls.config.maxBufferLength).toBe(loadsAheadBelowTopSeconds);
  });
});

describe("whether the buffer is full (D501 §1)", () => {
  it("is what is loaded ahead where it plays reaching the target less a chunk, and never nothing loaded there", () => {
    const hls = new FakeHls();
    const { buffer } = keepForwardBuffer(
      hls as unknown as Parameters<typeof keepForwardBuffer>[0],
      {
        device: { userAgent: desktopChrome, deviceMemoryGb: 8 },
        isTop: (level) => level >= 2,
        note: () => undefined,
      },
    );
    hls.trigger(Hls.Events.LEVEL_SWITCHING, { level: 0 }); // below the top: 30 s ahead
    expect(buffer.isFull()).toBe(false); // nothing loaded yet
    const loadedAt = (currentTime: number, endSeconds: number): void => {
      hls.media = {
        currentTime,
        buffered: { length: 1, start: () => 90, end: () => endSeconds } as unknown as TimeRanges,
      };
    };
    loadedAt(100, 100 + loadsAheadBelowTopSeconds - fullWithinSeconds);
    expect(buffer.isFull()).toBe(true);
    loadedAt(100, 100 + loadsAheadBelowTopSeconds - fullWithinSeconds - 0.5);
    expect(buffer.isFull()).toBe(false);
    loadedAt(200, 140); // a seek past what is loaded
    expect(buffer.isFull()).toBe(false);
    expect(fullWithinSeconds).toBe(10);
  });
});
