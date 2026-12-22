// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback } from "@orpheum/player";
import { createApi } from "@orpheum/sdk/client";
import type { OpenTogetherSocket } from "@orpheum/sdk/together";
import { afterEach, describe, expect, it } from "vitest";

import { CastDevice } from "./device.ts";

/** Cast 1's film 7 handed on the live connection, as the core sends it, from 60 s in. */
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

/** A video holding its film's media, 90 s in, playing; how often it was paused. */
function playingVideo(): { readonly video: HTMLVideoElement; readonly pauses: () => number } {
  const video = document.createElement("video");
  let pauses = 0;
  Object.defineProperty(video, "readyState", { value: 4 });
  Object.defineProperty(video, "paused", { get: () => pauses > 0 });
  Object.defineProperty(video, "currentTime", { get: () => 90, set: () => undefined });
  video.pause = () => {
    pauses += 1;
  };
  document.body.append(video);
  return { video, pauses: () => pauses };
}

/** What a request's JSON body says of key, where it says it. */
function said(body: unknown, key: string): unknown {
  return typeof body === "object" && body !== null ? Reflect.get(body, key) : undefined;
}

/** Where an ask's body asks its start, and the window around it (D633). */
function startAskedOf(body: unknown): string {
  const at = String(said(body, "startPositionMs"));
  const behind = String(said(body, "startBehindMs"));
  const ahead = String(said(body, "startAheadMs"));
  return `${String(said(body, "cause"))} at ${at}, ${behind} behind, ${ahead} ahead`;
}

/**
 * A receiver playing cast 1's film 7, the core answering its first report with firstAnswer and every
 * later one with none: each playback asked for, by its cause and by where it asked to start, what it
 * said it wants of the chunks, what it noted, its video's pauses, the video, and its stop.
 */
function receivingFilm7(firstAnswer: () => Response): {
  readonly causes: string[];
  readonly starts: string[];
  readonly wants: string[];
  readonly notes: string[];
  readonly pauses: () => number;
  readonly video: HTMLVideoElement;
  readonly stop: () => void;
} {
  const causes: string[] = [];
  const starts: string[] = [];
  const wants: string[] = [];
  const notes: string[] = [];
  let reports = 0;
  let decisions = 0;
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: async (request) => {
      const url = new URL(request.url);
      if (request.method === "POST" && url.pathname.endsWith("/playback")) {
        const body: unknown = await request.json();
        const cause = said(body, "cause");
        causes.push(typeof cause === "string" ? cause : "");
        starts.push(startAskedOf(body));
        decisions += 1;
        return Response.json({
          url: "https://core.example/media/7.m3u8",
          resumePositionMs: 0,
          mediaToken: `media-7-${String(decisions)}`,
        });
      }
      if (url.pathname.endsWith("/wants")) {
        const isPaused = said(await request.json(), "isPaused") === true;
        wants.push(`${url.pathname.split("/").at(-2) ?? ""} ${isPaused ? "paused" : "playing"}`);
      }
      if (url.pathname.endsWith("/report")) {
        reports += 1;
        return reports === 1 ? firstAnswer() : Response.json({});
      }
      return new Response(null, { status: 204 });
    },
  });
  const sockets: Parameters<OpenTogetherSocket>[0][] = [];
  const { video, pauses } = playingVideo();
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
    startsFilm: () =>
      ({
        destroy: () => undefined,
        estimateKbps: () => undefined,
        canSwitchSoundInPlace: true,
        setAudioRendition: () => undefined,
      }) as unknown as ChunkedPlayback,
    waitMs: () => Promise.resolve(),
  });
  const stop = device.start();
  const [live] = sockets;
  live?.onOpen();
  live?.onMessage(receiveFilm7);
  return { causes, starts, wants, notes, pauses, video, stop };
}

/** The film starts on the video once its playback is decided: its start reported at once. */
async function startsPlaying(receiver: ReturnType<typeof receivingFilm7>): Promise<void> {
  await expect
    .poll(() => receiver.notes.some((line) => line.startsWith("playing file 7")))
    .toBe(true);
  receiver.video.dispatchEvent(new Event("playing"));
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("a Chromecast's regular cast doing what the core's answers ask, as the Play page does (playback-assembled-once.md §4)", () => {
  it("plays on through a stop an older core may answer, which no player obeys (D643)", async () => {
    let isAnswered = false;
    const receiver = receivingFilm7(() => {
      isAnswered = true;
      return Response.json({ stop: { message: "Back soon" } });
    });
    await startsPlaying(receiver);
    await expect.poll(() => isAnswered).toBe(true);
    for (let turn = 0; turn < 5; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(receiver.pauses()).toBe(0);
    expect(receiver.notes.filter((line) => line.includes("Back soon"))).toEqual([]);
    receiver.stop();
  });

  it("asks again for a playback the core lost, where its film plays (B5)", async () => {
    const receiver = receivingFilm7(() =>
      Response.json({ error: { code: "playbackGone", message: "gone" } }, { status: 404 }),
    );
    await startsPlaying(receiver);
    await expect.poll(() => receiver.causes).toEqual(["castOver", "playbackGone"]);
    await expect
      .poll(() => receiver.notes.filter((line) => line.startsWith("playing file 7")))
      .toHaveLength(2);
    // Where its reports last said it was, as the Play page reopens.
    expect(receiver.notes).toContain("file 7's playback was lost: asking again at 60.0 s");
    expect(receiver.pauses()).toBe(0);
    receiver.stop();
  });

  it("asks its first film's start window by its cause, as a person's start does (B7, D633)", async () => {
    const receiver = receivingFilm7(() =>
      Response.json({ error: { code: "playbackGone", message: "gone" } }, { status: 404 }),
    );
    await startsPlaying(receiver);
    // Handed from 60 s in, a place picked; lost, asked again where its reports last said it was.
    await expect
      .poll(() => receiver.starts)
      .toEqual([
        "castOver at 60000, 3000 behind, 0 ahead",
        "playbackGone at 60000, 3000 behind, 0 ahead",
      ]);
    receiver.stop();
  });

  it("says what it wants of its film's chunks as it plays and pauses, so the core makes only that (B6, D309)", async () => {
    const receiver = receivingFilm7(() => Response.json({}));
    await startsPlaying(receiver);
    await expect.poll(() => receiver.wants).toEqual(["media-7-1 playing"]);
    receiver.video.dispatchEvent(new Event("pause"));
    await expect.poll(() => receiver.wants).toEqual(["media-7-1 playing", "media-7-1 paused"]);
    receiver.stop();
  });
});
