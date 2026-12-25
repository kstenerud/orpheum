// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback } from "@orpheum/player";
import { createApi } from "@orpheum/sdk/client";
import type { PlaybackDecision } from "@orpheum/sdk/playback-request";
import type { OpenTogetherSocket } from "@orpheum/sdk/together";
import { describe, expect, it, vi } from "vitest";

import { CastDevice } from "./device.ts";

/** A Chromecast handed a cast of file 7, an episode: each film it named as it started it. */
function castOfAnEpisode(): {
  readonly named: PlaybackDecision[];
  readonly stop: () => void;
} {
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: (request) => {
      const path = new URL(request.url).pathname;
      if (request.method === "POST" && path.endsWith("/playback")) {
        return Promise.resolve(
          Response.json({
            delivery: "direct",
            url: "/media/7-1",
            notDirectReasons: [],
            mediaToken: "7-1",
            playbackId: 12,
            resumePositionMs: 0,
            titleName: "file 7",
            plays: { itemId: 7, kind: "episode" },
          }),
        );
      }
      return Promise.resolve(Response.json({}));
    },
  });
  const video = document.createElement("video");
  document.body.append(video);
  const sockets: Parameters<OpenTogetherSocket>[0][] = [];
  const named: PlaybackDecision[] = [];
  const device = new CastDevice({
    api,
    token: "token",
    reached: {
      fetch: () => Promise.reject(new Error("no film's bytes in this test")),
      openSocket: (listeners) => {
        sockets.push(listeners);
        return { send: () => undefined, close: () => undefined };
      },
      close: () => undefined,
    },
    video,
    note: () => undefined,
    onRefused: () => undefined,
    startsFilm: () => ({ destroy: () => undefined }) as unknown as ChunkedPlayback,
    nowMs: () => 0,
    onFilm: (decision) => {
      named.push(decision);
    },
  });
  const stop = device.start();
  const [live] = sockets;
  live?.onOpen();
  live?.onMessage(
    JSON.stringify({
      type: "receive",
      receive: {
        castId: 1,
        membershipCredential: "cast-1",
        fileId: 7,
        itemName: "file 7",
        fromDeviceId: 2,
        fromDeviceName: "Chrome on Mac",
      },
    }),
  );
  return { named, stop };
}

// The owner, 2026-12-25: the cast notification and the Google Home app name the film (D851 §3).
describe("a Chromecast naming each film it starts", () => {
  it("tells CAF's media session the film's start as the core decided it", async () => {
    const cast = castOfAnEpisode();
    await vi.waitFor(() => {
      expect(cast.named).toHaveLength(1);
    });
    expect(cast.named[0]).toMatchObject({ playbackId: 12, titleName: "file 7" });
    cast.stop();
  });
});
