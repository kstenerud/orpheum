// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback } from "@orpheum/player";
import { createApi } from "@orpheum/sdk/client";
import type { OpenTogetherSocket } from "@orpheum/sdk/together";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CastDevice } from "./device.ts";

/** A cast of film 7 handed on the live connection, as the core sends it, from 60 s in. */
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

/** The core's refusal of a socket's hello for its version, ending the connection (D675 §8). */
const refusedForVersion = JSON.stringify({
  type: "error",
  error: { code: "versionMismatch", message: "m" },
  endsConnection: true,
});

/** A video holding its film's media at positionMs, playing. */
function videoAt(positionMs: number): HTMLVideoElement {
  const video = document.createElement("video");
  Object.defineProperty(video, "readyState", { value: 4 });
  Object.defineProperty(video, "paused", { value: false });
  Object.defineProperty(video, "currentTime", {
    get: () => positionMs / 1000,
    set: () => undefined,
  });
  return video;
}

/**
 * A receiver taking the cast of film 7 on video, which ends its cast for its version as it is told
 * it was refused so (guest.ts's way); what it asked the core, in order, each report's answer held
 * until the test lets it go, and the refusals it was told.
 */
function receivingFilm7(video: HTMLVideoElement): {
  readonly device: CastDevice;
  readonly asked: string[];
  readonly answerReports: () => void;
  readonly sockets: Parameters<OpenTogetherSocket>[0][];
  readonly refusals: (string | undefined)[];
  readonly ended: () => boolean;
} {
  const asked: string[] = [];
  let heldReports: (() => void)[] = [];
  let isEnded = false;
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      const body = await request.text();
      if (path.endsWith("/report")) {
        const { positionMs } = JSON.parse(body) as { readonly positionMs: number };
        asked.push(`report ${String(positionMs)}`);
        await new Promise<void>((resolve) => heldReports.push(resolve));
        asked.push("report answered");
        return Response.json({});
      }
      if (path.endsWith("/playback")) {
        return Response.json({
          url: "https://core.example/media/7.m3u8",
          resumePositionMs: 0,
          mediaToken: "media-7",
        });
      }
      if (path.endsWith("/end")) {
        asked.push(`${request.method} ${path} ${body}`);
        return Response.json({ positionMs: 90_000, isPlaying: true });
      }
      return Response.json({});
    },
  });
  document.body.append(video);
  const sockets: Parameters<OpenTogetherSocket>[0][] = [];
  const refusals: (string | undefined)[] = [];
  const device: CastDevice = new CastDevice({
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
    onRefused: (reason) => {
      refusals.push(reason);
      if (reason === "versionMismatch" && refusals.length === 1) {
        void device.endAtCore("receiverRefusedForVersion").then(() => {
          isEnded = true;
        });
      }
    },
    startsFilm: () =>
      ({
        destroy: () => undefined,
        canSwitchSoundInPlace: true,
        estimateKbps: () => undefined,
        setAudioRendition: () => undefined,
      }) as unknown as ChunkedPlayback,
    // The last report's answer is waited for here: never given up in this test.
    waitMs: () => new Promise(() => undefined),
  });
  device.start();
  sockets[0]?.onOpen();
  return {
    device,
    asked,
    answerReports: () => {
      const held = heldReports;
      heldReports = [];
      for (const each of held) {
        each();
      }
    },
    sockets,
    refusals,
    ended: () => isEnded,
  };
}

describe("a Chromecast refused for its version (D675 §9; the owner, 2026-12-11)", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("reports where its film stood, then, once that is answered, ends its cast at the core", async () => {
    const video = videoAt(90_000);
    const receiver = receivingFilm7(video);
    receiver.sockets[0]?.onMessage(receiveFilm7);
    await vi.waitFor(() => {
      video.dispatchEvent(new Event("playing"));
      expect(receiver.asked.length).toBeGreaterThan(0);
    });
    // Every report of its start answered, however many it sent before it settled.
    await vi.waitFor(() => {
      receiver.answerReports();
      expect(receiver.asked.at(-1)).toBe("report answered");
    });
    receiver.asked.length = 0;
    video.dispatchEvent(new Event("timeupdate")); // the film has played on to 90 s
    // The core refuses its live connection's hello as it connects again.
    receiver.sockets[0]?.onClose(1008, "versionMismatch");
    await vi.waitFor(() => {
      expect(receiver.asked).toEqual(["report 90000"]);
    });
    await Promise.resolve();
    expect(receiver.asked).toEqual(["report 90000"]); // no end before the report is answered
    receiver.answerReports();
    await vi.waitFor(() => {
      expect(receiver.ended()).toBe(true);
    });
    expect(receiver.asked).toEqual([
      "report 90000",
      "report answered",
      // Where it stood goes with the end, for its sender to take the film back from (the device
      // walk of 2026-12-11: the phone came back at the core's resume place, 0:00 or seconds behind).
      'POST /api/v1/me/casts/1/end {"reason":"receiverRefusedForVersion","positionMs":90000,"isPaused":false}',
    ]);
  });

  it("refused by its cast's session, is told so as by its live connection, and ends its cast at the core", async () => {
    const receiver = receivingFilm7(videoAt(0));
    receiver.sockets[0]?.onMessage(receiveFilm7);
    receiver.sockets[1]?.onOpen();
    receiver.sockets[1]?.onMessage(refusedForVersion);
    expect(receiver.refusals).toEqual(["versionMismatch"]);
    await vi.waitFor(() => {
      receiver.answerReports();
      expect(receiver.ended()).toBe(true);
    });
    expect(receiver.asked.at(-1)).toBe(
      'POST /api/v1/me/casts/1/end {"reason":"receiverRefusedForVersion"}',
    );
  });

  it("with no cast taken, ends nothing at the core", async () => {
    const receiver = receivingFilm7(videoAt(0));
    receiver.sockets[0]?.onClose(1008, "versionMismatch");
    await vi.waitFor(() => {
      expect(receiver.ended()).toBe(true);
    });
    expect(receiver.asked).toEqual([]);
  });
});

describe("a Chromecast taking another sender's cast in place of the one it takes (D804)", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  // Staging, 2026-12-23: the Mac took the TV from the phone, whose cast the core ended only after the
  // TV's 20 s of silence.
  it("ends that cast at the core at once with where its film stood, waiting on no report first", async () => {
    const video = videoAt(90_000);
    const receiver = receivingFilm7(video);
    receiver.sockets[0]?.onMessage(receiveFilm7);
    await vi.waitFor(() => {
      video.dispatchEvent(new Event("playing"));
      expect(receiver.asked.length).toBeGreaterThan(0);
    });
    await vi.waitFor(() => {
      receiver.answerReports();
      expect(receiver.asked.at(-1)).toBe("report answered");
    });
    receiver.asked.length = 0;
    video.dispatchEvent(new Event("timeupdate")); // the film has played on to 90 s
    const ended = receiver.device.endAtCore("receiverTakenByAnother");
    await ended;
    // No report asked or waited on: the new cast takes the video at once.
    expect(receiver.asked).toEqual([
      'POST /api/v1/me/casts/1/end {"reason":"receiverTakenByAnother","positionMs":90000,"isPaused":false}',
    ]);
  });
});
