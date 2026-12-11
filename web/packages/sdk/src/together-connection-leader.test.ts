// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "./together.ts";
import { describe, expect, it, vi } from "vitest";

import type { PictureChoice, PlaybackPicture } from "./playback-picture.ts";
import type { PlaybackSound, SoundChoice } from "./playback-sound.ts";
import { createTogetherConnection, leaderStateEveryMs } from "./together-connection.ts";
import { PlaybackTold } from "./together-leader.ts";
import { isLeaderOf, leaderOf } from "./together-roster.ts";
import type { TogetherSocketListeners } from "./together.ts";

/** A stand-in for the server's end of one socket: what it heard, and its listeners. */
function oneSocket(): {
  readonly sent: Record<string, unknown>[];
  readonly listeners: () => TogetherSocketListeners;
  readonly open: (listeners: TogetherSocketListeners) => {
    send: (text: string) => void;
    close: () => void;
  };
} {
  const sent: Record<string, unknown>[] = [];
  let opened: TogetherSocketListeners | undefined;
  return {
    sent,
    listeners: () => {
      if (opened === undefined) {
        throw new Error("no socket opened");
      }
      return opened;
    },
    open: (listeners) => {
      opened = listeners;
      return {
        send: (text) => {
          sent.push(JSON.parse(text) as Record<string, unknown>);
        },
        close: () => undefined,
      };
    },
  };
}

/** A connection, welcomed as device 9 with the roster given, and its socket. */
function welcomed(roster: readonly unknown[]): {
  readonly connection: ReturnType<typeof createTogetherConnection>;
  readonly socket: ReturnType<typeof oneSocket>;
} {
  const socket = oneSocket();
  const connection = createTogetherConnection({
    credential: "c",
    openSocket: socket.open,
    monotonicMs: () => 1000,
  });
  connection.open();
  socket.listeners().onOpen();
  socket.listeners().onMessage(
    JSON.stringify({
      v: 4,
      type: "welcome",
      rights: noRight,
      tuning: startingTuning,
      seq: 4,
      memberId: 7,
      deviceId: 9,
      group: { state: "playing", positionMs: 10_000, rate: 1, fileId: 3 },
      roster,
    }),
  );
  return { connection, socket };
}

/**
 * What the session socket reported as it refused a welcome with the roster given, the connection
 * welcomed by none of it (audit-web-2026-12-08 F5).
 */
function refusalOf(roster: readonly unknown[]): string {
  const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { connection } = welcomed(roster);
  expect(connection.snapshot().roster).toEqual([]);
  const why = String(reported.mock.calls[0]?.[1]);
  reported.mockRestore();
  return why;
}

/** The roster of one member, Karl, whose one device, 13, says it plays the film as given. */
function playing(playback: Readonly<Record<string, unknown>>): readonly unknown[] {
  return [{ id: 7, name: "Karl", devices: [{ id: 13, role: "video", playback }] }];
}

/** The report of a welcome refused at a path in the playback of a roster's device. */
function refusedAt(path: string, expected: string): string {
  return `Error: the session socket refused a message: type "welcome" at roster.[].devices.[].playback.${path}: expected ${expected}`;
}

