// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback } from "@orpheum/player";
import { createApi } from "@orpheum/sdk/client";
import { type OpenTogetherSocket, noRight, startingTuning } from "@orpheum/sdk/together";
import { describe, expect, it, vi } from "vitest";

import { CastDevice } from "./device.ts";

/** A cast of film 7 handed on the live connection, as the core sends it. */
const receiveFilm7 = JSON.stringify({
  type: "receive",
  receive: {
    castId: 1,
    membershipCredential: "cast-1",
    fileId: 7,
    itemName: "film 7",
    positionMs: 30_000,
    fromDeviceId: 2,
    fromDeviceName: "Chrome on Mac",
  },
});

/** One of the ladder's sounds, as the core names it. */
const ladderSound = {
  audioTrackIndex: 0,
  isOriginal: false,
  isBoosted: false,
  carriedGainDb: 0,
  levelling: { isMeasured: false, gainDb: 0 },
};

describe("a Chromecast's dynamic range, chosen on its cast's remote (D598 §3)", () => {
  it("says the range it plays at, and asks for its film again where it plays at the range chosen", async () => {
    // Each playback asked for, by its cause; the core answers at the range kept for the device,
    // full at first, night once the sender has kept it.
    const causes: string[] = [];
    const api = createApi({
      origin: "https://core.example",
      getToken: () => "token",
      fetch: async (request) => {
        if (!new URL(request.url).pathname.endsWith("/playback")) {
          return Response.json({});
        }
        const body = (await request.json()) as { cause: string };
        causes.push(body.cause);
        return Response.json({
          playbackId: 30 + causes.length,
          url: `https://core.example/media/7-${String(causes.length)}.m3u8`,
          resumePositionMs: 0,
          audioTracks: [{ audioTrackIndex: 0, streamId: 2, language: "en", kind: "plain" }],
          startingAudioStreamId: 2,
          tracks: { sounds: [ladderSound], fileSounds: [] },
          preferences: { soundRangeMode: causes.length === 1 ? "full" : "night" },
        });
      },
    });
    const video = document.createElement("video");
    Object.defineProperty(video, "currentTime", { get: () => 42, set: () => undefined });
    document.body.append(video);
    const sockets: Parameters<OpenTogetherSocket>[0][] = [];
    const sent: string[] = [];
    const started: string[] = [];
    const device = new CastDevice({
      api,
      token: "token",
      reached: {
        fetch: () => Promise.reject(new Error("no film's bytes in this test")),
        openSocket: (listeners) => {
          sockets.push(listeners);
          return { send: (text: string) => sent.push(text), close: () => undefined };
        },
        close: () => undefined,
      },
      video,
      note: () => undefined,
      onRefused: () => undefined,
      startsFilm: (_video, url, options) => {
        started.push(`${new URL(url).pathname} at ${String(options.startPositionSeconds)} s`);
        return {
          destroy: () => undefined,
          canSwitchSoundInPlace: true,
          setAudioRendition: () => undefined,
        } as unknown as ChunkedPlayback;
      },
    });
    const stop = device.start();
    sockets[0]?.onOpen();
    sockets[0]?.onMessage(receiveFilm7);
    await vi.waitFor(() => {
      expect(started).toEqual(["/media/7-1.m3u8 at 30 s"]);
    });
    const session = sockets[1];
    session?.onOpen();
    session?.onMessage(
      JSON.stringify({
        type: "welcome",
        rights: noRight,
        tuning: startingTuning,
        seq: 1,
        sessionId: 1,
        memberId: 2,
        deviceId: 12,
        group: { state: "playing", positionMs: 30_000, rate: 1, fileId: 7 },
        roster: [{ id: 2, name: "Karl", devices: [{ id: 12, role: "video", isLeader: true }] }],
      }),
    );
    const said = (): unknown =>
      sent
        .map((text) => JSON.parse(text) as { type: string; playback?: { sound?: unknown } })
        .filter((message) => message.type === "playback")
        .at(-1)?.playback?.sound;
    await vi.waitFor(() => {
      expect(said()).toMatchObject({ soundRangeMode: "full" });
    });
    // Its playback too, for its remote's problem report to name (proposals-2026-12-02 E6).
    const lastPlayback = (): unknown =>
      sent
        .map((text) => JSON.parse(text) as { type: string; playback?: { playbackId?: unknown } })
        .filter((message) => message.type === "playback")
        .at(-1)?.playback?.playbackId;
    expect(lastPlayback()).toBe(31);
    session?.onMessage(
      JSON.stringify({
        type: "sound",
        fromDeviceId: 5,
        sound: { kind: "soundRangeMode", mode: "night" },
      }),
    );
    await vi.waitFor(() => {
      expect(started).toEqual(["/media/7-1.m3u8 at 30 s", "/media/7-2.m3u8 at 42 s"]);
    });
    expect(causes).toEqual(["castOver", "soundRangeModeChosen"]);
    stop();
  });
});
