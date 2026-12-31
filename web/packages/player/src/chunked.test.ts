// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import Hls, {
  LoadStats,
  type LoaderConfiguration,
  type LoaderContext,
  type RetryConfig,
} from "hls.js";

import type { CannotKeepUp } from "@orpheum/sdk/together";
import { waitAheadAtMostMs } from "@orpheum/sdk/together-load-speed";
import { catchUpSeekEvent, playerMovedItselfEvent } from "@orpheum/sdk/together-player-events";

import {
  beyondTheLink,
  ceilingHeader,
  chunkedHlsConfig,
  choosingOptionsOf,
  isAtLowestRung,
  keptBehindSeconds,
  paceHeader,
  playChunked,
  sendUnplayable,
  settledAtBitsPerSecond,
  shareForQualityOf,
  tellChunkedLoading,
  tellMainThreadStalls,
  tellStalls,
} from "./chunked.ts";
import { playerFoundUnplayableEvent, unplayableOf } from "./unplayable.ts";
import { SoundShift } from "./audio-shift.ts";
import { chunkLoader } from "./chunk-hls.ts";
import {
  beingMadeRetry,
  ChunkErrorController,
  chunkLoadPolicy,
  unansweredAskAgainCount,
} from "./chunk-load-policy.ts";
import { FirstPieces } from "./first-piece.ts";
import { loadsAheadBelowTopSeconds } from "./forward-buffer.ts";
import { markSeeks, soughtHeader, type LoadingHls } from "./hls.ts";
import { chunksAtFreezeOf } from "./picture-freeze.ts";
import { linkSpreadOf, takeLinkNotes } from "./link-estimate.ts";
import { LinkWaits } from "./link-wait.ts";
import { StartReadAhead } from "./start-read-ahead.ts";
import { steadinessOf } from "./steadiness.ts";
import { slowLoadAfterMs, stallAfterMs, type WatchedMedia } from "./stalls.ts";

/** Three qualities, as hls.js reads them from the playlist. */
const levels = [
  { bitrate: 1_242_000, averageBitrate: 892_000, height: 432 },
  { bitrate: 1_992_000, averageBitrate: 1_392_000, height: 480 },
  { bitrate: 4_692_000, averageBitrate: 3_192_000, height: 720 },
];

describe("whether a stall is beyond the link (D247 §8)", () => {
  /** Playing level, on a link measured at linkKbps (undefined: not yet measured). */
  function playingAt(level: number, linkKbps: number | undefined): CannotKeepUp | undefined {
    return beyondTheLink({ levels, currentLevel: level }, linkKbps);
  }

  it("is, at the lowest quality on a link measured too slow for it, with both numbers", () => {
    expect(playingAt(0, 1000)).toEqual({ linkKbps: 1000, lowestKbps: 892 });
  });

  it("is, at the lowest quality on a link not yet measured", () => {
    expect(playingAt(0, undefined)).toEqual({ linkKbps: undefined, lowestKbps: 892 });
  });

  it("is not, at the lowest quality on a link measured well above it: something else stalled it", () => {
    // staging, 2026-10-06: a 98 Mbit/s link was told it could not keep up with 892 kbit/s
    expect(playingAt(0, 98_348)).toBeUndefined();
    expect(playingAt(0, 1338)).toBeUndefined(); // 1.5 times the lowest
  });

  it("is not, above the lowest quality, where a lower one answers it", () => {
    expect(playingAt(1, 500)).toBeUndefined();
  });
});

describe("whether a playback loads its lowest quality (D506 §3)", () => {
  it("is, loading the lowest its bitrate controller may choose, played or not", () => {
    expect(isAtLowestRung({ levels, loadLevel: 0, minAutoLevel: 0 })).toBe(true);
    expect(isAtLowestRung({ levels, loadLevel: 1, minAutoLevel: 1 })).toBe(true);
  });

  it("is not, loading a quality above it, nor before it loads any", () => {
    expect(isAtLowestRung({ levels, loadLevel: 1, minAutoLevel: 0 })).toBe(false);
    expect(isAtLowestRung({ levels, loadLevel: -1, minAutoLevel: 0 })).toBe(false);
    expect(isAtLowestRung({ levels: [], loadLevel: 0, minAutoLevel: 0 })).toBe(false);
  });
});

