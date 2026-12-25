// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import { holdMediaSession } from "./caf.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** CAF's player manager as a test sees it: what the receiver gave it, and its interceptors. */
interface FakePlayer {
  element: HTMLVideoElement | undefined;
  commands: number;
  readonly loads: Record<string, unknown>[];
  readonly interceptors: Map<string, (data: unknown) => unknown>;
}

/** A CAF with a player manager, stubbed as the page's global `cast`. */
function stubCaf(): FakePlayer {
  const player: FakePlayer = {
    element: undefined,
    commands: 0,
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
      player.interceptors.set(type, interceptor);
    },
    addEventListener: () => undefined,
    sendLocalMediaRequest: (load: Record<string, unknown>) => {
      player.loads.push(load);
      return Promise.resolve();
    },
  };
  // CAF's own names, which are not this tree's camelCase.
  const messages = Object.fromEntries<unknown>([
    ["LoadRequestData", Object],
    ["MediaInformation", Object],
    [
      "Command",
      Object.fromEntries([
        ["PAUSE", 1],
        ["SEEK", 2],
        ["STREAM_VOLUME", 4],
      ]),
    ],
    [
      "MessageType",
      Object.fromEntries([
        ["LOAD", "LOAD"],
        ["STOP", "STOP"],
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