describe("a session's leader, as its roster says (D371 §1)", () => {
  it("reads which device leads and how each says it plays the film, and whether this one leads", () => {
    const { connection } = welcomed([
      {
        id: 7,
        name: "Karl",
        devices: [
          { id: 9, role: "video" },
          {
            id: 12,
            role: "video",
            isLeader: true,
            playback: {
              playbackId: 77,
              delivery: "converted",
              qualityKbps: 4200,
              linkKbps: 18_000,
            },
          },
        ],
      },
    ]);
    const snapshot = connection.snapshot();
    expect(leaderOf(snapshot)).toMatchObject({
      id: 12,
      playback: { playbackId: 77, delivery: "converted", qualityKbps: 4200, linkKbps: 18_000 },
    });
    expect(isLeaderOf(snapshot)).toBe(false);
    // A playback by a delivery this client does not know was dropped from its device alone.
    expect(refusalOf(playing({ delivery: "teleported" }))).toBe(
      refusedAt("delivery", '("direct" | "converted")'),
    );
    expect(
      isLeaderOf(
        welcomed([
          { id: 7, name: "Karl", devices: [{ id: 9, role: "video", isLeader: true }] },
        ]).connection.snapshot(),
      ),
    ).toBe(true);
    expect(leaderOf(welcomed([]).connection.snapshot())).toBeUndefined();
  });

  it("reads why the leader leads, as the server says it, of the leader alone (a debug view's)", () => {
    const snapshot = welcomed([
      {
        id: 7,
        name: "Karl",
        devices: [
          { id: 9, role: "video" }, // DeviceView's LeadsBecause is omitempty
          { id: 12, role: "video", isLeader: true, leadsBecause: "leaderGone:hidden" },
        ],
      },
    ]).connection.snapshot();
    expect(leaderOf(snapshot)?.leadsBecause).toBe("leaderGone:hidden");
    expect(snapshot.roster[0]?.devices[0]).not.toHaveProperty("leadsBecause");
  });

  it("tells the session in its state how its player plays the film, in whole numbers", () => {
    const { connection, socket } = welcomed([]);
    connection.setPlayer(() => ({
      fileId: 7,
      positionMs: 10_000,
      isPlaying: true,
      isBuffering: false,
      playback: { delivery: "converted", qualityKbps: 4200.4, linkKbps: 17_999.6 },
    }));
    connection.reportState();
    expect(socket.sent.at(-1)).toMatchObject({
      type: "state",
      playback: { delivery: "converted", qualityKbps: 4200, linkKbps: 18_000 },
    });
  });

  it("takes a seek of a group that plays on, with no leader to stand for, for a new timeline (D371 §2)", () => {
    const { connection, socket } = welcomed([]);
    socket.listeners().onMessage(
      JSON.stringify({
        v: 4,
        type: "group",
        seq: 5,
        group: {
          state: "playing",
          positionMs: 600_000,
          rate: 1,
          fileId: 3,
          event: "seeked",
          seekedFromMs: 10_000,
        },
      }),
    );
    expect(connection.snapshot().group?.positionMs).toBe(600_000);
  });
});