describe("loading a chunk the core is making (D250 §5)", () => {
  // D514: a sought chunk is made in a quarter to three fifths of a second, and the second's wait
  // before it was asked for again was most of a seek's (staging, 2026-11-17).
  // D623: the back-off after a 425 is the wrong shape (the owner, 2026-12-06).
  it("asks again a quarter second after each 425, the wait never growing (D623)", () => {
    expect([0, 1, 2, 3, 4].map((count) => delayOf(beingMadeRetry, count))).toEqual([
      250, 250, 250, 250, 250,
    ]);
    expect(chunkedHlsConfig({ startPositionSeconds: 0 }).errorController).toBe(
      ChunkErrorController,
    );
  });

  // D514 §2: a chunk lost with its connection waits as long in all as before the quarter second, the
  // 1 s and 2 s, so it is asked again on the connection that replaced the lost one, half a second on.
  it("asks a chunk lost with its connection again for as long as the 1 s and 2 s it waited before", () => {
    const retry = chunkLoadPolicy.default.errorRetry;
    let waitedMs = 0;
    for (let count = 0; count < unansweredAskAgainCount; count++) {
      waitedMs += retry === null ? 0 : delayOf(retry, count);
    }
    expect(waitedMs).toBeGreaterThanOrEqual(3000);
  });

  it("asks again after a 425 for longer than a player catching up waits ahead", () => {
    const retry = chunkLoadPolicy.default.errorRetry;
    expect(retry?.shouldRetry?.(retry, 0, false, { url: "00001.m4s", code: 425 }, false)).toBe(
      true,
    );
    expect(askingAgainForMs(retry)).toBeGreaterThan(waitAheadAtMostMs);
    expect(askingAgainForMs(beingMadeRetry)).toBeGreaterThan(waitAheadAtMostMs);
    // A 429, the core having no room to make it, is not asked for again (D250 §6).
    expect(retry?.shouldRetry?.(retry, 0, false, { url: "00001.m4s", code: 429 }, true)).toBe(
      false,
    );
  });

  it("does not ask again after a 503, its film unreachable now (the owner's test, 2026-10-21)", () => {
    // The page says why, and plays again once the film can be read.
    const retry = chunkLoadPolicy.default.errorRetry;
    expect(retry?.shouldRetry?.(retry, 0, false, { url: "00001.m4s", code: 503 }, true)).toBe(
      false,
    );
  });

  it("does not ask again after a 507, its node's disk too full to prepare it, which may last days (D543)", () => {
    const retry = chunkLoadPolicy.default.errorRetry;
    expect(retry?.shouldRetry?.(retry, 0, false, { url: "00001.m4s", code: 507 }, true)).toBe(
      false,
    );
  });
});

describe("a chunk lost with its connection", () => {
  it("is asked for again at its quality by the settings a chunked playback gives hls.js (staging, 2026-11-12)", () => {
    // Online, hls.js itself does not ask again after a load nothing answered (isRetry false).
    const retry = chunkedHlsConfig({ startPositionSeconds: 0 }).fragLoadPolicy?.default.errorRetry;
    expect(retry?.shouldRetry?.(retry, 0, false, { url: "00457.m4s", code: 0 }, false)).toBe(true);
  });
});

describe("a chunk of a playback the core no longer has", () => {
  it("is not asked for again after a 404, where a Mac's Chrome asked once a second for 11 hours (staging, 2026-11-12)", () => {
    const retry = chunkLoadPolicy.default.errorRetry;
    expect(retry?.shouldRetry?.(retry, 0, false, { url: "00457.m4s", code: 404 }, true)).toBe(
      false,
    );
  });
});

describe("where a playback's stepping has settled (D260 §3)", () => {
  it("is the quality it last loaded a chunk of, and nothing before it loads one", () => {
    expect(settledAtBitsPerSecond({ levels, loadLevel: -1 })).toBeUndefined();
    expect(settledAtBitsPerSecond({ levels, loadLevel: 1 })).toBe(1_992_000);
  });
});

