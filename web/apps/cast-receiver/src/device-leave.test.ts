// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback } from "@orpheum/player";
import { createApi } from "@orpheum/sdk/client";
import type { OpenTogetherSocket } from "@orpheum/sdk/together";
import { afterEach, describe, expect, it, vi } from "vitest";

import { leftForNext } from "./cast-steps.ts";
import { CastDevice } from "./device.ts";

/** A cast handed on the live connection, as the core sends it: cast 1 playing fileId (0 for none). */
function receiveText(fileId: number): string {
  return JSON.stringify({
    type: "receive",
    receive: {
      castId: 1,
      membershipCredential: "cast-1",
      fileId,
      positionMs: 60_000,
      itemName: `film ${String(fileId)}`,
      fromDeviceId: 2,
      fromDeviceName: "Chrome on Mac",
    },
  });
}

/** A video holding its film's media, 90 s in. */
function videoWithMedia(): HTMLVideoElement {
  const video = document.createElement("video");
  Object.defineProperty(video, "readyState", { value: 4 });
  Object.defineProperty(video, "currentTime", { get: () => 90, set: () => undefined });
  document.body.append(video);
  return video;
}

/**
 * A receiver taking cast 1's film 7: each playback the core decided, media-<file> for each film asked
 * (held unanswered while isHoldingDecisions), each leave it was told, as "token reason", its live
 * connection's and its cast session's sockets, and its stop.
 */
function receivingFilm7(options: { readonly isHoldingDecisions?: boolean } = {}): {
  readonly decided: string[];
  readonly left: string[];
  readonly live: Parameters<OpenTogetherSocket>[0] | undefined;
  readonly castSession: () => Parameters<OpenTogetherSocket>[0] | undefined;
  readonly answerDecisions: () => void;
  readonly stop: () => void;
} {
  const decided: string[] = [];
  const left: string[] = [];
  const held: (() => void)[] = [];
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: async (request) => {
      const url = new URL(request.url);
      if (request.method === "DELETE") {
        left.push(
          `${url.pathname.split("/").at(-1) ?? ""} ${url.searchParams.get("reason") ?? ""}`,
        );
        return new Response(null, { status: 204 });
      }
      if (url.pathname.endsWith("/playback")) {
        const { fileId } = (await request.json()) as { fileId: number };
        const mediaToken = `media-${String(fileId)}`;
        if (options.isHoldingDecisions === true) {
          await new Promise<void>((resolve) => {
            held.push(resolve);
          });
        }
        decided.push(mediaToken);
        return Response.json({
          url: `https://core.example/media/${String(fileId)}.m3u8`,
          resumePositionMs: 0,
          mediaToken,
        });
      }
      return Response.json({});
    },
  });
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
    video: videoWithMedia(),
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
  live?.onMessage(receiveText(7));
  return {
    decided,
    left,
    live,
    castSession: () => sockets[1],
    answerDecisions: () => {
      for (const answer of held.splice(0)) {
        answer();
      }
    },
    stop,
  };
}

describe("a Chromecast letting go of its film's playback, as the Play page does (D258 §2, D309 §7)", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("says replaced where it goes on to another film, so the core stops its runs at once", async () => {
    // The sender played another film, or its Up next moved the cast on: the core kept film 7's work
    // to its idle drop, where the web app's move to another film ends it at once.
    const receiver = receivingFilm7();
    await vi.waitFor(() => {
      expect(receiver.decided).toEqual(["media-7"]);
    });
    receiver.live?.onMessage(receiveText(8));
    await vi.waitFor(() => {
      expect(receiver.left).toContain("media-7 replaced");
    });
    receiver.stop();
  });

  it("says left where its cast plays nothing, as at its film's end with nothing next", async () => {
    const receiver = receivingFilm7();
    await vi.waitFor(() => {
      expect(receiver.decided).toEqual(["media-7"]);
    });
    receiver.live?.onMessage(receiveText(0));
    await vi.waitFor(() => {
      expect(receiver.left).toEqual(["media-7 left"]);
    });
    receiver.stop();
  });

  it("says left where its cast ends", async () => {
    const receiver = receivingFilm7();
    await vi.waitFor(() => {
      expect(receiver.decided).toEqual(["media-7"]);
    });
    const castSession = receiver.castSession();
    castSession?.onOpen();
    castSession?.onMessage(JSON.stringify({ type: "ended", reason: "stopped" }));
    await vi.waitFor(() => {
      expect(receiver.left).toEqual(["media-7 left"]);
    });
    receiver.stop();
  });

  // D672 §4, as D670 §4 left it: the receiver does not reload; its hello refused for a key ends its
  // cast as one of another version does, and the key is reported as a bug.
  it("says left where its cast session's hello is refused for a key, reporting the key", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const receiver = receivingFilm7();
    await vi.waitFor(() => {
      expect(receiver.decided).toEqual(["media-7"]);
    });
    const castSession = receiver.castSession();
    castSession?.onOpen();
    castSession?.onMessage(
      JSON.stringify({
        type: "error",
        error: { code: "unknownKey", message: "m" },
        endsConnection: true,
        key: "castsRat",
      }),
    );
    await vi.waitFor(() => {
      expect(receiver.left).toEqual(["media-7 left"]);
    });
    expect(logged.mock.calls.map(String).join("\n")).toMatch(/"castsRat".*a bug in this client/u);
    receiver.stop();
    logged.mockRestore();
  });

  it("says left where the receiver itself stops", async () => {
    const receiver = receivingFilm7();
    await vi.waitFor(() => {
      expect(receiver.decided).toEqual(["media-7"]);
    });
    receiver.stop();
    await vi.waitFor(() => {
      expect(receiver.left).toEqual(["media-7 left"]);
    });
  });

  it("lets go of a playback decided after another film was put on, which it never plays", async () => {
    const receiver = receivingFilm7({ isHoldingDecisions: true });
    receiver.live?.onMessage(receiveText(8));
    await vi.waitFor(() => {
      receiver.answerDecisions();
      expect(receiver.decided).toEqual(expect.arrayContaining(["media-7", "media-8"]));
    });
    await vi.waitFor(() => {
      expect(receiver.left).toEqual(["media-7 replaced"]);
    });
    receiver.stop();
  });

  it("goes on to another film as replaced, and to none as left", () => {
    expect(leftForNext(8)).toBe("replaced");
    expect(leftForNext(0)).toBe("left");
  });
});
