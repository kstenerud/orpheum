// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { PlaybackDecision } from "@orpheum/sdk/playback-request";
import { sendFailuresTo, type SentLevel } from "@orpheum/sdk/problem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { holdMediaSession } from "./caf.ts";

/** Each line sent to the core's log, and its level. */
const sent: [string, SentLevel][] = [];

beforeEach(() => {
  sendFailuresTo((text, level) => sent.push([text, level]));
  vi.spyOn(console, "debug").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sendFailuresTo(() => undefined);
  sent.length = 0;
});

/** CAF's player manager as a test sees it: what the receiver gave it, and its interceptors. */
interface FakePlayer {
  element: HTMLVideoElement | undefined;
  commands: number;
  /** Whether CAF answers a load by failing. */
  isLoadFailing: boolean;
  readonly loads: Record<string, unknown>[];
  readonly interceptors: Map<string, (data: unknown) => unknown>;
}

/** CAF's metadata of a film, as a test's CAF has it. */
class Movie {
  title = "";
}

/** CAF's metadata of an episode, as a test's CAF has it. */
class TvShow {
  title = "";
}

/** A CAF with a player manager, stubbed as the page's global `cast`. */
function stubCaf(): FakePlayer {
  const player: FakePlayer = {
    element: undefined,
    commands: 0,
    isLoadFailing: false,
    loads: [],
    interceptors: new Map(),
  };
  const manager = {
    setMediaElement: (element: HTMLVideoElement) => {
      player.element = element;
    },
    setSupportedMediaCommands: (commands: number) => {
      player.commands = commands;
    },
    setMessageInterceptor: (type: string, interceptor: (data: unknown) => unknown) => {
      // As a Chromecast's CAF does: these are no message types its interceptors take.
      if (type === "QUEUE_NEXT" || type === "QUEUE_PREV") {
        throw new Error(`Unknown message type - ${type}`);
      }
      player.interceptors.set(type, interceptor);
    },
    addEventListener: () => undefined,
    sendLocalMediaRequest: (load: Record<string, unknown>) => {
      player.loads.push(load);
      return player.isLoadFailing ? Promise.reject(new Error("LOAD_FAILED")) : Promise.resolve();
    },
  };
  // CAF's own names, which are not this tree's camelCase.
  const messages = Object.fromEntries<unknown>([
    ["LoadRequestData", Object],
    ["MediaInformation", Object],
    ["MovieMediaMetadata", Movie],
    ["TvShowMediaMetadata", TvShow],
    [
      "Command",
      Object.fromEntries([
        ["PAUSE", 1],
        ["SEEK", 2],
        ["STREAM_VOLUME", 4],
        ["QUEUE_NEXT", 64],
        ["QUEUE_PREV", 128],
      ]),
    ],
    [
      "MessageType",
      Object.fromEntries([
        ["LOAD", "LOAD"],
        ["STOP", "STOP"],
        ["PLAY", "PLAY"],
        ["PAUSE", "PAUSE"],
        ["SEEK", "SEEK"],
        ["QUEUE_UPDATE", "QUEUE_UPDATE"],
        ["QUEUE_NEXT", "QUEUE_NEXT"],
        ["QUEUE_PREV", "QUEUE_PREV"],
      ]),
    ],
    ["StreamType", Object.fromEntries([["BUFFERED", "BUFFERED"]])],
  ]);
  const framework = Object.fromEntries<unknown>([
    ["CastReceiverContext", { getInstance: () => ({ getPlayerManager: () => manager }) }],
    ["messages", messages],
    [
      "events",
      Object.fromEntries([["EventType", Object.fromEntries([["PLAYER_LOAD_COMPLETE", "LOADED"]])]]),
    ],
  ]);
  vi.stubGlobal("cast", { framework });
  return player;
}

/** A video whose film has loaded to 1800 s long, at 420 s. */
function filmLoaded(video: HTMLVideoElement): void {
  Object.defineProperty(video, "duration", { configurable: true, value: 1800 });
  Object.defineProperty(video, "currentTime", { configurable: true, writable: true, value: 420 });
  video.dispatchEvent(new Event("loadedmetadata"));
}

/** An episode's start as the core decided it, its season 2's fifth. */
const episode = {
  playbackId: 12,
  titleName: "file 7",
  plays: {
    itemId: 7,
    kind: "episode",
    episode: { episodeNumber: 5, seasonNumber: 2, seriesId: 3, seriesName: "series 3" },
  },
} as unknown as PlaybackDecision;