describe("how far a chunked playback loads ahead (forward-buffer-2026-10-29.md P1)", () => {
  it("starts at the target below the top, its bytes never stretching it, so a step up shows within one, not after ten minutes of 360p", () => {
    expect(chunkedHlsConfig({ startPositionSeconds: 40 })).toMatchObject({
      maxBufferSize: 0,
      maxBufferLength: loadsAheadBelowTopSeconds,
      maxMaxBufferLength: loadsAheadBelowTopSeconds,
    });
    expect(loadsAheadBelowTopSeconds).toBe(30);
  });

  it("starts a moment inside the chunk its place begins, and a start at 0 at 0", () => {
    // 910.659 is where a film's chunk starts and its lengths, added as floats, come to 910.6590000000002
    expect(chunkedHlsConfig({ startPositionSeconds: 910.659 }).startPosition).toBeGreaterThan(
      910.66,
    );
    expect(chunkedHlsConfig({ startPositionSeconds: 910.659 }).startPosition).toBeLessThan(
      910.659 + 1 / 48,
    );
    expect(chunkedHlsConfig({ startPositionSeconds: 0 }).startPosition).toBe(0);
  });

  it("is at most what it is told (D260 §3's film page)", () => {
    expect(chunkedHlsConfig({ startPositionSeconds: 40 })).toHaveProperty("maxBufferLength", 30);
    expect(
      chunkedHlsConfig({ startPositionSeconds: 40, loadsAheadAtMostSeconds: 10 }),
    ).toMatchObject({
      startPosition: 40.02,
      maxBufferLength: 10,
      maxMaxBufferLength: 10,
    });
  });
});

describe("how much a chunked playback keeps behind where it plays (the efficiency audit, finding 5)", () => {
  it("keeps keptBehindSeconds of what was played, not hls.js's everything", () => {
    expect(chunkedHlsConfig({ startPositionSeconds: 40 })).toMatchObject({
      backBufferLength: keptBehindSeconds,
    });
  });
});

describe("asking the server to pace a download (D262 §2)", () => {
  it("asks the server to pace each download at the pace given, and nothing without one", () => {
    const headers: [string, string][] = [];
    const xhr = {
      setRequestHeader: (name: string, value: string) => {
        headers.push([name, value]);
      },
      addEventListener: () => undefined,
    } as unknown as XMLHttpRequest;
    const loaderContext = {} as unknown as LoaderContext;
    let pace: number | undefined = 1863;
    const config = chunkedHlsConfig({ startPositionSeconds: 0, paceKbps: () => pace });
    void config.xhrSetup?.(xhr, "/c/q1200k480p/00001.m4s", loaderContext);
    pace = undefined;
    void config.xhrSetup?.(xhr, "/c/q1200k480p/00002.m4s", loaderContext);
    expect(headers).toEqual([[paceHeader, "1863"]]);
  });
});

describe("a chunk's first piece (D382 §2)", () => {
  it("is followed on each request, for the bitrate controller to measure nothing of", () => {
    const xhr = Object.assign(new EventTarget(), {
      setRequestHeader: () => undefined,
    }) as unknown as XMLHttpRequest;
    const firstPieces = new FirstPieces(() => 487);
    const config = chunkedHlsConfig({ startPositionSeconds: 0, firstPieces });
    void config.xhrSetup?.(xhr, "/c/4.m4s", {} as unknown as LoaderContext);
    xhr.dispatchEvent(Object.assign(new Event("progress"), { loaded: 131_072 }));
    expect(firstPieces.of("/c/4.m4s")).toEqual({ cameMonoMs: 487, bytes: 131_072 });
  });
});

