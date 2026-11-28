// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback } from "@orpheum/player";
import { createApi, type OpenTogetherSocket } from "@orpheum/sdk";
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

/** The play reports a receiver sent, each as its body, read as the core reads it. */
interface Sent {
  readonly path: string;
  readonly body: {
    readonly positionMs: number;
    readonly events: readonly { readonly kind: string; readonly positionMs: number }[];
  };
}

/** A receiver taking the cast of film 7, its video at currentTime; what it reported, and its stop. */
function receivingFilm7(video: HTMLVideoElement): {
  readonly reports: Sent[];
  readonly stop: () => void;
} {
  const reports: Sent[] = [];
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      if (path.endsWith("/report")) {
        reports.push({ path, body: (await request.json()) as Sent["body"] });
        return Response.json({});
      }
      if (path.endsWith("/playback")) {
        return Response.json({
          url: "https://core.example/media/7.m3u8",
          resumePositionMs: 0,
          mediaToken: "media-7",
        });
      }
      return Response.json({});
    },
  });
  document.body.append(video);
  const sockets: Parameters<OpenTogetherSocket>[0][] = [];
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
    startsFilm: () =>
      ({
        destroy: () => undefined,
        canSwitchSoundInPlace: true,
        setAudioRendition: () => undefined,
      }) as unknown as ChunkedPlayback,
  });
  const stop = device.start();
  const [live] = sockets;
  live?.onOpen();
  live?.onMessage(receiveFilm7);
  return { reports, stop };
}

/** The events the reports carried, in the order sent. */
function eventsOf(reports: readonly Sent[]): Sent["body"]["events"] {
  return reports.flatMap((report) => report.body.events);
}

/** A video holding its film's media, at positionMs. */
function videoAt(positionMs: number): HTMLVideoElement {
  const video = document.createElement("video");
  Object.defineProperty(video, "readyState", { value: 4 });
  Object.defineProperty(video, "currentTime", {
    get: () => positionMs / 1000,
    set: () => undefined,
  });
  return video;
}

describe("a Chromecast playing its cast's film", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("reports its start to the core on its playback, so the core hears the film played", async () => {
    // Staging, 2026-11-28: a Chromecast played file 4445 for nine minutes and sent the core no play
    // report, so the film was never "being played" and its work was never raised to a play's.
    const video = videoAt(60_000);
    const { reports, stop } = receivingFilm7(video);
    await vi.waitFor(() => {
      // The film started on the video once the core's decision came.
      video.dispatchEvent(new Event("playing"));
      expect(reports.length).toBeGreaterThan(0);
    });
    stop();
    const [first] = reports;
    expect(first?.path).toBe("/api/v1/playback/media-7/report");
    expect(first?.body.events.map((event) => event.kind)).toContain("started");
    expect(first?.body.positionMs).toBe(60_000);
  });

  it("says the playback was left where it was as its film goes", async () => {
    const video = videoAt(90_000);
    const { reports, stop } = receivingFilm7(video);
    await vi.waitFor(() => {
      video.dispatchEvent(new Event("playing"));
      expect(reports.length).toBeGreaterThan(0);
    });
    video.dispatchEvent(new Event("timeupdate"));
    stop();
    await vi.waitFor(() => {
      expect(eventsOf(reports).map((event) => event.kind)).toContain("abandoned");
    });
    const abandoned = eventsOf(reports).find((event) => event.kind === "abandoned");
    expect(abandoned?.positionMs).toBe(90_000);
  });
});
