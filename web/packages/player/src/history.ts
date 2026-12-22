// SPDX-License-Identifier: MPL-2.0

/**
 * The player's recent history, kept in memory for a problem report (D761 §2): each chunk it loaded,
 * with its rung, its bytes, how long its load took and how long it waited for the core to make it;
 * each quality it switched to, with why and its link's estimate then; and its video waiting and
 * playing again, each with how much it had loaded ahead. A report of a slow link said what the
 * person was told and nothing of what the player had met, and the log alone could not say it.
 */

import { firstCharacters } from "@orpheum/sdk/characters";
import { oneLine } from "@orpheum/sdk/problem";
import { playerSwitchedQualityEvent, qualitySwitchedOf } from "@orpheum/sdk/together-player-events";
import Hls from "hls.js";

import { loadedAheadSOf } from "./abr-choice.ts";
import { tooEarlyStatus } from "./failure.ts";

/** One moment of the player's history, as a problem report carries it. */
export interface PlayerMoment {
  /** How long before it was read it was, in ms. */
  readonly agoMs: number;
  /** How much the video had loaded ahead of where it played then, in ms. */
  readonly aheadMs: number;
  readonly kind: "chunk" | "switch" | "waiting" | "playing";
  /** A chunk's track. */
  readonly track?: "picture" | "sound";
  /** A picture chunk's rung, or the one a switch went to, the lowest 0. */
  readonly rung?: number;
  /** How much a chunk was, and how long its load took, in ms. */
  readonly bytes?: number;
  readonly fetchMs?: number;
  /** How long a chunk the core answered 425 for was waited for, from its first 425 to its load. */
  readonly madeWaitMs?: number;
  /** The player's estimate of the link as it switched, kbit/s; absent before it measured one. */
  readonly linkKbps?: number;
  /** Why it switched, in the player's words, one line. */
  readonly why?: string;
}

/** How long a history keeps a moment, in ms: ten minutes. */
export const historyKeptMs = 600_000;

/** How many moments a history keeps at most, the newest: as many as the core takes in a report. */
export const historyMomentsMost = 600;

/** The longest a switch's why may be, as the core takes it. */
const historyWhyMost = 300;

/** A moment as a history keeps it: when it was, by the history's clock. */
type KeptMoment = Omit<PlayerMoment, "agoMs"> & { readonly notedMonoMs: number };

/** What a history reads of its video: where it plays, and what it has loaded. */
interface HistoryVideo extends EventTarget {
  readonly currentTime?: number;
  readonly buffered?: Pick<TimeRanges, "length" | "start" | "end">;
}

interface History {
  readonly moments: KeptMoment[];
  readonly nowMs: () => number;
}

/** Each video's history, kept as long as the video: a playback after a recovery adds to it. */
const histories = new WeakMap<object, History>();

/** What a history hears of hls.js: its chunks loaded, its 425s, and its switches. */
export interface HistoryHls {
  on: ((
    event: typeof Hls.Events.FRAG_LOADED,
    listener: (event: string, data: { readonly frag: LoadedChunkFrag }) => void,
  ) => void) &
    ((
      event: typeof Hls.Events.ERROR,
      listener: (event: string, data: HistoryErrorData) => void,
    ) => void) &
    ((
      event: typeof Hls.Events.LEVEL_SWITCHED,
      listener: (event: string, data: { readonly level: number }) => void,
    ) => void);
}

/** A chunk hls.js loaded, as a history reads it. */
interface LoadedChunkFrag {
  readonly type: string;
  readonly level: number;
  readonly sn: number | "initSegment";
  readonly url: string;
  readonly stats: {
    readonly total: number;
    readonly loading: { readonly start: number; readonly end: number };
  };
}

/** An hls.js error, as a history reads it: a chunk's load answered 425, being made. */
interface HistoryErrorData {
  readonly details: string;
  readonly frag?: { readonly url: string } | undefined;
  readonly response?: { readonly code?: number } | undefined;
}

/**
 * Keeps video's history as hls.js plays it, by nowMs, the clock hls.js times its loads by; the
 * history video already has goes on.
 */