describe("CAF's media session over the receiver's video", () => {
  it("tells CAF each film as it loads, at the video's position, playing nothing into it", () => {
    const player = stubCaf();
    const video = document.createElement("video");
    holdMediaSession(
      video,
      () => undefined,
      () => undefined,
    );
    filmLoaded(video);
    expect(player.loads).toHaveLength(1);
    expect(player.loads[0]?.["currentTime"]).toBe(420);
    expect(player.loads[0]?.["autoplay"]).toBe(false);
    expect(player.element).not.toBe(video); // the video with CAF's loading kept off it
    expect(player.element?.currentTime).toBe(420);
  });

  it("offers the remote pause and seek, and refuses anyone else's load", () => {
    const player = stubCaf();
    const video = document.createElement("video");
    holdMediaSession(
      video,
      () => undefined,
      () => undefined,
    );
    filmLoaded(video);
    expect(player.commands).toBe(1 | 2);
    const intercepted = player.interceptors.get("LOAD");
    expect(intercepted?.(player.loads[0])).toBe(player.loads[0]);
    expect(intercepted?.({ media: { contentId: "https://elsewhere.test/film.mp4" } })).toBeNull();
  });

  // The owner, 2026-12-25: a beta tester's cast notification's Stop did nothing (D851 §2).
  it("hands a stop to the cast's ending, CAF itself unloading nothing", () => {
    const player = stubCaf();
    const video = document.createElement("video");
    let stops = 0;
    holdMediaSession(
      video,
      () => undefined,
      () => {
        stops += 1;
      },
    );
    expect(player.interceptors.get("STOP")?.({})).toBeNull();
    expect(stops).toBe(1);
    expect(sent).toContainEqual([
      "the Cast platform's Stop reached CAF's media session (D851 §2)",
      "info",
    ]);
  });

  // The owner, 2026-12-25: the cast notification and the Google Home app name the film (D851 §3).
  // The owner, 2026-12-25: the notification's second line was the stream's address (D855).
  it("names an episode by its series, season and number, and a film by its name, its year or nothing under it", () => {
    const player = stubCaf();
    const video = document.createElement("video");
    const { names } = holdMediaSession(
      video,
      () => undefined,
      () => undefined,
    );
    names(episode);
    filmLoaded(video);
    names({ ...episode, playbackId: 13, titleYear: 1927, plays: { itemId: 8, kind: "film" } });
    filmLoaded(video);
    names({ ...episode, playbackId: 14, plays: { itemId: 9, kind: "film" } });
    filmLoaded(video);
    const [episodeLoad, filmLoad, noYearLoad] = player.loads.map(
      (load) => Reflect.get(load, "media") as object,
    );
    expect(Reflect.get(episodeLoad ?? {}, "metadata")).toEqual({
      title: "file 7",
      subtitle: "series 3",
      seriesTitle: "series 3",
      season: 2,
      episode: 5,
    });
    expect(Reflect.get(episodeLoad ?? {}, "metadata")).toBeInstanceOf(TvShow);
    expect(Reflect.get(filmLoad ?? {}, "metadata")).toEqual({ title: "file 7", subtitle: "1927" });
    expect(Reflect.get(noYearLoad ?? {}, "metadata")).toEqual({ title: "file 7", subtitle: "" });
    expect(Reflect.get(filmLoad ?? {}, "metadata")).toBeInstanceOf(Movie);
  });

  // The owner, 2026-12-25: enough logging to diagnose a tester's Chromecast.
  it("tells the core's log each playback it holds, once, and each remote command the first time", async () => {
    const player = stubCaf();
    const video = document.createElement("video");
    const notes: string[] = [];
    holdMediaSession(
      video,
      (line) => notes.push(line),
      () => undefined,
    ).names(episode);
    filmLoaded(video);
    filmLoaded(video);
    for (const command of ["PAUSE", "PLAY", "PAUSE"]) {
      player.interceptors.get(command)?.({ requestId: 1 });
    }
    await vi.waitFor(() => {
      expect(sent).toContainEqual([
        "CAF's media session holds playback 12, named, episode",
        "info",
      ]);
    });
    expect(sent.map(([text]) => text)).toEqual([
      "the TV's remote reached CAF's media session: PAUSE, its first this page load",
      "the TV's remote reached CAF's media session: PLAY, its first this page load",
      "CAF's media session holds playback 12, named, episode",
    ]);
    expect(notes).toEqual(["the remote: PAUSE", "the remote: PLAY", "the remote: PAUSE"]);
  });

  it("reports a load CAF failed, which leaves the TV's remote working nothing", async () => {
    const player = stubCaf();
    player.isLoadFailing = true;
    const reports: unknown[] = [];
    sendFailuresTo((_text, level, facts) => {
      if (level === "failure") {
        reports.push(facts);
      }
    });
    const video = document.createElement("video");
    holdMediaSession(
      video,
      () => undefined,
      () => undefined,
    ).names({ ...episode, playbackId: 14 });
    filmLoaded(video);
    await vi.waitFor(() => {
      expect(reports).toHaveLength(1);
    });
    expect(reports[0]).toMatchObject({
      playbackId: 14,
      whatFailed: "CAF's media session's load: the TV's remote works nothing",
    });
  });

  // The owner, 2026-12-25: Android's cast controls had no next and previous over a series.
  it("offers ⏭ and ⏮ only where the cast can move that way, each making its move", () => {
    const player = stubCaf();
    const made: string[] = [];
    const { moves } = holdMediaSession(
      document.createElement("video"),
      () => undefined,
      () => undefined,
    );
    expect(player.commands).toBe(1 | 2);
    moves({ next: () => made.push("next"), previous: () => made.push("previous") });
    expect(player.commands).toBe(1 | 2 | 64 | 128);
    const update = player.interceptors.get("QUEUE_UPDATE");
    expect(update?.({ type: "QUEUE_UPDATE", jump: 1 })).toBeNull();
    expect(update?.({ type: "QUEUE_UPDATE", jump: -1 })).toBeNull();
    expect(made).toEqual(["next", "previous"]);
    moves({ next: () => made.push("next again") });
    expect(player.commands).toBe(1 | 2 | 64);
    update?.({ type: "QUEUE_UPDATE", jump: -1 });
    moves({});
    expect(player.commands).toBe(1 | 2);
    update?.({ type: "QUEUE_UPDATE", jump: 1 });
    expect(made).toEqual(["next", "previous"]);
  });

  it("lets a queue update that jumps nowhere through to CAF", () => {
    const player = stubCaf();
    holdMediaSession(
      document.createElement("video"),
      () => undefined,
      () => undefined,
    );
    const request = { type: "QUEUE_UPDATE", items: [] };
    expect(player.interceptors.get("QUEUE_UPDATE")?.(request)).toBe(request);
  });

  it("does nothing off a Cast device", () => {
    const video = document.createElement("video");
    expect(() => {
      holdMediaSession(
        video,
        () => undefined,
        () => undefined,
      );
    }).not.toThrow();
  });
});
