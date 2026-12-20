// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import {
  stallAfterMs,
  steadinessNoter,
  type ChunkedPlayback,
  type PlaybackFailed,
} from "@orpheum/player";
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

/** The play reports a receiver sent, each as its body, read as the core reads it. */
interface Sent {
  readonly path: string;
  readonly body: {
    readonly positionMs: number;
    readonly events: readonly { readonly kind: string; readonly positionMs: number }[];
    readonly stalls?: readonly { readonly positionMs: number }[];
    readonly totalFrames?: number;
    readonly droppedFrames?: number;
    readonly linkNotes?: readonly string[];
    readonly steadiness?: number;
    readonly linkKbps?: number;
  };
}

/**
 * A receiver taking the cast of film 7, its video at currentTime; what it reported, and its stop.
 * Its player's failure is handed to onPlayerFailed, where given; its player measures the link at
 * linkKbps, undefined where it cannot say.
 */
function receivingFilm7(
  video: HTMLVideoElement,
  onPlayerFailed?: (failed: PlaybackFailed) => void,
  linkKbps?: number,
): {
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
    startsFilm: (_video, _url, options) => {
      onPlayerFailed?.(options.onFailed);
      return {
        destroy: () => undefined,
        canSwitchSoundInPlace: true,
        estimateKbps: () => linkKbps,
        setAudioRendition: () => undefined,
      } as unknown as ChunkedPlayback;
    },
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

/** A video holding its film's media, at positionMs, paused unless isPlaying. */
function videoAt(positionMs: number, isPlaying = false): HTMLVideoElement {
  const video = document.createElement("video");
  Object.defineProperty(video, "readyState", { value: 4 });
  if (isPlaying) {
    Object.defineProperty(video, "paused", { value: false });
  }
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

  it("says the frames its video showed and dropped, where its browser counts them", async () => {
    // Production, 2026-12-06: a Chromecast's film dropped frames here and there and the log held
    // no line of it, the receiver's reports carrying no count.
    const video = videoAt(60_000);
    let counted = { totalVideoFrames: 0, droppedVideoFrames: 0 };
    Object.defineProperty(video, "getVideoPlaybackQuality", { value: () => counted });
    const { reports, stop } = receivingFilm7(video);
    await vi.waitFor(() => {
      video.dispatchEvent(new Event("playing"));
      expect(reports.length).toBeGreaterThan(0);
    });
    counted = { totalVideoFrames: 240, droppedVideoFrames: 3 };
    video.dispatchEvent(new Event("timeupdate"));
    stop();
    await vi.waitFor(() => {
      expect(eventsOf(reports).map((event) => event.kind)).toContain("abandoned");
    });
    // Counted since the last report sent, so over the reports they add to what the video counted.
    const sum = (read: (body: Sent["body"]) => number | undefined): number =>
      reports.reduce((total, report) => total + (read(report.body) ?? 0), 0);
    expect(sum((body) => body.totalFrames)).toBe(240);
    expect(sum((body) => body.droppedFrames)).toBe(3);
  });

  it("reports a stall as it lasts, as the Play page's are (proposals-2026-12-02.md C)", async () => {
    // A Chromecast that stalled every minute said nothing: its reports carried no stall.
    const video = videoAt(120_000, true);
    const { reports, stop } = receivingFilm7(video);
    await playingReported(video, reports);
    waitsPastAStall(video);
    await vi.waitFor(() => {
      expect(stallsOf(reports)).toEqual([expect.objectContaining({ positionMs: 120_000 })]);
    });
    stop();
  });

  it("reports no stall once its player has failed, its standing still no stall of the link", async () => {
    const video = videoAt(120_000, true);
    let failed: PlaybackFailed | undefined;
    const { reports, stop } = receivingFilm7(video, (onFailed) => {
      failed = onFailed;
    });
    await playingReported(video, reports);
    failed?.("decode");
    waitsPastAStall(video);
    stop();
    await vi.waitFor(() => {
      expect(eventsOf(reports).map((event) => event.kind)).toContain("abandoned");
    });
    expect(stallsOf(reports)).toEqual([]);
  });

  /** Waits until the film's start on video has been reported. */
  async function playingReported(video: HTMLVideoElement, reports: readonly Sent[]): Promise<void> {
    await vi.waitFor(() => {
      video.dispatchEvent(new Event("playing"));
      expect(reports.length).toBeGreaterThan(0);
    });
  }

  /** The video, playing, waits for data as long as a stall takes. */
  function waitsPastAStall(video: HTMLVideoElement): void {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      video.dispatchEvent(new Event("waiting"));
      vi.advanceTimersByTime(stallAfterMs);
    } finally {
      vi.useRealTimers();
    }
  }

  /** The stalls the reports carried, in the order sent. */
  function stallsOf(reports: readonly Sent[]): readonly { readonly positionMs: number }[] {
    return reports.flatMap((report) => report.body.stalls ?? []);
  }

  it("says its player's steadiness and the link's speed, as the Play page's reports do (§1.2 item 5)", async () => {
    // playback-assembled-once.md §1.2 item 5: a receiver's reports carried none of what its player
    // says of itself and its link, so the core could not tell a Chromecast's link from a browser's.
    const video = videoAt(60_000);
    steadinessNoter(video)(2);
    const { reports, stop } = receivingFilm7(video, undefined, 4_200);
    await vi.waitFor(() => {
      video.dispatchEvent(new Event("playing"));
      expect(reports.length).toBeGreaterThan(0);
    });
    stop();
    expect(reports[0]?.body).toMatchObject({ steadiness: 2, linkKbps: 4_200 });
  });
});