// A Fire TV's own controls are hidden while it is controlled, so its sound could only be changed
// after taking control back (the owner, VQ116's run): its remote shows and changes it.
describe("a film's sound between a player and its remote", () => {
  const sound: PlaybackSound = {
    isBoostOn: false,
    isLevellingOn: true,
    audioStreamId: 2,
    audioTracks: [
      { streamId: 1, language: "en", kind: "plain" },
      { streamId: 2, language: "de", containerTitle: "Director", kind: "commentary" },
    ],
    channels: [{ channel: "film", level: 0.4, isMuted: true }], // D440 §2
  };

  it("reads how each player says its film sounds, and tells the session its own", () => {
    const { connection, socket } = welcomed([
      {
        id: 7,
        name: "Karl",
        devices: [
          { id: 12, role: "video", isLeader: true, playback: { delivery: "converted", sound } },
          {
            id: 13,
            role: "video",
            playback: {
              delivery: "direct",
              sound: {
                // The server omits an empty language and a zero level.
                audioTracks: [{ streamId: 4, kind: "plain" }],
                channels: [{ channel: "film" }],
              },
            },
          },
        ],
      },
    ]);
    expect(leaderOf(connection.snapshot())?.playback?.sound).toEqual(sound);
    expect(connection.snapshot().roster[0]?.devices[1]?.playback?.sound).toEqual({
      isBoostOn: undefined,
      isLevellingOn: false,
      audioStreamId: undefined,
      audioTracks: [{ streamId: 4, language: "", kind: "plain" }],
      channels: [{ channel: "film", level: 0, isMuted: false }],
    });
    // A track of a kind this client does not know was read as plain, and a channel no player mixes
    // was dropped alone.
    expect(
      refusalOf(
        playing({ delivery: "direct", sound: { audioTracks: [{ streamId: 4, kind: "x" }] } }),
      ),
    ).toBe(refusedAt("sound.audioTracks.[].kind", '("plain" | "commentary" | "described")'));
    expect(
      refusalOf(
        playing({
          delivery: "direct",
          sound: { audioTracks: [], channels: [{ channel: "voices", level: 0.5 }] },
        }),
      ),
    ).toBe(refusedAt("sound.channels.[].channel", '"film"'));
    connection.setPlayer(() => ({
      fileId: 7,
      positionMs: 10_000,
      isPlaying: true,
      isBuffering: false,
      playback: { delivery: "converted", sound: { ...sound, isBoostOn: undefined } },
    }));
    connection.reportState();
    const told = socket.sent.at(-1)?.["playback"] as { sound?: Record<string, unknown> };
    expect(told.sound).toEqual({
      isLevellingOn: true,
      audioStreamId: 2,
      audioTracks: sound.audioTracks,
      channels: sound.channels,
    });
  });

  it("sends a remote's choice, and hands a choice made on another device to its listeners", () => {
    const { connection, socket } = welcomed([]);
    const heard: SoundChoice[] = [];
    const unsubscribe = connection.subscribeToSoundChoices((choice) => {
      heard.push(choice);
    });
    connection.chooseSound({ kind: "boost", isOn: true });
    connection.chooseSound({ kind: "audioTrack", streamId: 2 });
    connection.chooseSound({ kind: "channel", channel: "film", level: 0.3, isMuted: false });
    expect(socket.sent.filter((each) => each["type"] === "sound")).toEqual([
      { v: 4, type: "sound", sound: { kind: "boost", isOn: true } },
      { v: 4, type: "sound", sound: { kind: "audioTrack", streamId: 2 } },
      {
        v: 4,
        type: "sound",
        sound: { kind: "channel", channel: "film", level: 0.3, isMuted: false },
      },
    ]);
    const before = connection.snapshot();
    const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const hear = (sent: unknown): void => {
      socket
        .listeners()
        .onMessage(JSON.stringify({ v: 4, type: "sound", fromDeviceId: 3, sound: sent }));
    };
    hear({ kind: "levelling" });
    hear({ kind: "audioTrack", streamId: 5 });
    hear({ kind: "louder" });
    hear({ kind: "audioTrack" });
    hear({ kind: "soundOffset", ms: -250 });
    hear({ kind: "soundOffset" }); // the server omits a zero
    hear({ kind: "channel", channel: "film", level: 0.6 });
    hear({ kind: "channel", channel: "film", isMuted: true }); // the server omits a zero level
    hear({ kind: "channel", channel: "voices", level: 0.5 });
    hear({ kind: "channel", channel: "film", level: 2 });
    expect(heard).toEqual([
      { kind: "levelling", isOn: false },
      { kind: "audioTrack", streamId: 5 },
      { kind: "soundOffset", ms: -250 },
      { kind: "soundOffset", ms: 0 },
      { kind: "channel", channel: "film", level: 0.6, isMuted: false },
      { kind: "channel", channel: "film", level: 0, isMuted: true },
    ]);
    expect(connection.snapshot()).toBe(before);
    // Each choice that does not fit is refused and reported, where it was dropped unsaid.
    expect(reported.mock.calls.map((call) => String(call[1]))).toEqual(
      [
        'sound.kind: expected ("boost" | "levelling" | "audioTrack" | "soundOffset" | "soundRange" | "channel")',
        "sound.streamId: missing",
        'sound.channel: expected "film"',
        "sound.level: expected <=1",
      ].map((why) => `Error: the session socket refused a message: type "sound" at ${why}`),
    );
    reported.mockRestore();
    unsubscribe();
    hear({ kind: "boost", isOn: false });
    expect(heard).toHaveLength(6);
  });

  it("reads a device's sound range (D598 §3) and hands on a remote's choice of it", () => {
    const { connection, socket } = welcomed([
      {
        id: 7,
        name: "Karl",
        devices: [
          {
            id: 12,
            role: "video",
            isLeader: true,
            playback: { delivery: "converted", sound: { ...sound, soundRange: "night" } },
          },
          { id: 13, role: "video", playback: { delivery: "converted", sound } },
        ],
      },
    ]);
    const ranges = (connection.snapshot().roster[0]?.devices ?? []).map(
      (device) => device.playback?.sound?.soundRange,
    );
    expect(ranges).toEqual(["night", undefined]);
    // A range this client does not know was read as none.
    expect(
      refusalOf(playing({ delivery: "converted", sound: { ...sound, soundRange: "louder" } })),
    ).toBe(refusedAt("sound.soundRange", '("full" | "light" | "night")'));
    const heard: SoundChoice[] = [];
    connection.subscribeToSoundChoices((choice) => {
      heard.push(choice);
    });
    const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const sent of [
      { kind: "soundRange", range: "light" },
      { kind: "soundRange", range: "louder" },
      { kind: "soundRange" },
    ]) {
      socket
        .listeners()
        .onMessage(JSON.stringify({ v: 4, type: "sound", fromDeviceId: 3, sound: sent }));
    }
    expect(heard).toEqual([{ kind: "soundRange", range: "light" }]);
    // A range not known, or none, is refused and reported, where it was dropped unsaid.
    expect(reported.mock.calls.map((call) => String(call[1]))).toEqual(
      ['sound.range: expected ("full" | "light" | "night")', "sound.range: missing"].map(
        (why) => `Error: the session socket refused a message: type "sound" at ${why}`,
      ),
    );
    reported.mockRestore();
    connection.setPlayback(() => ({
      delivery: "converted",
      sound: { ...sound, soundRange: "full" },
    }));
    connection.reportPlayback();
    const told = socket.sent.at(-1)?.["playback"] as { sound?: Record<string, unknown> };
    expect(told.sound?.["soundRange"]).toBe("full");
  });

  it("says its playback alone, with no player, as asked (the owner, 2026-11-06)", () => {
    // A cast's receiver says it in the cast's session while it leads Watch Together: "It shouldn't
    // be watch together's business at all which TV has what offset or playback characteristics".
    const { connection, socket } = welcomed([]);
    let offsetMs = -400;
    connection.setPlayback(() => ({
      delivery: "converted",
      qualityKbps: 4000.4,
      sound: { isLevellingOn: true, audioTracks: [], soundOffsetMs: offsetMs },
    }));
    offsetMs = -450;
    connection.reportPlayback();
    const said = (): unknown[] => socket.sent.filter((each) => each["type"] === "playback");
    expect(said()).toEqual([
      {
        v: 4,
        type: "playback",
        playback: {
          delivery: "converted",
          qualityKbps: 4000,
          sound: { isLevellingOn: true, audioTracks: [], soundOffsetMs: -400 },
        },
      },
      {
        v: 4,
        type: "playback",
        playback: {
          delivery: "converted",
          qualityKbps: 4000,
          sound: { isLevellingOn: true, audioTracks: [], soundOffsetMs: -450 },
        },
      },
    ]);
    expect(socket.sent.some((each) => each["type"] === "state")).toBe(false);
    connection.setPlayback(undefined);
    connection.reportPlayback();
    expect(said()).toHaveLength(2);
  });

  it("tells its film's sound with how it plays it, as its page reads it", () => {
    let now: PlaybackSound | undefined = sound;
    const told = new PlaybackTold("converted", () => now);
    expect(told.report()).toEqual({ delivery: "converted", sound });
    now = undefined;
    expect(told.report()).toEqual({ delivery: "converted" });
  });
});

