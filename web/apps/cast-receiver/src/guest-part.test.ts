// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { ChunkedPlayback, PlaybackFailed } from "@orpheum/player";
import { apiPrefix, createApi } from "@orpheum/sdk/client";
import type { PlayerSoundRangeMode } from "@orpheum/sdk/playback-sound";
import { sendFailuresTo } from "@orpheum/sdk/problem";
import {
  type OpenTogetherSocket,
  type TogetherEndReason,
  noRight,
  startingTuning,
} from "@orpheum/sdk/together";
import { castSilentAfterMs } from "@orpheum/sdk/cast-state";
import { castReportEveryMs } from "@orpheum/sdk/together-connection";
import { afterEach, describe, expect, it, vi } from "vitest";

import { receiverFormats } from "./device.ts";
import { GuestPart } from "./guest-part.ts";

/** The session's welcome of the Chromecast, device 12 of the guest's membership, a follower. */
const welcome = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 1,
  sessionId: 1,
  memberId: 2,
  deviceId: 12,
  group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
  roster: [
    { id: 1, name: "Karl", isHost: true, devices: [{ id: 3, role: "video", isLeader: true }] },
    { id: 2, name: "Gran", devices: [{ id: 12, role: "video" }] },
  ],
};

/** The English subtitle track a film the core decides may offer: a stream of the file's. */
const englishSubtitles = {
  assUrl: "/api/v1/bytes/media/sub/t/4.ass",
  vttUrl: "/api/v1/bytes/media/sub/t/4.vtt",
  language: "en",
  streamId: 4,
  isDefault: false,
  isForced: false,
  isHearingImpaired: false,
};

/** The group at film fileId, as its session tells each follower. */
function groupAt(fileId: number, seq: number): string {
  const group = { state: "playing", positionMs: 5000, rate: 1, fileId, event: "leaderPlays" };
  return JSON.stringify({ type: "group", seq, group });
}

/**
 * A Chromecast in a guest's part: what it asked, noted and was told, and its session's socket. Its
 * core starts no film, unless it plays: then each ask is answered a film made at the range asked
 * for, or at full where none, each report answered that the core lost it where isLost, and the
 * player's start is a stand-in that counts what it started. Where hasSubtitles, the film offers an
 * English track, whose text the Chromecast reads by its own way to the core, which read records.
 */
function guestsPart(
  given: {
    readonly soundRangeMode?: PlayerSoundRangeMode;
    readonly isPlaying?: boolean;
    readonly isLost?: boolean;
    readonly hasSubtitles?: boolean;
  } = {},
): {
  readonly part: GuestPart;
  readonly asked: string[];
  readonly notes: string[];
  readonly welcomed: number[];
  readonly ended: TogetherEndReason[];
  readonly sent: string[];
  readonly socket: () => Parameters<OpenTogetherSocket>[0] | undefined;
  readonly isClosed: () => boolean;
  readonly started: string[];
  readonly failPlayer: PlaybackFailed;
  readonly video: HTMLVideoElement;
  readonly read: string[];
  /** Each film's playback it named for CAF's media session as it started it (D851 §3). */
  readonly named: number[];
} {
  const asked: string[] = [];
  const started: string[] = [];
  const notes: string[] = [];
  const welcomed: number[] = [];
  const ended: TogetherEndReason[] = [];
  const sent: string[] = [];
  const read: string[] = [];
  const named: number[] = [];
  const sockets: Parameters<OpenTogetherSocket>[0][] = [];
  let isClosed = false;
  let failPlayer: PlaybackFailed = () => undefined;
  const video = document.createElement("video");
  const api = createApi({
    origin: "https://core.example",
    getToken: () => undefined,
    fetch: async (request) => {
      const apiPath = new URL(request.url).pathname.slice(apiPrefix.length);
      const signedIn = request.headers.get("Authorization") ?? "signed out";
      const body = await request.text();
      asked.push(`${request.method} ${apiPath} ${signedIn} ${body}`);
      if (given.isPlaying !== true) {
        // No film starts: what is tested is the part, not the player.
        return new Response("{}", { status: 503 });
      }
      if (given.isLost === true && apiPath.endsWith("/report")) {
        const lost = { error: { code: "playbackGone", message: "a note for developers" } };
        return Response.json(lost, { status: 404 });
      }
      const range: unknown = (JSON.parse(body) as Record<string, unknown>)["soundRangeMode"];
      const soundRangeMode = typeof range === "string" ? range : "full";
      const decision = {
        url: `/film-at-${soundRangeMode}`,
        mediaToken: `the-groups-film-at-${soundRangeMode}`,
        delivery: "direct",
        preferences: { soundRangeMode },
        playbackId: 31,
        ...(given.hasSubtitles === true ? { subtitles: [englishSubtitles] } : {}),
      };
      return Response.json(decision);
    },
  });
  const part = new GuestPart({
    api,
    credential: "the-guests-membership",
    reached: {
      fetch: (request) => {
        read.push(`${request.url} ${request.headers.get("Authorization") ?? "signed out"}`);
        return request.url.endsWith(".vtt")
          ? Promise.resolve(new Response("WEBVTT\n\n00:00:05.000 --> 00:00:09.000\nHello\n"))
          : Promise.reject(new Error("no chunk is read in a test"));
      },
      openSocket: (listeners) => {
        sockets.push(listeners);
        return {
          send: (text: string) => sent.push(text),
          close: () => {
            isClosed = true;
          },
        };
      },
      close: () => undefined,
    },
    video,
    note: (line) => notes.push(line),
    soundRangeMode: given.soundRangeMode,
    startsFilm: (_video, url, options) => {
      started.push(url);
      failPlayer = options.onFailed;
      return {
        destroy: () => undefined,
        estimateKbps: () => undefined,
      } as unknown as ChunkedPlayback;
    },
    onWelcomed: (deviceId) => welcomed.push(deviceId),
    onEnded: (reason) => ended.push(reason),
    onFilm: (decision) => named.push(decision.playbackId),
  });
  return {
    part,
    asked,
    notes,
    welcomed,
    ended,
    sent,
    socket: () => sockets[0],
    isClosed: () => isClosed,
    started,
    failPlayer: (failure, whatFailed) => {
      failPlayer(failure, whatFailed);
    },
    video,
    read,
    named,
  };
}