describe("a page with no media cookie (plans/tv-device-tests.md)", () => {
  it("signs each request in with the Authorization it was handed, and none without one", () => {
    const headers: [string, string][] = [];
    const xhr = {
      setRequestHeader: (name: string, value: string) => {
        headers.push([name, value]);
      },
      addEventListener: () => undefined,
    } as unknown as XMLHttpRequest;
    const loaderContext = {} as unknown as LoaderContext;
    const signedIn = chunkedHlsConfig({
      startPositionSeconds: 0,
      authorization: "Bearer lab-token",
    });
    void signedIn.xhrSetup?.(xhr, "/c/q1200k480p/00001.m4s", loaderContext);
    void chunkedHlsConfig({ startPositionSeconds: 0 }).xhrSetup?.(xhr, "/c/x.m4s", loaderContext);
    expect(headers).toEqual([["Authorization", "Bearer lab-token"]]);
  });

  it("makes every load by the fetch it is given, signed in alike, and none by XMLHttpRequest", async () => {
    const asked: Request[] = [];
    const config = chunkedHlsConfig({
      startPositionSeconds: 0,
      authorization: "Bearer lab-token",
      fetch: (request) => {
        asked.push(request);
        return Promise.resolve(new Response("#EXTM3U\n", { status: 200 }));
      },
    });
    expect(config.xhrSetup).toBeUndefined();
    const Carrier = config.loader;
    expect(Carrier).toBeDefined();
    if (Carrier === undefined) {
      return;
    }
    const loaded = new Promise<unknown>((resolve) => {
      new Carrier(Hls.DefaultConfig).load(
        { url: "https://core.example/c/master.m3u8", responseType: "text" } as LoaderContext,
        {
          loadPolicy: Hls.DefaultConfig.playlistLoadPolicy.default,
        } as unknown as LoaderConfiguration,
        {
          onSuccess: (response) => {
            resolve(response.data);
          },
          onError: resolve,
          onTimeout: resolve,
        },
      );
    });
    expect(await loaded).toBe("#EXTM3U\n");
    expect(asked[0]?.headers.get("Authorization")).toBe("Bearer lab-token");
  });
});

describe("saying a seek took the player where it loads (D284 §2)", () => {
  it("says so on each request while the video loads where its person's or group's seek took it", () => {
    const headers: [string, string][] = [];
    const xhr = {
      setRequestHeader: (name: string, value: string) => {
        headers.push([name, value]);
      },
      addEventListener: () => undefined,
    } as unknown as XMLHttpRequest;
    const loaderContext = {} as unknown as LoaderContext;
    const video = new EventTarget();
    const seeks = markSeeks(video);
    const config = chunkedHlsConfig({ startPositionSeconds: 0, isSought: seeks.isSought });
    const load = (): void => {
      void config.xhrSetup?.(xhr, "/c/q1200k480p/00001.m4s", loaderContext);
    };
    load(); // playing on: nothing said
    video.dispatchEvent(new Event("seeking"));
    load();
    video.dispatchEvent(new Event("canplay"));
    load(); // it can play there
    video.dispatchEvent(new Event(catchUpSeekEvent));
    video.dispatchEvent(new Event("seeking"));
    load(); // a catch-up, no jump
    video.dispatchEvent(new Event("playing"));
    video.dispatchEvent(new Event(playerMovedItselfEvent));
    video.dispatchEvent(new Event("seeking"));
    load(); // hls.js's own step over a gap, no jump
    seeks.stop();
    expect(headers).toEqual([[soughtHeader, "true"]]);
  });
});

describe("a quality given up as unplayable, as its event tells it (D266)", () => {
  it("carries where, and the video as it was before its decoding was built anew", () => {
    const detail = {
      qualityKbps: 25_991,
      positionMs: 382_111,
      readyState: 1,
      isPaused: true,
      videoBuffered: "378.59-501.83",
      audioBuffered: "387.95-508.10",
      lastError: "",
    };
    expect(unplayableOf(new CustomEvent(playerFoundUnplayableEvent, { detail }))).toEqual(detail);
    expect(
      unplayableOf(new CustomEvent(playerFoundUnplayableEvent, { detail: { qualityKbps: 1 } })),
    ).toBeUndefined();
  });

  it("is sent with the video's readyState and whether it stood paused (D266 §1)", () => {
    const sent: Event[] = [];
    const video = {
      readyState: 1,
      paused: true,
      error: null,
      dispatchEvent: (event: Event) => sent.push(event) > 0,
    };
    sendUnplayable(video)({ qualityKbps: 25_991, positionMs: 382_111, isFilmsOwnPicture: true });
    expect(sent.map(unplayableOf)).toEqual([
      {
        qualityKbps: 25_991,
        positionMs: 382_111,
        isFilmsOwnPicture: true,
        readyState: 1,
        isPaused: true,
      },
    ]);
  });
});

