// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback } from "@orpheum/player";
import { createApi } from "@orpheum/sdk/client";
import type { OpenTogetherSocket } from "@orpheum/sdk/together";
import { describe, expect, it, vi } from "vitest";

import { CastDevice } from "./device.ts";

/** The core's decision for file 7, playing on its ladder. */
const decision = {
  delivery: "direct",
  url: "/media/7-1",
  notDirectReasons: [],
  mediaToken: "7-1",
  resumePositionMs: 0,
  onLadder: { url: "/chunks/7-1/master.m3u8", startBitRateKbps: 1_896 },
};

/** The receive message handing cast castId of file 7. */
function receiveOf(castId: number): string {
  return JSON.stringify({
    type: "receive",
    receive: {
      castId,
      membershipCredential: `cast-${String(castId)}`,
      fileId: 7,
      itemName: "file 7",
      fromDeviceId: 2,
      fromDeviceName: "Chrome on Mac",
    },
  });
}

// A load is let go of once another starts, even of its own file: two overlapping loads of file 7
// leave one playback playing, not two with the first never stopped (the web audit, 2026-12-02).
describe("a Chromecast handed one film twice while it still asks for the first", () => {
  it("plays it once, the first load's playback never started", async () => {
    const answers: ((response: Response) => void)[] = [];
    const api = createApi({
      origin: "https://core.example",
      getToken: () => "token",
      fetch: (request) => {
        const path = new URL(request.url).pathname;
        if (request.method === "POST" && path.endsWith("/playback")) {
          return new Promise<Response>((resolve) => answers.push(resolve));
        }
        return Promise.resolve(Response.json({}));
      },
    });
    const video = document.createElement("video");
    document.body.append(video);
    const sockets: Parameters<OpenTogetherSocket>[0][] = [];
    const playing = new Set<number>();
    let started = 0;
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
      startsFilm: () => {
        started += 1;
        const each = started;
        playing.add(each);
        return { destroy: () => playing.delete(each) } as unknown as ChunkedPlayback;
      },
      nowMs: () => 0,
    });
    const stop = device.start();
    const [live] = sockets;
    live?.onOpen();
    live?.onMessage(receiveOf(1));
    live?.onMessage(receiveOf(2));
    await vi.waitFor(() => {
      expect(answers).toHaveLength(2);
    });
    for (const answer of answers) {
      answer(Response.json(decision));
    }
    // Both answers are in: whatever each load starts, it has started once the receiver is still.
    await vi.waitFor(() => {
      expect(started).toBeGreaterThan(0);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(started).toBe(1);
    expect(playing.size).toBe(1);
    stop();
    document.body.replaceChildren();
  });
});