describe("a Chromecast taking a Watch Together guest's part (D518 §1)", () => {
  it("is welcomed once as the guest's device, and asks for each film the group puts on by the membership", async () => {
    const guest = guestsPart();
    guest.part.start();
    guest.socket()?.onOpen();
    expect(guest.welcomed).toEqual([]);
    guest.socket()?.onMessage(JSON.stringify(welcome));
    expect(guest.welcomed).toEqual([12]);
    expect(guest.asked).toEqual([]); // the group plays nothing yet
    // Taken at once, asking nothing: its remote is told the cast runs (D555 §4).
    expect(guest.sent).toContainEqual(expect.stringContaining('"castState":"running"'));
    guest.socket()?.onMessage(groupAt(7, 2));
    const formats = JSON.stringify({ playableFormats: receiverFormats() });
    await expect
      .poll(() => guest.asked)
      .toEqual([`POST /together/playback Bearer the-guests-membership ${formats}`]);
    await expect.poll(() => guest.notes.join("\n")).toContain("could not start the group's file 7");
    guest.socket()?.onMessage(groupAt(8, 3));
    await expect.poll(() => guest.asked).toHaveLength(2);
    expect(guest.welcomed).toEqual([12]);
    expect(guest.ended).toEqual([]);
  });

  it("says the receiver's name and release, its build, in its session's hello (D675 §6)", () => {
    const build = document.createElement("meta");
    build.name = "orpheum-build";
    build.content = "v0.9.1-3-gabc";
    document.head.append(build);
    try {
      const guest = guestsPart();
      const stop = guest.part.start();
      guest.socket()?.onOpen();
      expect(JSON.parse(guest.sent[0] ?? "{}")).toMatchObject({
        type: "hello",
        credential: "the-guests-membership",
        name: "orpheum-cast",
        release: "v0.9.1-3-gabc",
      });
      stop();
    } finally {
      build.remove();
    }
  });

  it("ends, its session let go of, as the guest is removed or the session ends (D518 §2)", () => {
    for (const reason of ["ejected", "hostEnded"] as const) {
      const guest = guestsPart();
      guest.part.start();
      guest.socket()?.onOpen();
      guest.socket()?.onMessage(JSON.stringify(welcome));
      guest.socket()?.onMessage(JSON.stringify({ type: "ended", reason }));
      expect(guest.ended).toEqual([reason]);
      expect(guest.isClosed()).toBe(true);
    }
  });

  it("lets go of the session at its stop, telling no end and asking nothing more", async () => {
    const guest = guestsPart();
    const stop = guest.part.start();
    guest.socket()?.onOpen();
    guest.socket()?.onMessage(JSON.stringify(welcome));
    stop();
    expect(guest.isClosed()).toBe(true);
    guest.socket()?.onMessage(groupAt(7, 2));
    await Promise.resolve();
    expect(guest.asked).toEqual([]);
    expect(guest.ended).toEqual([]);
  });
});

