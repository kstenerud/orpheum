// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback, PlaybackFailed } from "@orpheum/player";
import { createApi } from "@orpheum/sdk/client";
import { ApiProblem, sendFailuresTo } from "@orpheum/sdk/problem";
import type { OpenTogetherSocket } from "@orpheum/sdk/together";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CastDevice } from "./device.ts";

/** Each failure the device reported, as the core's log is sent it (D590 §4), and the console's lead. */
const reported: { text: string; level: string; facts: unknown }[] = [];
const leads: unknown[] = [];

beforeEach(() => {
  sendFailuresTo((text, level, facts) => {
    if (level === "failure") {
      reported.push({ text, level, facts });
    }
  });
  vi.spyOn(console, "error").mockImplementation((lead: unknown) => {
    leads.push(lead);
  });
});

afterEach(() => {
  sendFailuresTo(() => undefined);
  vi.restoreAllMocks();
  reported.length = 0;
  leads.length = 0;
  document.body.replaceChildren();
});

/**
 * A Chromecast handed a cast of file 7, whose player starts as startsFilm does: the device's notes,
 * and the stop of its connection.
 */
function castOfFile7(startsFilm: (onFailed: PlaybackFailed) => ChunkedPlayback): {
  readonly notes: string[];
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
          }),
        );
      }
      return Promise.resolve(Response.json({}));
    },
  });
  const video = document.createElement("video");
  document.body.append(video);
  const sockets: Parameters<OpenTogetherSocket>[0][] = [];
  const notes: string[] = [];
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
    note: (line) => {
      notes.push(line);
    },
    onRefused: () => undefined,
    startsFilm: (_video, _url, options) => startsFilm(options.onFailed),
    nowMs: () => 0,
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
  return { notes, stop };
}

// A Chromecast has no console anyone reads: its failures go to the core's log (D590 §4).
describe("a Chromecast's failures", () => {
  it("reports its player's fatal failure with its code, what failed, its file and its playback, and notes what failed", async () => {
    let failed: PlaybackFailed | undefined;
    const cast = castOfFile7((onFailed) => {
      failed = onFailed;
      return { destroy: () => undefined } as unknown as ChunkedPlayback;
    });
    await vi.waitFor(() => {
      expect(failed).toBeDefined();
    });
    failed?.("decode", "the video decoder");
    expect(leads).toContain("Orpheum: the player failed");
    expect(reported).toHaveLength(1);
    expect(reported[0]?.text).toContain("the player failed: decode");
    expect(reported[0]?.facts).toMatchObject({
      code: "decode",
      whatFailed: "the video decoder",
      fileId: 7,
      playbackId: 12,
    });
    expect(cast.notes).toContain("failed: decode (the video decoder)");
    cast.stop();
  });

  it("reports a file it could not start, with the file's number", async () => {
    const cause = new Error("no player on this engine");
    const cast = castOfFile7(() => {
      throw cause;
    });
    await vi.waitFor(() => {
      expect(reported).toHaveLength(1);
    });
    expect(leads).toContain("Orpheum: could not start file 7");
    expect(reported[0]?.text).toContain("no player on this engine");
    expect(cast.notes.some((line) => line.startsWith("could not start file 7: "))).toBe(true);
    cast.stop();
  });

  it("notes a file it could not start with the server's code, and a thrown non-error as its value", async () => {
    const cast = castOfFile7(() => {
      throw new ApiProblem({ code: "notFound", message: "no such film" });
    });
    await vi.waitFor(() => {
      expect(cast.notes).toContain("could not start file 7: notFound: no such film");
    });
    cast.stop();
    const odd = castOfFile7(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- what a page may be thrown at
      throw "odd";
    });
    await vi.waitFor(() => {
      expect(odd.notes).toContain("could not start file 7: odd");
    });
    odd.stop();
  });
});