// A cast's remote shows the receiver's subtitles and its offer of the original, and chooses them
// (D440 §5), as it does its sound.
describe("what a film shows, between a player and its remote", () => {
  const picture: PlaybackPicture = {
    subtitleKey: "f7",
    subtitles: [
      { key: "s3", label: "English" },
      { key: "f7", label: "Deutsch" },
    ],
    canPlayOriginal: true,
  };

  it("reads what each player says it shows, and tells the session its own", () => {
    const { connection, socket } = welcomed([
      {
        id: 7,
        name: "Karl",
        devices: [
          { id: 12, role: "video", isLeader: true, playback: { delivery: "converted", picture } },
          {
            id: 13,
            role: "video",
            playback: { delivery: "direct", picture: {} }, // PlaybackPicture's omitempty
          },
          { id: 14, role: "video", playback: { delivery: "direct" } },
        ],
      },
    ]);
    const pictures = (connection.snapshot().roster[0]?.devices ?? []).map(
      (device) => device.playback?.picture,
    );
    expect(pictures).toEqual([
      picture,
      { subtitleKey: undefined, subtitles: [], canPlayOriginal: false },
      undefined,
    ]);
    // A subtitle offered by no key was dropped from the offer alone.
    expect(
      refusalOf(playing({ delivery: "direct", picture: { subtitles: [{ key: "", label: "x" }] } })),
    ).toBe(refusedAt("picture.subtitles.[].key", "!0"));
    connection.setPlayback(() => ({
      delivery: "converted",
      picture: { subtitles: picture.subtitles, canPlayOriginal: false },
    }));
    connection.reportPlayback();
    const told = socket.sent.at(-1)?.["playback"] as { picture?: Record<string, unknown> };
    expect(told.picture).toEqual({ subtitles: picture.subtitles, canPlayOriginal: false });
  });

  it("sends a remote's choice, and hands a choice made on another device to its listeners", () => {
    const { connection, socket } = welcomed([]);
    const heard: PictureChoice[] = [];
    const unsubscribe = connection.subscribeToPictureChoices((choice) => {
      heard.push(choice);
    });
    connection.choosePicture({ kind: "subtitles", key: "s3" });
    connection.choosePicture({ kind: "subtitles", key: undefined });
    connection.choosePicture({ kind: "original" });
    expect(socket.sent.filter((each) => each["type"] === "picture")).toEqual([
      { v: 4, type: "picture", picture: { kind: "subtitles", key: "s3" } },
      { v: 4, type: "picture", picture: { kind: "subtitles" } },
      { v: 4, type: "picture", picture: { kind: "original" } },
    ]);
    const before = connection.snapshot();
    const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const hear = (sent: unknown): void => {
      socket
        .listeners()
        .onMessage(JSON.stringify({ v: 4, type: "picture", fromDeviceId: 3, picture: sent }));
    };
    hear({ kind: "subtitles", key: "f7" });
    hear({ kind: "subtitles" }); // the server omits the key of subtitles off
    hear({ kind: "zoom" });
    hear({ kind: "original" });
    expect(heard).toEqual([
      { kind: "subtitles", key: "f7" },
      { kind: "subtitles", key: undefined },
      { kind: "original" },
    ]);
    expect(connection.snapshot()).toBe(before);
    // A kind this client does not know is refused and reported, where it was dropped unsaid.
    expect(reported.mock.calls.map((call) => String(call[1]))).toEqual([
      'Error: the session socket refused a message: type "picture" at picture.kind: expected ("subtitles" | "subtitleOffset" | "original" | "subtitleFetched")',
    ]);
    reported.mockRestore();
    unsubscribe();
    hear({ kind: "original" });
    expect(heard).toHaveLength(3);
  });

  it("reads a player's subtitle timing, and hands on a remote's timing and fetched subtitle", () => {
    const { connection, socket } = welcomed([
      {
        id: 7,
        name: "Karl",
        devices: [
          {
            id: 12,
            role: "video",
            isLeader: true,
            playback: { delivery: "converted", picture: { ...picture, subtitleOffsetMs: -1500 } },
          },
        ],
      },
    ]);
    expect(connection.snapshot().roster[0]?.devices[0]?.playback?.picture?.subtitleOffsetMs).toBe(
      -1500,
    );
    const heard: PictureChoice[] = [];
    connection.subscribeToPictureChoices((choice) => {
      heard.push(choice);
    });
    connection.choosePicture({ kind: "subtitleOffset", ms: 800 });
    connection.choosePicture({ kind: "subtitleFetched" });
    expect(socket.sent.filter((each) => each["type"] === "picture")).toEqual([
      { v: 4, type: "picture", picture: { kind: "subtitleOffset", ms: 800 } },
      { v: 4, type: "picture", picture: { kind: "subtitleFetched" } },
    ]);
    for (const sent of [
      { kind: "subtitleOffset", ms: 1200 },
      { kind: "subtitleOffset" }, // the server omits a zero
      { kind: "subtitleFetched" },
    ]) {
      socket
        .listeners()
        .onMessage(JSON.stringify({ v: 4, type: "picture", fromDeviceId: 3, picture: sent }));
    }
    expect(heard).toEqual([
      { kind: "subtitleOffset", ms: 1200 },
      { kind: "subtitleOffset", ms: 0 },
      { kind: "subtitleFetched" },
    ]);
  });

  it("tells what its film shows with how it plays it, as its page reads it", () => {
    let now: PlaybackPicture | undefined = picture;
    const told = new PlaybackTold("converted", undefined, () => now);
    expect(told.report()).toEqual({ delivery: "converted", picture });
    now = undefined;
    expect(told.report()).toEqual({ delivery: "converted" });
  });
});

