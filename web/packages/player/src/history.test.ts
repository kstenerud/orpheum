// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import Hls from "hls.js";

import {
  playerSwitchedQualityEvent,
  type QualitySwitched,
} from "@orpheum/sdk/together-player-events";

import { diagnose, type DiagnosedHls } from "./diagnosis.ts";
import {
  historyKeptMs,
  historyMomentsMost,
  keepHistory,
  playerHistoryOf,
  type HistoryHls,
} from "./history.ts";

/** An hls.js that tells each of its listeners what the test says it told. */
function fakeHls(): {
  readonly hls: HistoryHls & DiagnosedHls;
  readonly tell: (event: string, data: unknown) => void;
} {
  const listeners = new Map<string, ((event: string, data: unknown) => void)[]>();
  const hls = {
    on: (event: string, listener: (event: string, data: unknown) => void) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    },
  } as unknown as HistoryHls & DiagnosedHls;
  return {
    hls,
    tell: (event, data) => {
      for (const listener of listeners.get(event) ?? []) {
        listener(event, data);
      }
    },
  };
}

/** A video playing at currentTime, with buffered loaded. */
function videoAt(currentTime: number, ...buffered: [number, number][]): EventTarget {
  return Object.assign(new EventTarget(), {
    currentTime,
    buffered: {
      length: buffered.length,
      start: (index: number) => buffered[index]![0],
      end: (index: number) => buffered[index]![1],
    },
  });
}

/** A chunk hls.js loaded: its track, rung, url, bytes, and its load's start and end. */
function loaded(chunk: {
  type: string;
  level: number;
  url: string;
  total: number;
  start: number;
  end: number;
  sn?: number | "initSegment";
}): unknown {
  const { total, start, end, ...frag } = chunk;
  return { frag: { sn: 1, ...frag, stats: { total, loading: { start, end } } } };
}

describe("the player's recent history, for a problem report (D761 §2)", () => {
  it("keeps each chunk with its rung, bytes and load, the wait for one being made, each switch with why and the link, and its waits", () => {
    let nowMs = 1_000;
    const { hls, tell } = fakeHls();
    const video = videoAt(12, [10, 20.5]);
    diagnose(hls, video, () => nowMs);
    tell(
      Hls.Events.FRAG_LOADED,
      loaded({
        type: "main",
        level: 0,
        url: "init",
        total: 900,
        start: 0,
        end: 1,
        sn: "initSegment",
      }),
    );
    nowMs = 2_000;
    tell(
      Hls.Events.FRAG_LOADED,
      loaded({ type: "main", level: 2, url: "c/1", total: 400_000, start: 1_000, end: 1_900 }),
    );
    tell(Hls.Events.ERROR, {
      details: Hls.ErrorDetails.FRAG_LOAD_ERROR,
      frag: { url: "c/2" },
      response: { code: 425 },
    });
    nowMs = 3_000;
    tell(Hls.Events.ERROR, {
      details: Hls.ErrorDetails.FRAG_LOAD_ERROR,
      frag: { url: "c/2" },
      response: { code: 425 },
    });
    nowMs = 4_500;
    tell(
      Hls.Events.FRAG_LOADED,
      loaded({ type: "audio", level: 1, url: "c/2", total: 20_000, start: 4_400, end: 4_480 }),
    );
    tell(Hls.Events.LEVEL_SWITCHED, { level: 0 });
    const switched: QualitySwitched = {
      qualityKbps: 900,
      linkEstimateKbps: 640.4,
      why: "the link\nfell",
    };
    video.dispatchEvent(new CustomEvent(playerSwitchedQualityEvent, { detail: switched }));
    nowMs = 5_000;
    video.dispatchEvent(new Event("waiting"));
    nowMs = 6_000;
    expect(playerHistoryOf(video)).toEqual([
      {
        agoMs: 4_000,
        aheadMs: 8_500,
        kind: "chunk",
        track: "picture",
        rung: 2,
        bytes: 400_000,
        fetchMs: 900,
      },
      {
        agoMs: 1_500,
        aheadMs: 8_500,
        kind: "chunk",
        track: "sound",
        bytes: 20_000,
        fetchMs: 80,
        madeWaitMs: 2_500,
      },
      {
        agoMs: 1_500,
        aheadMs: 8_500,
        kind: "switch",
        rung: 0,
        linkKbps: 640,
        why: "the link fell",
      },
      { agoMs: 1_000, aheadMs: 8_500, kind: "waiting" },
    ]);
  });

  it("keeps ten minutes, and historyMomentsMost at most, through another playback in the same video", () => {
    let nowMs = 0;
    const video = videoAt(0);
    const first = fakeHls();
    keepHistory(first.hls, video, () => nowMs);
    first.tell(Hls.Events.LEVEL_SWITCHED, { level: 3 });
    nowMs = historyKeptMs + 1;
    const second = fakeHls();
    keepHistory(second.hls, video, () => nowMs);
    second.tell(Hls.Events.LEVEL_SWITCHED, { level: 1 });
    expect(playerHistoryOf(video)).toEqual([{ agoMs: 0, aheadMs: 0, kind: "switch", rung: 1 }]);
    for (let count = 0; count < historyMomentsMost + 5; count++) {
      second.tell(Hls.Events.LEVEL_SWITCHED, { level: count % 4 });
    }
    expect(playerHistoryOf(video)).toHaveLength(historyMomentsMost);
    expect(playerHistoryOf(video).at(-1)).toMatchObject({ rung: (historyMomentsMost + 4) % 4 });
  });

  it("reads what is loaded ahead as the controller does, a range's end holding nothing (D780 §5)", () => {
    const { hls, tell } = fakeHls();
    const atAnEnd = videoAt(4, [0, 4]);
    keepHistory(hls, atAnEnd, () => 0);
    tell(Hls.Events.LEVEL_SWITCHED, { level: 1 });
    expect(playerHistoryOf(atAnEnd)).toEqual([{ agoMs: 0, aheadMs: 0, kind: "switch", rung: 1 }]);
    const another = fakeHls();
    const beforeTheNext = videoAt(4, [0, 4], [4, 10.5]);
    keepHistory(another.hls, beforeTheNext, () => 0);
    another.tell(Hls.Events.LEVEL_SWITCHED, { level: 1 });
    expect(playerHistoryOf(beforeTheNext)).toEqual([
      { agoMs: 0, aheadMs: 6_500, kind: "switch", rung: 1 },
    ]);
  });

  it("is empty for a video never played in chunks", () => {
    expect(playerHistoryOf(new EventTarget())).toEqual([]);
  });
});