describe("the server's ceiling on what the player loads (D286 §5)", () => {
  it("is read from each chunk's answer, and none where the answer names none", () => {
    const told: (number | undefined)[] = [];
    const config = chunkedHlsConfig({
      startPositionSeconds: 0,
      onCeiling: (kbps) => {
        told.push(kbps);
      },
    });
    const answer = (status: number, header: string | null): void => {
      let onLoad = (): void => undefined;
      const xhr = {
        status,
        setRequestHeader: () => undefined,
        addEventListener: (_type: string, listener: () => void) => {
          onLoad = listener;
        },
        getResponseHeader: (name: string) => (name === ceilingHeader ? header : null),
      } as unknown as XMLHttpRequest;
      void config.xhrSetup?.(xhr, "/c/q1200k480p/00001.m4s", {} as unknown as LoaderContext);
      onLoad();
    };
    answer(200, "1296");
    answer(200, null);
    answer(425, null); // not made yet, naming no ceiling: lifts none
    answer(200, "lots");
    expect(told).toEqual([1296, undefined, undefined]);
  });

  it("is lowered by a 425 that names one: the core moved the player down at once (D662 §2)", () => {
    const told: (number | undefined)[] = [];
    const config = chunkedHlsConfig({
      startPositionSeconds: 0,
      onCeiling: (kbps) => {
        told.push(kbps);
      },
    });
    let onLoad = (): void => undefined;
    const xhr = {
      status: 425,
      setRequestHeader: () => undefined,
      addEventListener: (_type: string, listener: () => void) => {
        onLoad = listener;
      },
      getResponseHeader: (name: string) => (name === ceilingHeader ? "3096" : null),
    } as unknown as XMLHttpRequest;
    void config.xhrSetup?.(xhr, "/c/q5553k1080p/00019.m4s", {} as unknown as LoaderContext);
    onLoad();
    expect(told).toEqual([3096]);
  });
});

describe("the share of the link an offer says (the constants sweep, 2026-10-20)", () => {
  it("is its percent as a fraction, and none where it says none", () => {
    expect(shareForQualityOf(80)).toBe(0.8);
    expect(shareForQualityOf(0)).toBeUndefined();
    expect(shareForQualityOf(undefined)).toBeUndefined();
  });
});

describe("a stall, which the bitrate controller weighs (D352 §1, §4)", () => {
  it("is told to the controller as the video stalls, and no more once stopped", () => {
    vi.useFakeTimers();
    const listeners = new Map<string, () => void>();
    const video = {
      currentTime: 12,
      paused: false,
      seeking: false,
      readyState: 4,
      addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    };
    let stalls = 0;
    const stop = tellStalls(video as unknown as WatchedMedia, () => ({
      stalled: () => (stalls += 1),
      isAwaitingTheCore: () => false,
    }));
    listeners.get("playing")?.();
    listeners.get("waiting")?.();
    vi.advanceTimersByTime(stallAfterMs);
    expect(stalls).toBe(1);
    stop();
    expect(listeners.size).toBe(0);
    vi.useRealTimers();
  });
});

