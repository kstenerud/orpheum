// SPDX-License-Identifier: MPL-2.0

/**
 * Stand-ins for following a group in tests: a video element and a session's connection, as a test
 * sets and reads them. Not exported by the package (`exports` in package.json).
 */

import type { MediaFault, MediaRanges } from "./media-element.ts";
import type { PageTransition } from "./shown-page.ts";
import {
  type GroupView,
  noRight,
  type PlaybackReport,
  startingTuning,
  type SyncTuning,
} from "./together.ts";
import { followGroup as followGroupForGood } from "./together-follow-group.ts";
import type {
  GroupCommand,
  PlayerNote,
  PlayerState,
  TogetherConnection,
  TogetherSnapshot,
} from "./together-connection.ts";

/** The undoings of the followers tests started, which stopEveryFollower ends. */
const followers = new Set<() => void>();

/**
 * followGroup, its follower ended by stopEveryFollower: a test's follower left running marks the tab
 * as following a group (following-a-group.ts) for the files that share its worker after it (the fast
 * project's isolate: false), whose leader then read as a follower.
 */
export function followGroup(...given: Parameters<typeof followGroupForGood>): () => void {
  const stop = followGroupForGood(...given);
  const undo = (): void => {
    followers.delete(undo);
    stop();
  };
  followers.add(undo);
  return undo;
}

/** Ends every follower a test started through followGroup: each file's afterEach. */
export function stopEveryFollower(): void {
  for (const stop of [...followers]) {
    stop();
  }
}

/** A stand-in document: shown until a test hides it, telling its listeners as it does. */
export class FakePage {
  visibilityState: "hidden" | "visible" = "visible";
  readonly #listeners = new Set<() => void>();

  addEventListener(_type: "visibilitychange", listener: () => void): void {
    this.#listeners.add(listener);
  }

  removeEventListener(_type: "visibilitychange", listener: () => void): void {
    this.#listeners.delete(listener);
  }

  hide(): void {
    this.show("hidden");
  }

  show(state: "hidden" | "visible" = "visible"): void {
    this.visibilityState = state;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

/** A stand-in window: left and shown again as a test says, telling its listeners as it is. */
export class FakeLeftPage {
  readonly #listeners = new Map<string, Set<(event: PageTransition) => void>>();

  addEventListener(type: "pagehide" | "pageshow", listener: (event: PageTransition) => void): void {
    const listeners = this.#listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.#listeners.set(type, listeners);
  }

  removeEventListener(
    type: "pagehide" | "pageshow",
    listener: (event: PageTransition) => void,
  ): void {
    this.#listeners.get(type)?.delete(listener);
  }

  /** The page is left, kept in the back/forward cache when persisted. */
  leave(isPersisted = true): void {
    this.#tell("pagehide", isPersisted);
  }

  /** The page is shown: back from the back/forward cache when persisted, else loaded. */
  show(isPersisted = true): void {
    this.#tell("pageshow", isPersisted);
  }

  #tell(type: "pagehide" | "pageshow", isPersisted: boolean): void {
    for (const listener of [...(this.#listeners.get(type) ?? [])]) {
      listener({ persisted: isPersisted });
    }
  }
}

/** A stand-in video element: its position, play state and events, as a test sets them. */
export class FakeMedia {
  currentTime = 0;
  playbackRate = 1;
  /* eslint-disable @typescript-eslint/naming-convention -- HTMLMediaElement's own names, which this stands in for */
  muted = false;
  autoplay = false;
  preservesPitch = true;
  volume = 1;
  paused = true;
  ended = false;
  seeking = false;
  /* eslint-enable @typescript-eslint/naming-convention -- the fake's own names follow */
  readyState = 4;
  networkState = 2; // NETWORK_LOADING
  /** Its load's failure: none, unless a test says so. */
  error: MediaFault | null = null;
  duration = 7200;
  /** What is loaded, as [start, end] in seconds: all of it unless a test says otherwise. */
  loaded: [number, number][] = [[0, 7200]];
  /** Each event's listeners, in the order they were added, as an element keeps them. */
  readonly listeners: Map<string, ((event: Event) => void)[]> = new Map();

  get buffered(): MediaRanges {
    const { loaded } = this;
    return {
      length: loaded.length,
      start: (index) => loaded[index]?.[0] ?? 0,
      end: (index) => loaded[index]?.[1] ?? 0,
    };
  }

  play(): Promise<void> {
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
  }

  addEventListener(type: string, listener: (event: Event) => void): void {
    const listeners = this.listeners.get(type) ?? [];
    if (!listeners.includes(listener)) {
      this.listeners.set(type, [...listeners, listener]);
    }
  }

  removeEventListener(type: string, listener: (event: Event) => void): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((each) => each !== listener),
    );
  }

  /** The browser firing an event at the element. */
  fire(type: string, event: Event = new Event(type)): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }

  /** The events fired at the element by its page, by type. */
  readonly dispatched: string[] = [];

  dispatchEvent(event: Event): boolean {
    this.dispatched.push(event.type);
    this.fire(event.type, event);
    return true;
  }
}

/** What a stand-in connection was given: the commands, reports, playbacks and notes, in order. */
interface Given {
  readonly commands: GroupCommand[];
  readonly reports: PlayerState[];
  /** Each playback it was told, as read when it was told it (reportPlayback). */
  readonly playbacks: PlaybackReport[];
  readonly notes: PlayerNote[];
}

/**
 * The snapshot a stand-in connection starts with: welcomed as device 1, a video in its roster as a
 * welcome names it, its group as given.
 */
function snapshotOf(group: GroupView, tuning: SyncTuning, minimumRttMs?: number): TogetherSnapshot {
  return {
    status: "connected",
    memberId: 1,
    deviceId: 1,
    isHost: false,
    rights: noRight,
    group,
    groupReceivedMonoMs: 0,
    groupPlacedByRttMs: undefined,
    tracks: [],
    roster: [
      {
        id: 1,
        name: "viewer",
        joinOrder: 0,
        isHost: false,
        devices: [
          {
            id: 1,
            role: "video",
            isBuffering: false,
            cannotKeepUp: undefined,
            status: "watching",
            isLeader: false,
          },
        ],
      },
    ],
    endReason: undefined,
    minimumRttMs,
    lastRejectionCode: undefined,
    answersHeard: 0,
    tuning,
  };
}

/** A stand-in connection's reporting: each state and playback it is told to say, kept in given. */
function keptReports(
  given: Given,
): Pick<TogetherConnection, "setPlayer" | "reportState" | "setPlayback" | "reportPlayback"> {
  let readPlayer: (() => PlayerState) | undefined;
  let readPlayback: (() => PlaybackReport | undefined) | undefined;
  return {
    setPlayer: (read) => {
      readPlayer = read;
    },
    reportState: () => {
      const state = readPlayer?.();
      if (state !== undefined) {
        given.reports.push(state);
      }
    },
    setPlayback: (read) => {
      readPlayback = read;
    },
    reportPlayback: () => {
      const playback = readPlayback?.();
      if (playback !== undefined) {
        given.playbacks.push(playback);
      }
    },
  };
}

/** A stand-in connection whose group a test sets, keeping the commands and reports it is given. */
export function fakeConnection(
  group: GroupView,
  tuning: SyncTuning = startingTuning,
  minimumRttMs?: number,
): Given & {
  connection: TogetherConnection;
  setGroup: (next: GroupView, receivedMonoMs: number, placedByRttMs?: number) => void;
  /** The connection changing with no answer to a command, as a pong or a roster does. */
  heardNoAnswer: () => void;
} {
  let snapshot = snapshotOf(group, tuning, minimumRttMs);
  let listener = (): void => undefined;
  const given: Given = { commands: [], reports: [], playbacks: [], notes: [] };
  return {
    ...given,
    setGroup: (next, receivedMonoMs, placedByRttMs) => {
      snapshot = {
        ...snapshot,
        group: next,
        groupReceivedMonoMs: receivedMonoMs,
        groupPlacedByRttMs: placedByRttMs,
        groupSeq: (snapshot.groupSeq ?? 0) + 1,
        answersHeard: snapshot.answersHeard + 1,
      };
      listener();
    },
    heardNoAnswer: () => {
      listener();
    },
    connection: {
      snapshot: () => snapshot,
      subscribe: (heard) => {
        listener = heard;
        return () => undefined;
      },
      ...keptReports(given),
      command: (command) => {
        given.commands.push(command);
        return true;
      },
      note: (note) => {
        given.notes.push(note);
      },
      open: () => undefined,
      close: () => undefined,
    },
  };
}

export const paused: GroupView = {
  state: "paused",
  positionMs: 60_000,
  rate: 1,
  fileId: 5,
  event: undefined,
  seekedFromMs: 0,
  byMemberId: undefined,
  isHeldPlaying: false,
};
