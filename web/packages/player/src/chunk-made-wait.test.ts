// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Hls, { ErrorDetails, ErrorTypes, Events, Fragment, PlaylistLevelType } from "hls.js";
import type { ErrorData } from "hls.js";

import type { ChunkMade } from "@orpheum/sdk/chunk-made";

import {
  ChunkErrorController,
  chunkAskAgainFirstMs,
  chunkBeingMadeWaitMs,
  chunkLoadPolicy,
} from "./chunk-load-policy.ts";
import { chunkMadeWaitAtMostMs, madeWaitBy, madeWaitingControllers } from "./chunk-made-wait.ts";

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

/** A wait asked of the core, to be answered by the test. */
interface AskedWait {
  readonly url: string;
  readonly signal: AbortSignal;
  readonly answer: (made: ChunkMade) => void;
  readonly fail: () => void;
}

/** A chunk of type, picture or sound, its number sn. */
function chunkOf(type: PlaylistLevelType, sn: number): Fragment {
  const frag = new Fragment(type, "");
  frag.level = type === PlaylistLevelType.MAIN ? 1 : 0;
  frag.sn = sn;
  frag.duration = 4;
  frag.relurl = `/c/${type}/${String(sn)}.m4s`;
  Reflect.set(frag, "_url", `https://core/c/${type}/${String(sn)}.m4s`);
  return frag;
}

/** The stream controller of chunks of type, as hls.js holds it. */
function controllerOf(hls: Hls, type: PlaylistLevelType): object {
  const name = type === PlaylistLevelType.MAIN ? "streamController" : "audioStreamController";
  const controller: unknown = Reflect.get(hls, name);
  if (typeof controller !== "object" || controller === null) {
    throw new Error(`hls.js has no ${name}`);
  }
  return controller;
}

/**
 * A chunked playback's hls.js with its stream controllers waiting for chunks being made, as
 * chunkedHls gives them, and the waits it asked of the core.
 */
function waitingPlayback(): { readonly hls: Hls; readonly waits: AskedWait[] } {
  const waits: AskedWait[] = [];
  const hls = new Hls({
    fragLoadPolicy: chunkLoadPolicy,
    errorController: ChunkErrorController,
    ...madeWaitingControllers(
      (url, signal) =>
        new Promise<ChunkMade>((resolve, reject) => {
          waits.push({
            url,
            signal,
            answer: resolve,
            fail: () => {
              reject(new Error("502"));
            },
          });
        }),
    ),
  });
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
  return { hls, waits };
}

/** The load of frag, its controller loading it, answered code: when it asks for frag again. */
function failing(hls: Hls, frag: Fragment, code: number): number {
  const controller = controllerOf(hls, frag.type);
  Reflect.set(controller, "fragCurrent", frag);
  Reflect.set(controller, "levels", hls.levels);
  Reflect.set(controller, "retryDate", 0);
  Reflect.set(controller, "state", "FRAG_LOADING");
  const data: ErrorData = {
    type: ErrorTypes.NETWORK_ERROR,
    details: ErrorDetails.FRAG_LOAD_ERROR,
    fatal: false,
    frag,
    response: { url: frag.url, code, text: "" },
    error: new Error(`HTTP Error ${String(code)} ()`),
  };
  hls.trigger(Events.ERROR, data);
  return askedAgainAt(hls, frag.type);
}

/** When frag's controller asks for its chunk again, on hls.js's clock; 0 where now. */
function askedAgainAt(hls: Hls, type: PlaylistLevelType): number {
  const retryDate: unknown = Reflect.get(controllerOf(hls, type), "retryDate");
  if (typeof retryDate !== "number") {
    throw new Error("hls.js keeps no retryDate");
  }
  return retryDate;
}

/** Whether type's controller waits to ask for its chunk again. */
function isWaiting(hls: Hls, type: PlaylistLevelType): boolean {
  return Reflect.get(controllerOf(hls, type), "state") === "FRAG_LOADING_WAITING_RETRY";
}