describe("a guest's Chromecast plays at the dynamic range chosen from the guest's remote (D598 §3)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A guest's Chromecast welcomed, the group on film 7, and the film started. */
  async function playing(
    given: {
      readonly soundRangeMode?: PlayerSoundRangeMode;
      readonly isLost?: boolean;
      readonly hasSubtitles?: boolean;
    } = {},
  ): Promise<ReturnType<typeof guestsPart>> {
    const guest = guestsPart({ ...given, isPlaying: true });
    guest.part.start();
    guest.socket()?.onOpen();
    guest.socket()?.onMessage(JSON.stringify(welcome));
    guest.socket()?.onMessage(groupAt(7, 2));
    await expect.poll(() => guest.started).toHaveLength(1);
    return guest;
  }

  // A guest's television said its failures on its own screen alone (D590 §3, §4; the logging
  // proposal's E2).
  it("reports its player's failure with its code, what failed, its file and its playback", async () => {
    const reported: unknown[] = [];
    sendFailuresTo((_text, level, facts) => {
      if (level === "failure") {
        reported.push(facts);
      }
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const guest = await playing();
      guest.failPlayer("decode", "mediaError bufferAppendError");
      expect(reported).toContainEqual(
        expect.objectContaining({
          code: "decode",
          whatFailed: "mediaError bufferAppendError",
          fileId: 7,
          playbackId: 31,
        }),
      );
      expect(guest.notes).toContain("failed: decode");
    } finally {
      sendFailuresTo(() => undefined);
      vi.restoreAllMocks();
    }
  });

  // The owner, 2026-12-25: the cast notification and the Google Home app name the film (D851 §3).
  it("names the group's film for CAF's media session as it starts it", async () => {
    const guest = await playing();
    expect(guest.named).toEqual([31]);
  });

  // The guest part's film's play, reported as the web guest's page reports its own (§4 B3).
  it("reports the group's film's play by the guest's membership, its start, seek and stall alike (§4 B3)", async () => {
    const guest = await playing();
    Object.defineProperty(guest.video, "readyState", { value: 4 });
    for (const event of ["playing", "seeking", "timeupdate", "waiting", "pause"]) {
      guest.video.dispatchEvent(new Event(event));
    }
    for (let turn = 0; turn < 5; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const reports = guest.asked
      .map((each) => each.split(" ").slice(0, 4).join(" "))
      .filter((each) => each.includes("/report"));
    expect(reports.length).toBeGreaterThan(0);
    expect(new Set(reports)).toEqual(
      new Set(["POST /playback/the-groups-film-at-full/report Bearer the-guests-membership"]),
    );
  });

  it("says what it wants of the group's film's chunks by the guest's membership as it plays and pauses (§4 B6)", async () => {
    const guest = await playing();
    guest.video.dispatchEvent(new Event("playing"));
    guest.video.dispatchEvent(new Event("pause"));
    await vi.waitFor(() => {
      expect(
        guest.asked
          .filter((each) => each.includes("/wants"))
          .map((each) => each.split(" ").slice(0, 4).join(" ")),
      ).toEqual([
        "PUT /playback/the-groups-film-at-full/wants Bearer the-guests-membership",
        "PUT /playback/the-groups-film-at-full/wants Bearer the-guests-membership",
      ]);
    });
  });

  it("asks for the group's film again by the guest's membership as the core lost its playback (§4 B5)", async () => {
    const guest = await playing({ isLost: true });
    Object.defineProperty(guest.video, "readyState", { value: 4 });
    guest.video.dispatchEvent(new Event("playing"));
    await expect.poll(() => guest.started).toHaveLength(2);
    const asks = guest.asked
      .map((each) => each.split(" ").slice(0, 4).join(" "))
      .filter((each) => !each.includes("/wants"));
    expect(asks.slice(0, 3)).toEqual([
      "POST /together/playback Bearer the-guests-membership",
      "POST /playback/the-groups-film-at-full/report Bearer the-guests-membership",
      "POST /together/playback Bearer the-guests-membership",
    ]);
  });

  /** The remote's choice of range, as the session relays it from the guest's page (device 8). */
  function rangeChosen(range: PlayerSoundRangeMode): string {
    const sound = { kind: "soundRangeMode", mode: range };
    return JSON.stringify({ type: "sound", fromDeviceId: 8, sound });
  }

  it("asks for the group's film at the range handed with the grant, and says it on its report", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const guest = await playing({ soundRangeMode: "night" });
    const asked = JSON.stringify({ playableFormats: receiverFormats(), soundRangeMode: "night" });
    expect(guest.asked).toEqual([`POST /together/playback Bearer the-guests-membership ${asked}`]);
    expect(guest.started).toEqual(["http://localhost:3000/film-at-night"]);
    vi.advanceTimersByTime(castReportEveryMs);
    await expect
      .poll(() => guest.sent.join("\n"))
      .toContain('"sound":{"audioTracks":[],"soundRangeMode":"night"}');
  });

  it("asks for the group's film again at a range chosen on the remote, and not for the range it plays at", async () => {
    const guest = await playing();
    guest.socket()?.onMessage(rangeChosen("full")); // the range it plays at already
    guest.socket()?.onMessage(
      JSON.stringify({
        type: "sound",
        fromDeviceId: 8,
        sound: { kind: "boost", isOn: true },
      }),
    );
    await Promise.resolve();
    expect(guest.asked).toHaveLength(1);
    guest.socket()?.onMessage(rangeChosen("light"));
    await expect.poll(() => guest.started).toHaveLength(2);
    expect(guest.started.at(-1)).toContain("/film-at-light");
    expect(guest.asked.at(-1)).toContain('"soundRangeMode":"light"');
    // The group was told nothing: no command left the Chromecast for it.
    expect(guest.sent.some((text) => text.includes('"type":"command"'))).toBe(false);
    // The next film the group puts on is asked for at the range chosen.
    guest.socket()?.onMessage(groupAt(8, 3));
    await expect.poll(() => guest.started).toHaveLength(3);
    expect(guest.asked.at(-1)).toContain('"soundRangeMode":"light"');
  });
});

