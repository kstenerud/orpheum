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

/** The subtitle fetched on the remote, as the core offers it once fetched. */
const fetched = {
  assUrl: "/s/9.ass",
  vttUrl: "/s/9.vtt",
  language: "en",
  fetchedSubtitleId: 9,
  isDefault: false,
  isForced: false,
  isHearingImpaired: false,
};

describe("a subtitle fetched on a Chromecast's cast's remote (the owner, 2027-01-01)", () => {
  it("asks for the film again where it stands, and shows the subtitle the fetch chose", async () => {
    // Each playback asked for, by its cause; the core offers the fetched subtitle, chosen by the
    // fetch, only to the ask after it.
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
        const isAfterTheFetch = causes.length > 1;
        return Response.json({
          playbackId: 30 + causes.length,
          url: `https://core.example/media/7-${String(causes.length)}.m3u8`,
          resumePositionMs: 0,
          subtitles: isAfterTheFetch ? [fetched] : [],
          preferences: isAfterTheFetch ? { subtitleChoice: { fetchedSubtitleId: 9 } } : {},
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
    const lastPlayback = (): { playbackId?: unknown; picture?: unknown } | undefined =>
      sent
        .map((text) => JSON.parse(text) as { type: string; playback?: { playbackId?: unknown } })
        .filter((message) => message.type === "playback")
        .at(-1)?.playback;
    await vi.waitFor(() => {
      expect(lastPlayback()?.playbackId).toBe(31);
    });
    session?.onMessage(
      JSON.stringify({ type: "picture", fromDeviceId: 5, picture: { kind: "subtitleFetched" } }),
    );
    await vi.waitFor(() => {
      expect(started).toEqual(["/media/7-1.m3u8 at 30 s", "/media/7-2.m3u8 at 42 s"]);
    });
    expect(causes).toEqual(["castOver", "subtitleFetched"]);
    await vi.waitFor(() => {
      expect(lastPlayback()).toMatchObject({ playbackId: 32, picture: { subtitleKey: "f9" } });
    });
    stop();
  });
});
