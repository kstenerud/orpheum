// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback } from "@orpheum/player";
import { createApi } from "@orpheum/sdk/client";
import { type OpenTogetherSocket, noRight, startingTuning } from "@orpheum/sdk/together";
import { playerLoadedChunkEvent } from "@orpheum/sdk/together-player-events";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CastDevice } from "./device.ts";

/** A cast of film 7 handed on the live connection, the sender at 30 s, as the core sends it. */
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

/** The video a test watches: where it stands, and what was asked of it. */
interface WatchedVideo {
  readonly video: HTMLVideoElement;
  readonly asked: string[];
}

/** A video standing at 30 s with all of film 7 loaded, keeping each play, pause and seek asked of it. */
function watchedVideo(): WatchedVideo {
  const asked: string[] = [];
  const video = document.createElement("video");
  let positionSeconds = 30;
  let isPaused = true;
  Object.defineProperty(video, "duration", { get: () => 1200 });
  Object.defineProperty(video, "readyState", { get: () => 4 });
  Object.defineProperty(video, "seeking", { get: () => false });
  Object.defineProperty(video, "ended", { get: () => false });
  Object.defineProperty(video, "paused", { get: () => isPaused });
  Object.defineProperty(video, "buffered", {
    get: () => ({ length: 1, start: () => 0, end: () => 1200 }),
  });
  Object.defineProperty(video, "currentTime", {
    get: () => positionSeconds,
    set: (s: number) => {
      asked.push(`seek ${String(s)}`);
      positionSeconds = s;
    },
  });
  video.play = () => {
    asked.push("play");
    isPaused = false;
    return Promise.resolve();
  };
  video.pause = () => {
    asked.push("pause");
    isPaused = true;
  };
  document.body.append(video);
  return { video, asked };
}

/** A group message of the cast's session at seq, its group playing film 7 as fields say. */
function groupText(seq: number, fields: object): string {
  return JSON.stringify({
    type: "group",
    seq,
    group: { state: "playing", positionMs: 30_000, rate: 1, fileId: 7, ...fields },
  });
}

/**
 * A Chromecast that took the cast of film 7 and started it, welcomed in the cast's session as its
 * leader: its video, its cast session's socket, and what it sent there.
 */
async function leadingFilm7(
  decision: object = {},
  firstHanded: string = receiveFilm7,
): Promise<
  WatchedVideo & {
    /** Each film started, by its address. */
    readonly started: readonly string[];
    /** Each sound the player was asked to switch to, by its rendition and why. */
    readonly switched: string[];
    readonly session: Parameters<OpenTogetherSocket>[0];
    readonly sent: string[];
    /** The live connection's socket, then each session socket opened, in order. */
    readonly sockets: Parameters<OpenTogetherSocket>[0][];
    /** How many sockets were closed. */
    readonly closed: { count: number };
    readonly stop: () => void;
  }
> {
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: (request) =>
      Promise.resolve(
        new URL(request.url).pathname.endsWith("/playback")
          ? Response.json({
              url: "https://core.example/media/7.m3u8",
              resumePositionMs: 0,
              ...decision,
            })
          : Response.json({}),
      ),
  });
  const watched = watchedVideo();
  const sockets: Parameters<OpenTogetherSocket>[0][] = [];
  const sent: string[] = [];
  const started: string[] = [];
  const closed = { count: 0 };
  const switched: string[] = [];
  const device = new CastDevice({
    api,
    token: "token",
    reached: {
      fetch: () => Promise.reject(new Error("no film's bytes in this test")),
      openSocket: (listeners) => {
        sockets.push(listeners);
        return {
          send: (text: string) => sent.push(text),
          close: () => {
            closed.count += 1;
          },
        };
      },
      close: () => undefined,
    },
    video: watched.video,
    note: () => undefined,
    onRefused: () => undefined,
    startsFilm: (_video, url) => {
      started.push(url);
      return {
        destroy: () => undefined,
        canSwitchSoundInPlace: true,
        estimateKbps: () => undefined,
        setAudioRendition: (index: number, cause: string) =>
          switched.push(`${String(index)} ${cause}`),
      } as unknown as ChunkedPlayback;
    },
  });
  const stop = device.start();
  const [live] = sockets;
  live?.onOpen();
  live?.onMessage(firstHanded);
  await vi.waitFor(() => {
    expect(started).toEqual(["https://core.example/media/7.m3u8"]);
  });
  const session = sockets[1];
  if (session === undefined) {
    throw new Error("the cast's session was not opened");
  }
  session.onOpen();
  session.onMessage(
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
  return { ...watched, started, switched, session, sent, sockets, closed, stop };
}

