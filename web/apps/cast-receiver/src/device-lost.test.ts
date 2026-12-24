// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback } from "@orpheum/player";
import { castSilentAfterMs } from "@orpheum/sdk/cast-state";
import { createApi } from "@orpheum/sdk/client";
import { type OpenTogetherSocket, noRight, startingTuning } from "@orpheum/sdk/together";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CastDevice } from "./device.ts";

/** A cast of film 7 handed on the live connection, as the core sends it. */
const receiveFilm7 = JSON.stringify({
  type: "receive",
  receive: {
    castId: 1,
    membershipCredential: "cast-1",
    fileId: 7,
    positionMs: 60_000,
    itemName: "film 7",
    fromDeviceId: 2,
    fromDeviceName: "Chrome on Mac",
  },
});

/** The cast's session welcoming the receiver as its leader. */
const welcome = JSON.stringify({
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 1,
  sessionId: 1,
  memberId: 2,
  deviceId: 12,
  group: { state: "playing", positionMs: 60_000, rate: 1, fileId: 7 },
  roster: [{ id: 2, name: "Karl", devices: [{ id: 12, role: "video", isLeader: true }] }],
});

/**
 * A Chromecast playing the cast of film 7, welcomed in the cast's session: each leave it told the
 * core, as "token reason", how many films' players it started and took off, and its sockets (its live
 * connection's, then each of the cast's session's).
 */
async function playingFilm7(): Promise<{
  readonly left: string[];
  readonly destroyed: { started: number; count: number };
  readonly sockets: Parameters<OpenTogetherSocket>[0][];
}> {
  const left: string[] = [];
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: (request) => {
      const url = new URL(request.url);
      if (request.method === "DELETE") {
        left.push(
          `${url.pathname.split("/").at(-1) ?? ""} ${url.searchParams.get("reason") ?? ""}`,
        );
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(
        url.pathname.endsWith("/playback")
          ? Response.json({ url: "https://core.example/media/7.m3u8", mediaToken: "media-7" })
          : Response.json({}),
      );
    },
  });
  const video = document.createElement("video");
  Object.defineProperty(video, "readyState", { value: 4 });
  Object.defineProperty(video, "currentTime", { get: () => 90, set: () => undefined });
  document.body.append(video);
  const sockets: Parameters<OpenTogetherSocket>[0][] = [];
  const destroyed = { started: 0, count: 0 };
  new CastDevice({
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
    startsFilm: () => {
      destroyed.started += 1;
      return {
        destroy: () => {
          destroyed.count += 1;
        },
        canSwitchSoundInPlace: true,
        estimateKbps: () => undefined,
        setAudioRendition: () => undefined,
      } as unknown as ChunkedPlayback;
    },
  }).start();
  sockets[0]?.onOpen();
  sockets[0]?.onMessage(receiveFilm7);
  await vi.waitFor(() => {
    expect(destroyed.started).toBe(1);
  });
  // Welcomed under the test's fake timeouts, which time what it hears.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  sockets[1]?.onOpen();
  sockets[1]?.onMessage(welcome);
  return { left, destroyed, sockets };
}

/** A ping's answer, the least the core says on the cast's session. */
const pong = JSON.stringify({ type: "pong", tMono: 1000 });

describe("a Chromecast whose cast's session's connection is lost (D823 §1)", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  // A beta tester, 2026-12-24: the core ended the cast after the TV's silence, which the TV never
  // heard, and its film's last frame and subtitle stayed on the TV indefinitely. The core counts its
  // 20 s from the receiver's last word, so the receiver counts from the last it heard, its
  // connection's drop not yet noticed by its pings.
  it("takes its film off once nothing has been heard on its cast's session for as long as the core ends a cast after, its drop unnoticed, and not before", async () => {
    const receiver = await playingFilm7();
    vi.advanceTimersByTime(castSilentAfterMs - 1);
    expect(receiver.destroyed.count).toBe(0);
    vi.advanceTimersByTime(1);
    expect(receiver.destroyed.count).toBe(1);
    vi.useRealTimers();
    await vi.waitFor(() => {
      expect(receiver.left).toEqual(["media-7 left"]);
    });
  });

  it("times that span again from each message it hears", async () => {
    const receiver = await playingFilm7();
    vi.advanceTimersByTime(castSilentAfterMs - 1);
    receiver.sockets[1]?.onMessage(pong);
    vi.advanceTimersByTime(castSilentAfterMs - 1);
    expect(receiver.destroyed.count).toBe(0);
    vi.advanceTimersByTime(1);
    expect(receiver.destroyed.count).toBe(1);
  });

  it("keeps its film where the connection comes back within that span", async () => {
    const receiver = await playingFilm7();
    receiver.sockets[1]?.onClose(1006, "");
    vi.advanceTimersByTime(castSilentAfterMs / 2);
    const back = receiver.sockets.at(-1);
    expect(back).not.toBe(receiver.sockets[1]); // connecting again
    back?.onOpen();
    back?.onMessage(welcome);
    vi.advanceTimersByTime(castSilentAfterMs - 1);
    expect(receiver.destroyed.count).toBe(0);
    expect(receiver.left).toEqual([]);
  });
});