describe("a leader's reports (D587 §1)", () => {
  /** The states sent in the 10 s after a welcome, as device 9, by a player that plays or not. */
  function statesAfterWelcome(roster: readonly unknown[], isPlaying: boolean): number {
    vi.useFakeTimers();
    try {
      const { connection, socket } = welcomed(roster);
      connection.setPlayer(() => ({
        fileId: 3,
        positionMs: 10_000,
        isPlaying,
        isBuffering: false,
      }));
      const states = (): number => socket.sent.filter((each) => each["type"] === "state").length;
      const welcomedWith = states();
      vi.advanceTimersByTime(2 * leaderStateEveryMs);
      connection.close();
      return states() - welcomedWith;
    } finally {
      vi.useRealTimers();
    }
  }
  const leading = [{ id: 7, name: "Karl", devices: [{ id: 9, role: "video", isLeader: true }] }];
  const following = [
    {
      id: 7,
      name: "Karl",
      devices: [
        { id: 9, role: "video" },
        { id: 12, role: "video", isLeader: true },
      ],
    },
  ];

  it("says where it plays every 5 s while it leads and plays, so a report placed late is soon outweighed", () => {
    expect(leaderStateEveryMs).toBe(5_000);
    expect(statesAfterWelcome(leading, true)).toBe(2);
  });

  it("says nothing more while it follows, or while its player does not play", () => {
    expect(statesAfterWelcome(following, true)).toBe(0);
    expect(statesAfterWelcome(leading, false)).toBe(0);
  });
});