/** The one wait asked of the core, or the test fails. */
function onlyWait(waits: readonly AskedWait[]): AskedWait {
  const [wait] = waits;
  if (wait === undefined || waits.length !== 1) {
    throw new Error(`asked ${String(waits.length)} waits of the core, not one`);
  }
  return wait;
}

/** The controller's own method name, hls.js keeps protected, called as hls.js calls it. */
function call(hls: Hls, type: PlaylistLevelType, name: string): void {
  const controller = controllerOf(hls, type);
  const method: unknown = Reflect.get(controller, name);
  if (typeof method !== "function") {
    throw new Error(`the stream controller has no ${name}`);
  }
  Reflect.apply(method, controller, []);
}

// D625 §2: the core holds a wait for a chunk being made until it is made, and the player asks for
// the chunk again at its answer, not on the quarter second after it (D623 §1).
describe.each([PlaylistLevelType.MAIN, PlaylistLevelType.AUDIO])(
  "a %s chunk the core answered 425 (D625 §2)",
  (type) => {
    it("is waited for beside the 425, hls.js not asking again on its quarter second", () => {
      const { hls, waits } = waitingPlayback();
      const frag = chunkOf(type, 7);
      expect(failing(hls, frag, 425)).toBe(nowMs + chunkMadeWaitAtMostMs);
      expect(onlyWait(waits).url).toBe(frag.url);
      expect(onlyWait(waits).signal.aborted).toBe(false);
      hls.destroy();
    });

    it.each<ChunkMade>(["made", "notYet"])(
      "is asked for again as soon as the wait answers %s",
      async (made) => {
        const { hls, waits } = waitingPlayback();
        failing(hls, chunkOf(type, 7), 425);
        nowMs += 600;
        onlyWait(waits).answer(made);
        await vi.waitFor(() => {
          expect(askedAgainAt(hls, type)).toBe(0);
        });
        vi.runOnlyPendingTimers(); // hls.js's tick, which tickImmediate asked for
        expect(isWaiting(hls, type)).toBe(false); // asked again: checkRetryDate
        hls.destroy();
      },
    );

    it("falls back to the quarter second where its wait fails, for the rest of its chunk's wait", async () => {
      const { hls, waits } = waitingPlayback();
      const frag = chunkOf(type, 7);
      failing(hls, frag, 425);
      onlyWait(waits).fail();
      await vi.waitFor(() => {
        expect(askedAgainAt(hls, type)).toBe(nowMs + chunkAskAgainFirstMs);
      });
      nowMs += chunkAskAgainFirstMs;
      expect(failing(hls, frag, 425)).toBe(nowMs + chunkAskAgainFirstMs);
      expect(waits).toHaveLength(1);
      hls.destroy();
    });

    it("falls back to the quarter second where its wait outlasts its time", () => {
      const { hls, waits } = waitingPlayback();
      const frag = chunkOf(type, 7);
      failing(hls, frag, 425);
      nowMs += chunkMadeWaitAtMostMs;
      call(hls, type, "doTick");
      expect(onlyWait(waits).signal.aborted).toBe(true);
      expect(isWaiting(hls, type)).toBe(false); // asked again on that tick
      nowMs += 100;
      expect(failing(hls, frag, 425)).toBe(nowMs + chunkAskAgainFirstMs);
      expect(waits).toHaveLength(1);
      hls.destroy();
    });

    it.each(["abortCurrentFrag", "stopLoad", "destroy"])(
      "ends its wait, aborted, at hls.js's %s: a change of quality or sound, a stop, its end",
      (end) => {
        const { hls, waits } = waitingPlayback();
        failing(hls, chunkOf(type, 7), 425);
        if (end === "destroy") {
          hls.destroy();
        } else {
          call(hls, type, end);
        }
        expect(onlyWait(waits).signal.aborted).toBe(true);
        hls.destroy();
      },
    );

    it("ends its wait at a seek and asks for its chunk now", () => {
      const { hls, waits } = waitingPlayback();
      failing(hls, chunkOf(type, 7), 425);
      call(hls, type, "onMediaSeeking");
      expect(onlyWait(waits).signal.aborted).toBe(true);
      expect(askedAgainAt(hls, type)).toBe(0);
      hls.destroy();
    });

    it("ends its wait once hls.js moved to another chunk, its answer then asking nothing", async () => {
      const { hls, waits } = waitingPlayback();
      failing(hls, chunkOf(type, 7), 425);
      Reflect.set(controllerOf(hls, type), "fragCurrent", chunkOf(type, 8));
      call(hls, type, "doTick");
      expect(onlyWait(waits).signal.aborted).toBe(true);
      Reflect.set(controllerOf(hls, type), "retryDate", 5000);
      onlyWait(waits).answer("made");
      await Promise.resolve();
      await Promise.resolve();
      expect(askedAgainAt(hls, type)).toBe(5000);
      hls.destroy();
    });

    it("is given up once the core has made it for as long as a chunk is waited for", () => {
      const { hls, waits } = waitingPlayback();
      const frag = chunkOf(type, 7);
      failing(hls, frag, 425);
      nowMs += chunkBeingMadeWaitMs;
      expect(failing(hls, frag, 425)).toBe(0); // not asked again: given up, as by beingMadeRetry's count
      expect(isWaiting(hls, type)).toBe(false);
      expect(waits).toHaveLength(1);
      hls.destroy();
    });

    it("leaves any other failure to hls.js, with no wait", () => {
      const { hls, waits } = waitingPlayback();
      failing(hls, chunkOf(type, 7), 502);
      expect(waits).toHaveLength(0);
      hls.destroy();
    });
  },
);

