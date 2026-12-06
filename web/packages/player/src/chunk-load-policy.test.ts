// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Hls, { ErrorDetails, ErrorTypes, Events, Fragment, PlaylistLevelType } from "hls.js";
import type { ErrorData } from "hls.js";

import {
  ChunkErrorController,
  chunkAskAgainCount,
  chunkAskAgainFirstMs,
  chunkBeingMadeWaitMs,
  chunkLoadPolicy,
} from "./chunk-load-policy.ts";

/** hls.js's clock, as the tests set it: its stream controllers time each ask again by it. */
let nowMs = 0;

beforeEach(() => {
  vi.useFakeTimers();
  // hls.js reads the page's clock through self, which a page has and node has not.
  vi.stubGlobal("self", globalThis);
  nowMs = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => nowMs);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A chunk of type, picture or sound, its number sn, at the quality hls.js loads. */
function chunkOf(type: PlaylistLevelType, sn: number): Fragment {
  const frag = new Fragment(type, "");
  frag.level = type === PlaylistLevelType.MAIN ? 1 : 0;
  frag.sn = sn;
  frag.duration = 4;
  frag.relurl = `/c/${type}/${String(sn)}.m4s`;
  Reflect.set(frag, "_url", `https://core/c/${type}/${String(sn)}.m4s`);
  return frag;
}

/** The controller of the stream of a chunk of type, as hls.js holds it: the one that asks it again. */
function streamControllerOf(hls: Hls, type: PlaylistLevelType): object {
  const name = type === PlaylistLevelType.MAIN ? "streamController" : "audioStreamController";
  const controller: unknown = Reflect.get(hls, name);
  if (typeof controller !== "object" || controller === null) {
    throw new Error(`hls.js has no ${name}`);
  }
  return controller;
}

/**
 * A chunked playback's hls.js, by its load policy and error controller as chunkedHlsConfig gives
 * them, its two qualities as hls.js holds them, with the counts its error handling keeps.
 */
function chunkedPlayback(): Hls {
  const hls = new Hls({ fragLoadPolicy: chunkLoadPolicy, errorController: ChunkErrorController });
  const held = [0, 1].map((index) => ({
    bitrate: 1_000_000 * (index + 1),
    maxBitrate: 1_000_000 * (index + 1),
    fragmentError: 0,
    loadError: 0,
    details: {},
    attrs: {},
  }));
  Object.defineProperty(hls, "levels", { value: held });
  Object.defineProperty(hls, "loadLevel", { value: 1 });
  return hls;
}

/**
 * The load of a chunk, frag, failed with status code, as hls.js tells it while its
 * stream's controller loads it: how long, in ms, that controller waits before asking for it again.
 */
function waitAfterFailing(hls: Hls, frag: Fragment, code: number): number {
  const controller = streamControllerOf(hls, frag.type);
  Reflect.set(controller, "fragCurrent", frag);
  Reflect.set(controller, "levels", hls.levels);
  Reflect.set(controller, "retryDate", 0);
  const data: ErrorData = {
    type: ErrorTypes.NETWORK_ERROR,
    details: ErrorDetails.FRAG_LOAD_ERROR,
    fatal: false,
    frag,
    response: { url: frag.url, code, text: "" },
    error: new Error(`HTTP Error ${String(code)} ()`),
  };
  hls.trigger(Events.ERROR, data);
  const retryDate: unknown = Reflect.get(controller, "retryDate");
  if (typeof retryDate !== "number" || retryDate === 0) {
    throw new Error(`hls.js does not ask chunk ${String(frag.sn)} again after its ${String(code)}`);
  }
  return retryDate - nowMs;
}

// The owner (2026-12-06): the 425 keeps the player told what the core is doing (D250 §5); a back-off
// after it is the wrong shape. A cold start's second stream waited 1.4–3.4 s for a chunk its node
// had at 0.6–1.2 s (D623).
describe("a chunk the core is making (D623)", () => {
  it("is asked for again a quarter second after each 425, the wait never growing", () => {
    const hls = chunkedPlayback();
    const waits: number[] = [];
    for (let time = 1; time <= 6; time++) {
      waits.push(waitAfterFailing(hls, chunkOf(PlaylistLevelType.MAIN, 7), 425));
      nowMs += waits.at(-1) ?? 0;
    }
    expect(waits).toEqual([250, 250, 250, 250, 250, 250]);
    expect(waits[4]).toBe(chunkAskAgainFirstMs); // the fifth, 2000 ms under the back-off
    hls.destroy();
  });

  it("waits no longer for the picture's chunk after the sound's chunk was answered 425 time after time", () => {
    const hls = chunkedPlayback();
    for (let time = 1; time <= 5; time++) {
      waitAfterFailing(hls, chunkOf(PlaylistLevelType.AUDIO, 7), 425);
    }
    expect(waitAfterFailing(hls, chunkOf(PlaylistLevelType.MAIN, 7), 425)).toBe(
      chunkAskAgainFirstMs,
    );
    hls.destroy();
  });

  it("is asked for again for as long in all as before D623", () => {
    // 90 asks, a quarter second, a half, a second and then two seconds apart: about three minutes.
    expect(chunkAskAgainCount * chunkAskAgainFirstMs).toBe(chunkBeingMadeWaitMs);
    expect(chunkBeingMadeWaitMs).toBeGreaterThanOrEqual(250 + 500 + 1000 + 87 * 2000);
  });
});

// staging, 2026-11-12: a chunk lost with its connection waits 250 ms, 500 ms, 1 s and then 2 s, so it
// goes on the connection that replaced the lost one.
describe("a chunk lost with its connection, after D623", () => {
  it("is still asked for again 250 ms, 500 ms, 1 s and then 2 s after", () => {
    vi.stubGlobal("navigator", { onLine: true });
    const hls = chunkedPlayback();
    const waits = [0, 1, 2, 3].map((time) =>
      waitAfterFailing(hls, chunkOf(PlaylistLevelType.MAIN, 7 + time), 0),
    );
    expect(waits).toEqual([250, 500, 1000, 2000]);
    hls.destroy();
  });
});