describe("a slow load the controller is not told of as a stall (starts-chunks-remote-2026-10-29.md §1.1)", () => {
  /** A video unable to play, at 0 with nothing loaded, and the stalls its controller was told of. */
  function unableToPlay(isPaused: boolean, isAwaitingTheCore: boolean): () => number {
    const video = {
      currentTime: 0,
      paused: isPaused,
      seeking: false,
      readyState: 0,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    let stalls = 0;
    const stop = tellStalls(video, () => ({
      stalled: () => (stalls += 1),
      isAwaitingTheCore: () => isAwaitingTheCore,
    }));
    vi.advanceTimersByTime(60_000);
    stop();
    return () => stalls;
  }

  it("is none of a paused player nothing asks to play, nor of one whose chunk the core makes, over a minute", () => {
    vi.useFakeTimers();
    expect(unableToPlay(true, false)()).toBe(0);
    expect(unableToPlay(false, true)()).toBe(0);
    // Asked to play, waiting on the link: one for each slowLoadAfterMs of the minute.
    expect(unableToPlay(false, false)()).toBe(Math.floor(60_000 / slowLoadAfterMs));
    vi.useRealTimers();
  });
});

describe("a stall of the page's main thread while a chunked playback plays (the Fire TV's skip back, 2026-10-29)", () => {
  it("is noted with the link's notes, for the play report, with the seek before it, and no more once stopped", () => {
    let task: ((startMs: number, durationMs: number) => void) | undefined;
    const video = Object.assign(new EventTarget(), { currentTime: 1200, paused: false });
    const hls = { on: vi.fn(), off: vi.fn() };
    const stop = tellMainThreadStalls(hls, video, (report) => {
      task = report;
      return () => {
        task = undefined;
      };
    });
    video.dispatchEvent(new Event("seeking"));
    task?.(performance.now() + 1, 9700);
    expect(takeLinkNotes(video)).toEqual([
      expect.stringMatching(
        /^main thread stalled 9\.7 s \(long task\) at 1200\.0 s; before: seek to 1200\.0 s -/u,
      ),
    ]);
    stop();
    expect(task).toBeUndefined();
  });
});

describe("the link a chunked playback tells with each quality it begins (D352 §1)", () => {
  it("is its controller's estimate, none before it measured one, never hls.js's starting value", () => {
    const listeners = new Map<string, (event: unknown, data: unknown) => void>();
    const told: unknown[] = [];
    const controller: { kbps: number | undefined } = { kbps: undefined };
    const linkKbps = tellChunkedLoading(
      {
        levels,
        bandwidthEstimate: 5_000_000, // hls.js's starting value, measuring nothing
        on: ((event: string, listener: (event: unknown, data: unknown) => void) => {
          listeners.set(event, listener);
        }) as LoadingHls["on"],
      },
      {
        dispatchEvent: (event) => {
          told.push((event as CustomEvent).detail);
          return true;
        },
      },
      () => ({ linkKbps: () => controller.kbps, whyChose: () => undefined }),
    );
    // A chunk loaded, which hls.js's own reading takes for a measurement.
    listeners.get(Hls.Events.FRAG_LOADED)?.(undefined, {
      frag: {
        type: "audio",
        level: 0,
        duration: 10,
        stats: { loading: { start: 0, end: 900 }, total: 1 },
      },
    });
    listeners.get(Hls.Events.LEVEL_SWITCHED)?.(undefined, { level: 2 });
    controller.kbps = 3100;
    listeners.get(Hls.Events.LEVEL_SWITCHED)?.(undefined, { level: 1 });
    expect(told.slice(1)).toEqual([
      { qualityKbps: 4692, linkEstimateKbps: undefined },
      { qualityKbps: 1992, linkEstimateKbps: 3100, fromQualityKbps: 4692 },
    ]);
    expect(linkKbps()).toBe(3100);
  });
});

describe("the steadiness a chunked playback starts at (D352 Q2)", () => {
  it("is the one its offer says, and the controller's level is kept for the video's reports", () => {
    const video = new EventTarget() as HTMLVideoElement;
    const options = choosingOptionsOf(video, {
      startBitRateKbps: 1_992,
      monotonicMs: () => 0,
      startSteadiness: 2,
    });
    expect(options.startSteadiness).toBe(2);
    expect(steadinessOf(video)).toBeUndefined();
    options.noteSteadiness?.(1);
    expect(steadinessOf(video)).toBe(1);
  });
});

describe("the link a chunked playback's estimate starts from (bandwidth-sampling-2026-10-29.md P2)", () => {
  it("is the one its offer says its device remembers, and the controller's spread is kept for the video's reports", () => {
    const video = new EventTarget() as HTMLVideoElement;
    const options = choosingOptionsOf(video, {
      startBitRateKbps: 1_992,
      monotonicMs: () => 0,
      rememberedLinkKbps: 17_000,
      rememberedLinkSpread: 0.31,
      rememberedLinkSamples: 2,
    });
    expect(options.rememberedLink).toEqual({ kbps: 17_000, logSpread: 0.31, countsAsSamples: 2 });
    expect(
      choosingOptionsOf(video, { startBitRateKbps: 1_992, monotonicMs: () => 0 }).rememberedLink,
    ).toBeUndefined();
    expect(linkSpreadOf(video)).toBeUndefined();
    options.noteLinkSpread?.(0.4);
    expect(linkSpreadOf(video)).toBe(0.4);
  });
});

describe("a chunked playback's quality steps (D382 §4)", () => {
  it("reach the core's log among its link's notes, each marked a step", () => {
    const video = new EventTarget() as HTMLVideoElement;
    const options = choosingOptionsOf(video, { startBitRateKbps: 1_992, monotonicMs: () => 0 });
    options.noteStep?.("ceiling 4 to 3: gave up a chunk of 4");
    expect(takeLinkNotes(video)).toEqual(["step: ceiling 4 to 3: gave up a chunk of 4"]);
  });
});

describe("a chunked playback's word that the browser is offline (D266)", () => {
  it("is the browser's navigator.onLine, and never offline where the browser says nothing", () => {
    const options = choosingOptionsOf(new EventTarget() as HTMLVideoElement, {
      startBitRateKbps: 1_992,
      monotonicMs: () => 0,
    });
    try {
      vi.stubGlobal("navigator", { onLine: false });
      expect(options.isOffline?.()).toBe(true);
      vi.stubGlobal("navigator", { onLine: true });
      expect(options.isOffline?.()).toBe(false);
      vi.stubGlobal("navigator", {});
      expect(options.isOffline?.()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// The start's read-ahead is in the loader every chunk of a playback is loaded by (D502 §2).
describe("a chunked playback's picture chunks, as a freeze of its picture reads them", () => {
  it("are those hls.js loaded as it played the video", () => {
    vi.spyOn(Hls, "isSupported").mockReturnValue(true);
    // hls.js loads and attaches nothing here: the test tells it what it loaded and played.
    vi.spyOn(Hls.prototype, "loadSource").mockImplementation(() => undefined);
    const attached = vi.spyOn(Hls.prototype, "attachMedia").mockImplementation(() => undefined);
    const video = Object.assign(new EventTarget(), {
      currentTime: 0,
      paused: true,
      readyState: 0,
      canPlayType: () => "",
    }) as unknown as HTMLVideoElement;
    const playback = playChunked(video, "/api/v1/chunks/token/master.m3u8", {
      onFailed: () => undefined,
      startBitRateKbps: 1_992,
      startPositionSeconds: 0,
      monotonicMs: () => 0,
      fetch: () => new Promise<Response>(() => undefined),
    });
    const frag = {
      type: "main",
      level: 1,
      duration: 6,
      stats: { loaded: 4_200_000, total: 4_200_000, loading: { start: 50_000, end: 52_100 } },
    };
    // The hls.js the playback made, as it attached it to the video.
    const played = attached.mock.contexts[0] as Hls | undefined;
    played?.trigger(Hls.Events.FRAG_LOADED, { frag } as never);
    const read = chunksAtFreezeOf(video, 60, 54_500);
    playback.destroy();
    vi.restoreAllMocks();
    expect(read).toMatchObject({
      lastChunkLevel: 1,
      lastChunkBytes: 4_200_000,
      lastChunkMs: 6000,
      lastChunkLoadMs: 2100,
      lastChunkAgoMs: 2400,
    });
  });
});

// D625 §2: a chunk the core answered 425 is waited for on a HEAD the core holds, by stream
// controllers of the playback's own (madeWaitingControllers).
describe("a chunked playback's chunks the core is making", () => {
  it("are waited for by its picture's and its sound's stream controllers", () => {
    vi.spyOn(Hls, "isSupported").mockReturnValue(true);
    vi.spyOn(Hls.prototype, "loadSource").mockImplementation(() => undefined);
    const attached = vi.spyOn(Hls.prototype, "attachMedia").mockImplementation(() => undefined);
    const video = Object.assign(new EventTarget(), {
      currentTime: 0,
      paused: true,
      readyState: 0,
      canPlayType: () => "",
    }) as unknown as HTMLVideoElement;
    const playback = playChunked(video, "/api/v1/chunks/token/master.m3u8", {
      onFailed: () => undefined,
      startBitRateKbps: 1_992,
      startPositionSeconds: 0,
      monotonicMs: () => 0,
      fetch: () => new Promise<Response>(() => undefined),
    });
    const config = (attached.mock.contexts[0] as Hls | undefined)?.config;
    playback.destroy();
    vi.restoreAllMocks();
    expect(config?.streamController).not.toBe(Hls.DefaultConfig.streamController);
    expect(config?.audioStreamController).not.toBe(Hls.DefaultConfig.audioStreamController);
    expect(config?.streamController.prototype).toBeInstanceOf(Hls.DefaultConfig.streamController);
  });
});

describe("a playback's chunk loader", () => {
  it("asks for the start's second picture chunk as it asks for the first", () => {
    const urls: string[] = [];
    class Recording {
      context = null;
      stats = { loading: {}, parsing: {}, buffering: {} };
      load(context: LoaderContext): void {
        urls.push(context.url);
      }
      abort(): void {
        // nothing under way
      }
      destroy(): void {
        // nothing held
      }
    }
    const frag = (sn: number) => ({ sn, level: 0, type: "main", url: `/c/${String(sn)}.m4s` });
    const readAhead = new StartReadAhead();
    readAhead.readsOn({ levels: [{ details: { fragments: [frag(0), frag(1)] } }] } as never);
    const Loading = chunkLoader(
      { soundShift: new SoundShift(), readAhead, linkWaits: new LinkWaits(() => 0) },
      Recording as never,
    );
    const context = {
      url: "/c/0.m4s",
      responseType: "arraybuffer",
      rangeStart: 0,
      rangeEnd: 0,
      frag: frag(0),
    };
    new Loading(Hls.DefaultConfig).load(context as never, {} as LoaderConfiguration, {
      onSuccess: () => undefined,
      onError: () => undefined,
      onTimeout: () => undefined,
    });
    expect(urls).toEqual(["/c/0.m4s", "/c/1.m4s"]);
  });

  it("follows the start's two picture chunks for a wait watched, as their heads say them (the owner, 2026-11-17)", () => {
    class Answered {
      context = null;
      stats = new LoadStats();
      load(context: LoaderContext): void {
        // Each answered at once, its head saying its length, nothing of it come yet.
        this.stats.loading.first = context.url === "/c/0.m4s" ? 100 : 200;
      }
      getResponseHeader(name: string): string | null {
        return name === "Content-Length" ? "250000" : null;
      }
      abort(): void {
        // nothing under way
      }
      destroy(): void {
        // nothing held
      }
    }
    const frag = (sn: number) => ({ sn, level: 0, type: "main", url: `/c/${String(sn)}.m4s` });
    const readAhead = new StartReadAhead();
    readAhead.readsOn({ levels: [{ details: { fragments: [frag(0), frag(1)] } }] } as never);
    const linkWaits = new LinkWaits(() => 3200);
    const watch = linkWaits.watch();
    const Loading = chunkLoader({ soundShift: new SoundShift(), readAhead, linkWaits }, Answered);
    const context = { url: "/c/0.m4s", responseType: "arraybuffer", frag: frag(0) };
    new Loading(Hls.DefaultConfig).load(context as never, {} as LoaderConfiguration, {
      onSuccess: () => undefined,
      onError: () => undefined,
      onTimeout: () => undefined,
    });
    expect(watch.read()).toEqual({ arrivedBytes: 0, neededBytes: 500_000, linksForMs: 0 });
  });
});

/** How long hls.js waits before asking again the count-th time, as its getRetryDelay does. */
function delayOf(retry: RetryConfig, count: number): number {
  const factor = retry.backoff === "linear" ? 1 : 2 ** count;
  return Math.min(factor * retry.retryDelayMs, retry.maxRetryDelayMs);
}

/** How long hls.js goes on asking a chunk again, every wait of retry's added up. */
function askingAgainForMs(retry: RetryConfig | null): number {
  if (retry === null) {
    return 0;
  }
  let total = 0;
  for (let count = 0; count < retry.maxNumRetry; count++) {
    total += delayOf(retry, count);
  }
  return total;
}