describe("a playback's wait for a chunk being made", () => {
  it("is a HEAD of it by the playback's fetch, with each request's headers, its Authorization's", async () => {
    const asked: Request[] = [];
    const wait = madeWaitBy(
      () => [["Authorization", "Bearer lab-token"]],
      (request) => {
        asked.push(request);
        return Promise.resolve(new Response(null, { status: 200 }));
      },
    );
    const ending = new AbortController();
    await expect(wait("https://core.example/c/q1/00003.m4s", ending.signal)).resolves.toBe("made");
    expect(asked[0]?.method).toBe("HEAD");
    expect(asked[0]?.url).toBe("https://core.example/c/q1/00003.m4s");
    expect(asked[0]?.headers.get("Authorization")).toBe("Bearer lab-token");
    ending.abort();
    expect(asked[0]?.signal.aborted).toBe(true);
  });
});

// D250 §5: hls.js timed a held chunk's GET as its download, taking a link of megabits for one of
// kilobits. The wait goes by no loader of hls.js's, so its bandwidth estimate never sees it.
describe("a wait for a chunk being made, held for 30 s", () => {
  it("leaves hls.js's bandwidth estimate as it was, never going by hls.js's loader", async () => {
    const loads: string[] = [];
    const { hls, waits } = waitingPlayback();
    hls.config.loader = class extends Hls.DefaultConfig.loader {
      override load(
        ...loading: Parameters<InstanceType<typeof Hls.DefaultConfig.loader>["load"]>
      ): void {
        loads.push(loading[0].url);
        super.load(...loading);
      }
    };
    const estimate = hls.bandwidthEstimate;
    failing(hls, chunkOf(PlaylistLevelType.MAIN, 7), 425);
    nowMs += 30_000;
    onlyWait(waits).answer("made");
    await vi.waitFor(() => {
      expect(askedAgainAt(hls, PlaylistLevelType.MAIN)).toBe(0);
    });
    expect(loads).toEqual([]);
    expect(hls.bandwidthEstimate).toBe(estimate);
    hls.destroy();
  });
});