export function keepHistory(
  hls: HistoryHls,
  video: HistoryVideo,
  nowMs: () => number = () => performance.now(),
): void {
  const history = historyOf(video, nowMs);
  const beingMadeSince = new Map<string, number>();
  const fragLoadError: string = Hls.ErrorDetails.FRAG_LOAD_ERROR;
  hls.on(Hls.Events.ERROR, (_event, data) => {
    const url = data.frag?.url;
    if (
      data.details === fragLoadError &&
      data.response?.code === tooEarlyStatus &&
      url !== undefined &&
      !beingMadeSince.has(url)
    ) {
      beingMadeSince.set(url, nowMs());
    }
  });
  hls.on(Hls.Events.FRAG_LOADED, (_event, { frag }) => {
    const isPicture = frag.type === "main";
    if ((!isPicture && frag.type !== "audio") || frag.sn === "initSegment") {
      return;
    }
    const since = beingMadeSince.get(frag.url);
    beingMadeSince.delete(frag.url);
    const { loading } = frag.stats;
    const notedMonoMs = nowMs();
    keep(history, video, {
      kind: "chunk",
      track: isPicture ? "picture" : "sound",
      ...(isPicture ? { rung: frag.level } : {}),
      bytes: frag.stats.total,
      fetchMs: Math.max(0, Math.round(loading.end - loading.start)),
      ...(since === undefined ? {} : { madeWaitMs: Math.round(notedMonoMs - since) }),
    });
  });
  hls.on(Hls.Events.LEVEL_SWITCHED, (_event, { level }) => {
    keep(history, video, { kind: "switch", rung: level });
  });
}

/** video's history, begun by nowMs where it has none. */
function historyOf(video: HistoryVideo, nowMs: () => number): History {
  const kept = histories.get(video);
  if (kept !== undefined) {
    return kept;
  }
  const history: History = { moments: [], nowMs };
  histories.set(video, history);
  for (const kind of ["waiting", "playing"] as const) {
    video.addEventListener(kind, () => {
      keep(history, video, { kind });
    });
  }
  // The switch's why and estimate, as the player tells them as it switches (tellLoading), go with
  // the switch its LEVEL_SWITCHED kept just before.
  video.addEventListener(playerSwitchedQualityEvent, (event) => {
    const switched = qualitySwitchedOf(event);
    const last = history.moments.at(-1);
    if (switched === undefined || last?.kind !== "switch" || last.why !== undefined) {
      return;
    }
    history.moments[history.moments.length - 1] = {
      ...last,
      ...(switched.linkEstimateKbps === undefined
        ? {}
        : { linkKbps: Math.round(switched.linkEstimateKbps) }),
      why: firstCharacters(oneLine(switched.why ?? ""), historyWhyMost),
    };
  });
  return history;
}

/** Keeps moment as history's newest, with video's buffer ahead, and lets go of those past keeping. */
function keep(
  history: History,
  video: HistoryVideo,
  moment: Omit<KeptMoment, "notedMonoMs" | "aheadMs">,
): void {
  const notedMonoMs = history.nowMs();
  history.moments.push({ ...moment, notedMonoMs, aheadMs: aheadMsOf(video) });
  const firstKept = history.moments.findIndex(
    (each) => notedMonoMs - each.notedMonoMs <= historyKeptMs,
  );
  history.moments.splice(
    0,
    Math.max(firstKept < 0 ? 0 : firstKept, history.moments.length - historyMomentsMost),
  );
}

/**
 * How much video has loaded ahead of where it plays, in whole ms: loadedAheadSOf's, the player's
 * one measure of it, its edge rule with it (D780 §5); 0 for a video that says neither.
 */
function aheadMsOf(video: HistoryVideo): number {
  const { buffered, currentTime } = video;
  if (buffered === undefined || currentTime === undefined) {
    return 0;
  }
  return Math.round(loadedAheadSOf({ buffered, currentTime }) * 1000);
}

/**
 * video's history, oldest first, each moment with how long before now it was: its last ten minutes,
 * historyMomentsMost at most; empty for a video never played in chunks.
 */
export function playerHistoryOf(video: object): readonly PlayerMoment[] {
  const history = histories.get(video);
  if (history === undefined) {
    return [];
  }
  const nowMs = history.nowMs();
  return history.moments
    .filter((each) => nowMs - each.notedMonoMs <= historyKeptMs)
    .map(({ notedMonoMs, ...moment }) => ({
      ...moment,
      agoMs: Math.max(0, Math.round(nowMs - notedMonoMs)),
    }));
}