describe("a guest's Chromecast shows the subtitles chosen on the guest's remote (playback-assembled-once.md §4 B4)", () => {
  it("offers the film's tracks, and shows the one chosen there, its text read by the membership", async () => {
    const guest = guestsPart({ isPlaying: true, hasSubtitles: true });
    guest.part.start();
    guest.socket()?.onOpen();
    guest.socket()?.onMessage(JSON.stringify(welcome));
    guest.socket()?.onMessage(groupAt(7, 2));
    await expect.poll(() => guest.started).toHaveLength(1);
    // None shows until the guest chooses one: a guest keeps no choice (D469 §4).
    expect(guest.video.querySelector("track")).toBeNull();
    guest.socket()?.onMessage(
      JSON.stringify({
        type: "picture",
        fromDeviceId: 8,
        picture: { kind: "subtitles", key: "s4" },
      }),
    );
    await expect.poll(() => guest.video.querySelector("track")).not.toBeNull();
    expect(guest.read.toSorted()).toEqual([
      "http://localhost:3000/api/v1/bytes/media/sub/t/4.ass Bearer the-guests-membership",
      "http://localhost:3000/api/v1/bytes/media/sub/t/4.vtt Bearer the-guests-membership",
    ]);
    // Said back on its state, for the guest's remote to show the tracks and the one showing.
    const said = guest.sent.filter((text) => text.includes('"type":"state"')).at(-1) ?? "";
    expect(said).toContain('"subtitleKey":"s4"');
    expect(said).toContain('"key":"s4"');
    // The group's next film takes it off: a film's subtitles are its own.
    guest.socket()?.onMessage(groupAt(8, 3));
    await expect.poll(() => guest.started).toHaveLength(2);
    expect(guest.video.querySelector("track")).toBeNull();
  });
});

describe("a guest's Chromecast says where it is each 5 s, its silence ending its cast (D555 §3)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports its state each castReportEveryMs, nothing on yet", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { part, sent, socket } = guestsPart();
    const stop = part.start();
    socket()?.onOpen();
    socket()?.onMessage(JSON.stringify(welcome));
    const states = (): number => sent.filter((text) => text.includes('"type":"state"')).length;
    const before = states();
    for (let report = 1; report <= 3; report += 1) {
      vi.advanceTimersByTime(castReportEveryMs);
      expect(states() - before).toBeGreaterThanOrEqual(report);
      socket()?.onMessage(JSON.stringify({ type: "pong", tMono: 0 }));
    }
    stop();
  });
});

describe("a guest's Chromecast whose session's connection is lost (D823 §1)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // The night of 2026-12-27's torture test: a person's cast took its film off once the core had
  // ended it for silence, a guest's did not, and kept its film on the TV indefinitely.
  it("ends its part once nothing has been heard on its session for as long as the core ends a cast after, and not before", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const guest = guestsPart();
    guest.part.start();
    guest.socket()?.onOpen();
    guest.socket()?.onMessage(JSON.stringify(welcome));
    vi.advanceTimersByTime(castSilentAfterMs - 1);
    guest.socket()?.onMessage(JSON.stringify({ type: "pong", tMono: 0 }));
    vi.advanceTimersByTime(castSilentAfterMs - 1);
    expect(guest.ended).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(guest.ended).toEqual(["receiverGone"]);
    expect(guest.isClosed()).toBe(true);
  });
});