describe("a Chromecast plays its cast's film along with the session as every player does (D555 §3)", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("says the receiver's name and release, its build, in the hello of its live connection and of its cast's session (D675 §6)", async () => {
    const build = document.createElement("meta");
    build.name = "orpheum-build";
    build.content = "v0.9.1-3-gabc";
    document.head.append(build);
    try {
      const { sent, stop } = await leadingFilm7();
      const hellos = sent
        .map((text) => JSON.parse(text) as { type?: string; channel?: string })
        .filter((frame) => frame.type === "hello");
      expect(hellos).toHaveLength(2);
      expect(hellos).toEqual([
        expect.objectContaining({ name: "orpheum-cast", release: "v0.9.1-3-gabc" }),
        expect.objectContaining({
          channel: "together",
          name: "orpheum-cast",
          release: "v0.9.1-3-gabc",
        }),
      ]);
      stop();
    } finally {
      build.remove();
    }
  });

  it("pauses, plays and seeks as its remote has the group do, by the SDK's follower", async () => {
    const { session, asked, stop } = await leadingFilm7();
    asked.length = 0;
    session.onMessage(
      groupText(2, { state: "paused", positionMs: 30_000, event: "paused", byMemberId: 2 }),
    );
    expect(asked).toEqual(["pause"]);
    // A seek of 2 s, which its own follower left alone below 3 s; the remote asked for it.
    session.onMessage(
      groupText(3, {
        state: "paused",
        positionMs: 32_000,
        event: "seeked",
        seekedFromMs: 30_000,
        byMemberId: 2,
      }),
    );
    expect(asked).toEqual(["pause", "seek 32"]);
    // A group waiting for its leader to play: in a cast the receiver leads it, so it plays (D371 §1).
    session.onMessage(groupText(4, { state: "waiting", positionMs: 32_000, event: "played" }));
    expect(asked).toEqual(["pause", "seek 32", "play"]);
    stop();
  });

  it("sends a pause its device's own remote made as its person's, its page having no controls to mark it (D630 §1)", async () => {
    const { session, video, sent, stop } = await leadingFilm7();
    session.onMessage(groupText(2, { state: "playing", positionMs: 30_000, event: "played" }));
    sent.length = 0;
    video.pause();
    video.dispatchEvent(new Event("pause"));
    await vi.waitFor(() => {
      expect(sent.map((text) => JSON.parse(text) as unknown)).toContainEqual(
        expect.objectContaining({ type: "command", command: "pause" }),
      );
    });
    stop();
  });

  it("tells its session each chunk its player loaded, as the Play page's player does", async () => {
    const { video, sent, stop } = await leadingFilm7();
    video.dispatchEvent(
      new CustomEvent(playerLoadedChunkEvent, {
        detail: {
          track: "video",
          loadMs: 800,
          loadedKbps: 9000,
          qualityKbps: 4200,
          filmMs: 34_000,
        },
      }),
    );
    expect(sent.filter((text) => text.includes('"chunkLoaded"'))).toHaveLength(1);
    stop();
  });

  // The remote showed no Sound or Subtitles menu for a Chromecast, which said neither, nor heard a
  // choice of them (the owner, 2026-11-26: "Anything it can do, I want").
  it("carries out its remote's choice of sound and says how it sounds after, for the remote to show", async () => {
    const sound = (audioTrackIndex: number, isOriginal: boolean) => ({
      audioTrackIndex,
      isOriginal,
      isBoosted: false,
      carriedGainDb: 0,
      levelling: { isMeasured: false, gainDb: 0 },
    });
    const { session, sent, switched, stop } = await leadingFilm7({
      audioTracks: [
        { audioTrackIndex: 0, streamId: 2, language: "en", kind: "plain" },
        { audioTrackIndex: 1, streamId: 3, language: "de", kind: "plain" },
      ],
      startingAudioStreamId: 2,
      tracks: { sounds: [sound(0, true), sound(0, false), sound(1, false)], fileSounds: [] },
      subtitles: [
        {
          assUrl: "/s/4.ass",
          vttUrl: "/s/4.vtt",
          language: "en",
          streamId: 4,
          isDefault: false,
          isForced: false,
          isHearingImpaired: false,
        },
      ],
    });
    sent.length = 0;
    session.onMessage(
      JSON.stringify({
        type: "sound",
        fromDeviceId: 5,
        sound: { kind: "audioTrack", streamId: 3 },
      }),
    );
    expect(switched).toEqual(["2 trackChosen"]);
    const playbacks = sent
      .map(
        (text) =>
          JSON.parse(text) as { type: string; playback?: { sound?: object; picture?: object } },
      )
      .filter((message) => message.type === "playback");
    expect(playbacks.at(-1)?.playback?.sound).toMatchObject({ audioStreamId: 3 });
    // It says no list of tracks: the core sends those (D905 §1).
    expect(playbacks.at(-1)?.playback?.picture).not.toHaveProperty("subtitles");
    stop();
  });

  // The pad's volume went through the phone's own Cast session, which Chrome on Android left unable
  // to send once the phone's Wi-Fi had dropped and come back, and heard no change the TV's remote
  // made (the owner, 2026-11-27).
  it("says the Cast device's own volume as its film's channel, again at each change of it, and sets it as its remote chooses", async () => {
    const volumeSet: string[] = [];
    let changed: ((event: unknown) => void) | undefined;
    const context = {
      getSystemVolume: () => ({ level: 0.4, muted: false }),
      setSystemVolumeLevel: (level: number) => volumeSet.push(`level ${String(level)}`),
      setSystemVolumeMuted: (isMuted: boolean) => volumeSet.push(`muted ${String(isMuted)}`),
      addEventListener: (type: string, handler: (event: unknown) => void) => {
        if (type === "systemvolumechanged") {
          changed = handler;
        }
      },
      removeEventListener: () => undefined,
    };
    // CAF's own names, which are not this tree's camelCase.
    const system = Object.fromEntries<unknown>([
      ["EventType", Object.fromEntries([["SYSTEM_VOLUME_CHANGED", "systemvolumechanged"]])],
    ]);
    const framework = Object.fromEntries<unknown>([
      ["CastReceiverContext", { getInstance: () => context }],
      ["system", system],
    ]);
    vi.stubGlobal("cast", { framework });
    try {
      const sound = {
        audioTrackIndex: 0,
        isOriginal: false,
        isBoosted: false,
        carriedGainDb: 0,
        levelling: { isMeasured: false, gainDb: 0 },
      };
      const { session, sent, stop } = await leadingFilm7({
        audioTracks: [{ audioTrackIndex: 0, streamId: 2, language: "en", kind: "plain" }],
        startingAudioStreamId: 2,
        tracks: { sounds: [sound], fileSounds: [] },
      });
      const lastChannels = (): unknown =>
        sent
          .map(
            (text) =>
              JSON.parse(text) as { type: string; playback?: { sound?: { channels?: unknown } } },
          )
          .filter((message) => message.type === "playback")
          .at(-1)?.playback?.sound?.channels;
      await vi.waitFor(() => {
        expect(lastChannels()).toEqual([{ channel: "film", level: 0.4, isMuted: false }]);
      });
      // The TV's own remote turns it down and mutes it: the receiver says so at once.
      changed?.({ type: "systemvolumechanged", data: { level: 0.2, muted: true } });
      expect(lastChannels()).toEqual([{ channel: "film", level: 0.2, isMuted: true }]);
      session.onMessage(
        JSON.stringify({
          type: "sound",
          fromDeviceId: 5,
          sound: { kind: "channel", channel: "film", level: 0.7, isMuted: false },
        }),
      );
      expect(volumeSet).toEqual(["level 0.7", "muted false"]);
      stop();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Its person started a Watch Together session while casting, and the core handed the cast again in
  // that session: the receiver stayed in the one it left, silent in the new one, and its cast ended
  // as gone 20 s later (the Chromecast on staging, 2026-11-25).
  it("joins the session its cast is handed in again, leaving the one it played in (D555 §7)", async () => {
    const { sockets, sent, closed, stop } = await leadingFilm7();
    const [live] = sockets;
    const moved = JSON.parse(receiveFilm7) as { receive: { membershipCredential: string } };
    moved.receive.membershipCredential = "together-5";
    live?.onMessage(JSON.stringify(moved));
    expect(closed.count).toBe(1);
    expect(sockets).toHaveLength(3);
    sent.length = 0;
    sockets[2]?.onOpen();
    expect(sent.some((text) => text.includes('"together-5"'))).toBe(true);
    // The same hand again, as the live connection comes back: nothing more.
    live?.onMessage(JSON.stringify(moved));
    expect(sockets).toHaveLength(3);
    stop();
  });

  // The core hands a cast by a new credential each time: the Chromecast on production (v0.8.26) took
  // each for a move, and went black, loaded its film again and left and joined its session anew as
  // its live connection came back and at each next episode.
  it("keeps its film and its session as its cast is handed again in the same session by a new credential", async () => {
    const inSession = (fields: object): string => {
      const message = JSON.parse(receiveFilm7) as { receive: object };
      return JSON.stringify({
        ...message,
        receive: { ...message.receive, sessionId: 1, ...fields },
      });
    };
    const { sockets, sent, closed, started, session, stop } = await leadingFilm7({}, inSession({}));
    const [live] = sockets;
    live?.onMessage(inSession({ membershipCredential: "cast-1-again" }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(started).toHaveLength(1);
    expect(closed.count).toBe(0);
    expect(sockets).toHaveLength(2);
    // Its session's socket coming back says hello by the newest credential: the hub keeps a few.
    sent.length = 0;
    session.onClose(1006);
    await vi.waitFor(() => {
      expect(sockets).toHaveLength(3);
    });
    sockets[2]?.onOpen();
    expect(sent.some((text) => text.includes('"cast-1-again"'))).toBe(true);
    stop();
  });

  it("puts the next film handed by a new credential in the same session on, keeping its session", async () => {
    const inSession = (fields: object): string => {
      const message = JSON.parse(receiveFilm7) as { receive: object };
      return JSON.stringify({
        ...message,
        receive: { ...message.receive, sessionId: 1, ...fields },
      });
    };
    const { sockets, closed, started, stop } = await leadingFilm7({}, inSession({}));
    const [live] = sockets;
    live?.onMessage(
      inSession({ membershipCredential: "cast-1-next", fileId: 8, itemName: "film 8" }),
    );
    await vi.waitFor(() => {
      expect(started).toHaveLength(2);
    });
    expect(closed.count).toBe(0);
    expect(sockets).toHaveLength(2);
    stop();
  });

  // Its person's Watch Together session ended, and the cast went on in a session of its own (D555
  // §7): the Chromecast loaded its film again, and its sender's bar lost it (the owner, 2026-12-21).
  it("plays on as its cast moves to another session with its film, put on there from where it is", async () => {
    const inSession = (fields: object): string => {
      const message = JSON.parse(receiveFilm7) as { receive: object };
      return JSON.stringify({
        ...message,
        receive: { ...message.receive, sessionId: 1, ...fields },
      });
    };
    const { sockets, sent, closed, started, video, stop } = await leadingFilm7({}, inSession({}));
    await video.play();
    const [live] = sockets;
    live?.onMessage(inSession({ sessionId: 5, positionMs: 20_000 }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(started).toHaveLength(1);
    expect(closed.count).toBe(1);
    expect(sockets).toHaveLength(3);
    sent.length = 0;
    const moved = sockets[2];
    moved?.onOpen();
    moved?.onMessage(
      JSON.stringify({
        type: "welcome",
        rights: noRight,
        tuning: startingTuning,
        seq: 1,
        sessionId: 5,
        memberId: 3,
        deviceId: 12,
        group: { state: "playing", positionMs: 29_000, rate: 1, fileId: 7 },
        roster: [{ id: 3, name: "Karl", devices: [{ id: 12, role: "video", isLeader: true }] }],
      }),
    );
    const commands = sent
      .map((text) => JSON.parse(text) as { type?: string; command?: string; positionMs?: number })
      .filter((frame) => frame.type === "command");
    expect(commands[0]).toMatchObject({ command: "changeItem", positionMs: 30_000 });
    expect(commands.some((each) => each.command === "pause")).toBe(false);
    stop();
  });

  // A guest's cast is handed the film it started on, and the core leaves it so as the session moves
  // on: the Chromecast played the old film on as the host put on another (the owner's walk, 2026-12-27).
  it("loads the film its session's group puts on after its own, though its cast was handed the first", async () => {
    const { session, started, stop } = await leadingFilm7();
    session.onMessage(
      groupText(2, { state: "waiting", positionMs: 125, fileId: 8, event: "changedItem" }),
    );
    await vi.waitFor(() => {
      expect(started).toHaveLength(2);
    });
    stop();
  });

  it("joins another session its cast is handed in, told by the session the core names", async () => {
    const inSession = (fields: object): string => {
      const message = JSON.parse(receiveFilm7) as { receive: object };
      return JSON.stringify({
        ...message,
        receive: { ...message.receive, sessionId: 1, ...fields },
      });
    };
    const { sockets, closed, stop } = await leadingFilm7({}, inSession({}));
    const [live] = sockets;
    live?.onMessage(inSession({ membershipCredential: "together-5", sessionId: 5 }));
    expect(closed.count).toBe(1);
    expect(sockets).toHaveLength(3);
    stop();
  });
});
