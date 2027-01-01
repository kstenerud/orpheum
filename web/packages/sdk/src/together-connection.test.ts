// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTogetherConnection,
  expectedGroupPositionMs,
  longestReconnectWaitMs,
  pingEveryMs,
  stateEveryMs,
  castReportEveryMs,
  youngPingEveryMs,
  youngPings,
} from "./together-connection.ts";
import {
  coreProtocolVersion,
  readTogetherMessage,
  startingTuning,
  type TogetherSocketListeners,
  noRight,
} from "./together.ts";

/** A stand-in for the server's end of each socket the connection opens. */
interface FakeSockets {
  readonly opened: TogetherSocketListeners[];
  /** Every message sent on every socket, parsed. */
  readonly sent: Record<string, unknown>[];
  readonly closedHere: number[];
  readonly open: (listeners: TogetherSocketListeners) => {
    send: (text: string) => void;
    close: () => void;
  };
}

function fakeSockets(): FakeSockets {
  const opened: TogetherSocketListeners[] = [];
  const sent: Record<string, unknown>[] = [];
  const closedHere: number[] = [];
  return {
    opened,
    sent,
    closedHere,
    open: (listeners) => {
      opened.push(listeners);
      const index = opened.length - 1;
      return {
        send: (text) => {
          sent.push(JSON.parse(text) as Record<string, unknown>);
        },
        close: () => {
          closedHere.push(index);
        },
      };
    },
  };
}

const welcome = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 4,
  sessionId: 1,
  memberId: 7,
  deviceId: 9,
  group: { state: "paused", positionMs: 1000, rate: 1, fileId: 3 },
  roster: [{ id: 7, name: "Gran", devices: [{ id: 9, role: "video" }] }],
};

let monotonicNowMs = 0;
const monotonicMs = (): number => monotonicNowMs;
beforeEach(() => {
  vi.useFakeTimers();
  monotonicNowMs = 1000.4;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a device's connection to its session (cut-a §5.1)", () => {
  it("says hello with the credential, never in an address, and keeps the welcome", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "membership",
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(sockets.sent[0]).toEqual({
      protocolVersion: coreProtocolVersion,
      type: "hello",
      channel: "together",
      credential: "membership",
      sessionToken: "session",
      role: "video",
      canSetRate: true,
    });
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    expect(connection.snapshot()).toMatchObject({
      status: "connected",
      memberId: 7,
      isHost: false,
      group: { state: "paused", positionMs: 1000, fileId: 3 },
      groupReceivedMonoMs: 1000,
      roster: [{ id: 7, name: "Gran", isHost: false }],
    });
  });

  it("keeps the timeline first heard while the group plays on, and takes a new one when it changes", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    const socket = sockets.opened[0]!;
    socket.onOpen();
    socket.onMessage(JSON.stringify(welcome));
    const playing = { state: "playing", positionMs: 10_000, rate: 1, fileId: 3 };
    monotonicNowMs = 2000;
    socket.onMessage(
      JSON.stringify({
        type: "group",
        seq: 2,
        group: { ...playing, event: "leaderPlays" },
      }),
    );
    // Three seconds on, a play told again, its position late by its own delay on the way.
    monotonicNowMs = 5000;
    socket.onMessage(
      JSON.stringify({
        type: "group",
        seq: 3,
        group: { ...playing, positionMs: 12_900, event: "played", byMemberId: 9 },
      }),
    );
    expect(connection.snapshot()).toMatchObject({
      group: { positionMs: 10_000, event: "played", byMemberId: 9 },
      groupReceivedMonoMs: 2000,
    });
    // A pause is a new timeline.
    monotonicNowMs = 6000;
    socket.onMessage(
      JSON.stringify({
        type: "group",
        seq: 4,
        group: { ...playing, state: "paused", positionMs: 14_000, rate: 1, fileId: 0 },
      }),
    );
    expect(connection.snapshot()).toMatchObject({
      group: { positionMs: 14_000 },
      groupReceivedMonoMs: 6000,
    });
  });

  it("places a playing group by the pong with the shortest round trip, noting each pong (D264)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    const socket = sockets.opened[0]!;
    socket.onOpen();
    socket.onMessage(JSON.stringify(welcome));
    const playing = { state: "playing", positionMs: 10_000, rate: 1, fileId: 3 };
    // Its group message waited 200 ms in a full queue on the way: it says 10 s at 10.2 s.
    monotonicNowMs = 2000;
    const pingsBefore = sockets.sent.filter((each) => each["type"] === "ping").length;
    socket.onMessage(JSON.stringify({ type: "group", seq: 2, group: playing }));
    // A new timeline is pinged for at once.
    expect(sockets.sent.filter((each) => each["type"] === "ping")).toHaveLength(pingsBefore + 1);
    // A pong sent at 2100, back at 2180 with the group at 10.14 s: 40 ms each way.
    monotonicNowMs = 2180;
    socket.onMessage(
      JSON.stringify({
        type: "pong",
        tMono: 2100,
        group: { ...playing, positionMs: 10_240 },
      }),
    );
    expect(connection.snapshot()).toMatchObject({
      group: { positionMs: 10_240 },
      groupReceivedMonoMs: 2180,
      groupPlacedByRttMs: 80,
    });
    expect(sockets.sent.filter((each) => each["type"] === "note").at(-1)).toMatchObject({
      // From 10.18 s, where the group message put it with no round trip yet measured, to 10.28 s.
      note: { kind: "ponged", roundTripMs: 80, aheadOfExpectedMs: 100, why: "placed" },
    });
    // A longer round trip places nothing; a pong of another timeline neither.
    monotonicNowMs = 3500;
    socket.onMessage(
      JSON.stringify({
        type: "pong",
        tMono: 3000,
        group: { ...playing, positionMs: 11_100 },
      }),
    );
    socket.onMessage(
      JSON.stringify({ type: "pong", tMono: 3490, group: { ...playing, fileId: 8 } }),
    );
    expect(connection.snapshot()).toMatchObject({
      group: { positionMs: 10_240, fileId: 3 },
      groupPlacedByRttMs: 80,
    });
    // The longer one is noted with where it said the group is: 11.35 s, against 11.6 s expected,
    // within what the two placings may be off together, 250 ms and 40 ms (D587 §4).
    // The other timeline's says nothing of this one.
    expect(
      sockets.sent.filter((each) => each["type"] === "note").map((each) => each["note"]),
    ).toEqual([
      { kind: "ponged", roundTripMs: 80, aheadOfExpectedMs: 100, why: "placed" },
      { kind: "ponged", roundTripMs: 500, aheadOfExpectedMs: -250, why: "kept" },
    ]);
    // A new timeline is placed by its group message again, until a pong places it.
    monotonicNowMs = 4000;
    socket.onMessage(JSON.stringify({ type: "group", seq: 3, group: { ...playing, fileId: 8 } }));
    expect(connection.snapshot().groupPlacedByRttMs).toBeUndefined();
  });

  it("lets a placing age, so a pong whose round trip is a little longer places the group minutes later (D268 §1)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    const socket = sockets.opened[0]!;
    socket.onOpen();
    socket.onMessage(JSON.stringify(welcome));
    const playing = { state: "playing", positionMs: 10_000, rate: 1, fileId: 3 };
    monotonicNowMs = 2000;
    socket.onMessage(JSON.stringify({ type: "group", seq: 2, group: playing }));
    monotonicNowMs = 2040;
    socket.onMessage(JSON.stringify({ type: "pong", tMono: 2000, group: playing }));
    expect(connection.snapshot().groupPlacedByRttMs).toBe(40);
    // A minute on, 60 ms against 40: off by 30 ms, against 20 ms and 3 ms of age. Kept. Each pong
    // says the group where the first placed it, answered halfway along its round trip.
    monotonicNowMs = 62_040;
    socket.onMessage(
      JSON.stringify({
        type: "pong",
        tMono: 61_980,
        group: { ...playing, positionMs: 69_990 },
      }),
    );
    expect(connection.snapshot().groupPlacedByRttMs).toBe(40);
    // Seven minutes on, 21 ms of age: the 60 ms pong places it.
    monotonicNowMs = 422_040;
    socket.onMessage(
      JSON.stringify({
        type: "pong",
        tMono: 421_980,
        group: { ...playing, positionMs: 429_990 },
      }),
    );
    expect(connection.snapshot()).toMatchObject({
      groupPlacedByRttMs: 60,
      groupReceivedMonoMs: 422_040,
    });
  });

  it("takes the group moved where a pong cannot agree with its placing, though its round trip is longer (D587 §4)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    const socket = sockets.opened[0]!;
    socket.onOpen();
    socket.onMessage(JSON.stringify(welcome));
    const playing = { state: "playing", positionMs: 10_000, rate: 1, fileId: 3 };
    monotonicNowMs = 2000;
    socket.onMessage(JSON.stringify({ type: "group", seq: 2, group: playing }));
    monotonicNowMs = 2040;
    socket.onMessage(JSON.stringify({ type: "pong", tMono: 2000, group: playing }));
    // Placed at 10 s as of 2020. 5 s on, 60 ms its round trip: 30 ms off where it is expected, within
    // the 30 ms and 20 ms the two placings may be off. Kept.
    monotonicNowMs = 7040;
    socket.onMessage(
      JSON.stringify({
        type: "pong",
        tMono: 6980,
        group: { ...playing, positionMs: 15_020 },
      }),
    );
    expect(connection.snapshot()).toMatchObject({
      group: { positionMs: 10_000 },
      groupPlacedByRttMs: 40,
    });
    // The server moved its group 245 ms on, its leader's report placed late corrected: placed anew.
    monotonicNowMs = 12_040;
    socket.onMessage(
      JSON.stringify({
        type: "pong",
        tMono: 11_980,
        group: { ...playing, positionMs: 20_235 },
      }),
    );
    expect(connection.snapshot()).toMatchObject({
      group: { positionMs: 20_235 },
      groupReceivedMonoMs: 12_040,
      groupPlacedByRttMs: 60,
    });
  });

  it("holds a group within 100 ms over two hours on a clock running 100 ppm fast (D268 §1)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    const socket = sockets.opened[0]!;
    socket.onOpen();
    socket.onMessage(JSON.stringify(welcome));
    // The device's clock at the server's time realMs: 100 ppm fast.
    const deviceMs = (realMs: number): number => 1000 + realMs * 1.0001;
    const playingAt = (positionMs: number): Record<string, unknown> => ({
      state: "playing",
      positionMs,
      rate: 1,
      fileId: 3,
    });
    monotonicNowMs = deviceMs(0);
    socket.onMessage(JSON.stringify({ type: "group", seq: 2, group: playingAt(0) }));
    const twoHoursMs = 2 * 60 * 60 * 1000;
    for (let realMs = 0, index = 0; realMs < twoHoursMs; realMs += pingEveryMs, index++) {
      // The shortest round trip comes first; the later ones are 40 to 80 ms, each way alike.
      const rttMs = index === 0 ? 20 : 40 + ((index * 17) % 41);
      monotonicNowMs = deviceMs(realMs + rttMs);
      socket.onMessage(
        JSON.stringify({
          type: "pong",
          tMono: Math.round(deviceMs(realMs)),
          group: playingAt(realMs + rttMs / 2),
        }),
      );
    }
    monotonicNowMs = deviceMs(twoHoursMs);
    const offMs =
      (expectedGroupPositionMs(connection.snapshot(), monotonicNowMs) ?? 0) - twoHoursMs;
    // Placed once by the first pong, it would be 720 ms ahead.
    expect(Math.abs(offMs)).toBeLessThan(100);
  });

  it("pings a new timeline each second until youngPings are answered, one at a time (D268 §1)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    const socket = sockets.opened[0]!;
    socket.onOpen();
    socket.onMessage(JSON.stringify(welcome));
    monotonicNowMs = 1100;
    socket.onMessage(JSON.stringify({ type: "pong", tMono: 1000 }));
    const pings = (): number => sockets.sent.filter((each) => each["type"] === "ping").length;
    const before = pings();
    const playing = { state: "playing", positionMs: 10_000, rate: 1, fileId: 3 };
    socket.onMessage(JSON.stringify({ type: "group", seq: 2, group: playing }));
    expect(pings()).toBe(before + 1);
    // Unanswered, the next waits: a link slower than a second never counts it as unanswered.
    vi.advanceTimersByTime(youngPingEveryMs);
    expect(pings()).toBe(before + 1);
    for (let answered = 1; answered < youngPings + 2; answered++) {
      socket.onMessage(JSON.stringify({ type: "pong", tMono: 1100, group: playing }));
      vi.advanceTimersByTime(youngPingEveryMs);
    }
    expect(pings()).toBe(before + youngPings);
  });

  it("places nothing, and notes nothing of it, on a voice device, which plays nothing", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      role: "panel",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    const socket = sockets.opened[0]!;
    socket.onOpen();
    socket.onMessage(JSON.stringify(welcome));
    const playing = { state: "playing", positionMs: 10_000, rate: 1, fileId: 3 };
    monotonicNowMs = 2000;
    socket.onMessage(JSON.stringify({ type: "group", seq: 2, group: playing }));
    monotonicNowMs = 2180;
    socket.onMessage(JSON.stringify({ type: "pong", tMono: 2100, group: playing }));
    expect(sockets.sent.filter((each) => each["type"] === "note")).toEqual([]);
  });

  it("follows the group by the welcome's tuning, the starting one until a welcome, and refuses a welcome whose tuning lacks a field (D250 §1; audit-web-2026-12-08 F5)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    expect(connection.snapshot().tuning).toEqual(startingTuning);
    sockets.opened[0]!.onOpen();
    const tuning = {
      leaveDriftUpToMs: 750,
      nudgeMostPercent: 5,
      seekDriftBeyondMs: 4000,
      seekOnlyLeaveDriftUpToMs: 500,
      receiverLeaveDriftUpToMs: 2500,
      catchUpBufferPercent: 60,
      settleAfterChangeMs: 450,
      shouldNudgeKeepPitch: false,
      shouldCancelMicrophoneEcho: true,
      shouldBrowserLevelMicrophone: false,
    };
    sockets.opened[0]!.onMessage(JSON.stringify({ ...welcome, tuning }));
    expect(connection.snapshot().tuning).toEqual(tuning);
    // A tuning without every field was filled from the starting one; the server sends them all.
    const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
    sockets.opened[0]!.onMessage(JSON.stringify({ ...welcome, tuning: { nudgeMostPercent: 20 } }));
    expect(connection.snapshot().tuning).toEqual(tuning);
    expect(String(reported.mock.calls[0]?.[1])).toBe(
      'Error: the session socket refused a message: type "welcome" at tuning.leaveDriftUpToMs: missing',
    );
    reported.mockRestore();
  });

  it("pings at once and every so often, keeping the shortest round trip it measured", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    expect(sockets.sent.at(-1)).toEqual({ type: "ping", tMono: 1000 });
    monotonicNowMs = 1120;
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "pong", tMono: 1000 }));
    vi.advanceTimersByTime(pingEveryMs);
    expect(sockets.sent.at(-1)).toMatchObject({ type: "ping" });
    monotonicNowMs = 1300;
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "pong", tMono: 1250 }));
    monotonicNowMs = 1500;
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "pong", tMono: 1300 }));
    expect(connection.snapshot().minimumRttMs).toBe(50);
  });

  it("reports the player's state in whole numbers when welcomed, when asked, and every minute", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    connection.setPlayer(() => ({
      fileId: 7,
      positionMs: 1234.6,
      isPlaying: true,
      isBuffering: false,
    }));
    connection.reportState(); // not yet welcomed: nothing goes
    sockets.opened[0]!.onOpen();
    expect(sockets.sent.filter((each) => each["type"] === "state")).toEqual([]);
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const states = (): Record<string, unknown>[] =>
      sockets.sent.filter((each) => each["type"] === "state");
    expect(states()).toEqual([
      {
        type: "state",
        fileId: 7, // the film its player has, by which it contends for the lead (D374 §1)
        positionMs: 1235,
        tMono: 1000,
        isPlaying: true,
        isBuffering: false,
        rttMs: 0,
      },
    ]);
    connection.reportState();
    expect(states()).toHaveLength(2);
    for (let elapsedMs = 0; elapsedMs < stateEveryMs; elapsedMs += pingEveryMs) {
      sockets.opened[0]!.onMessage(JSON.stringify({ type: "pong", tMono: 1000 })); // alive
      vi.advanceTimersByTime(pingEveryMs);
    }
    expect(states()).toHaveLength(3);
  });
});

describe("a connection given its own report interval (D555 §3)", () => {
  it("reports the player's state each stateEveryMs it is given", () => {
    vi.useFakeTimers();
    try {
      const sockets = fakeSockets();
      const connection = createTogetherConnection({
        credential: "c",
        openSocket: sockets.open,
        monotonicMs,
        stateEveryMs: castReportEveryMs,
      });
      connection.open();
      connection.setPlayer(() => ({
        fileId: 7,
        positionMs: 0,
        isPlaying: false,
        isBuffering: false,
      }));
      sockets.opened[0]!.onOpen();
      sockets.opened[0]!.onMessage(JSON.stringify(welcome));
      const states = (): number => sockets.sent.filter((each) => each["type"] === "state").length;
      const welcomed = states();
      vi.advanceTimersByTime(castReportEveryMs - 1);
      expect(states()).toBe(welcomed);
      vi.advanceTimersByTime(1);
      expect(states()).toBe(welcomed + 1);
      vi.advanceTimersByTime(castReportEveryMs * 2);
      expect(states()).toBe(welcomed + 3);
      connection.close();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("closing and opening again, as a screen does when it remounts", () => {
  it("connects afresh, and a closed socket's last words start nothing", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    connection.close();
    connection.open();
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(longestReconnectWaitMs);
    expect(sockets.opened).toHaveLength(2);
    expect(connection.snapshot().status).toBe("connecting");
    sockets.opened[1]!.onOpen();
    sockets.opened[1]!.onMessage(JSON.stringify(welcome));
    expect(connection.snapshot().status).toBe("connected");
  });
});

describe("reading the server's messages", () => {
  it("reads a group whose zeros the server left out (GroupView's omitempty), and refuses whole one without what it always sends (audit-web-2026-12-08 F5)", () => {
    expect(
      readTogetherMessage(
        '{"v":3,"type":"group","seq":3,"group":{"state":"idle","positionMs":0,"rate":1,"fileId":0}}',
      ),
    ).toEqual({
      outcome: "read",
      message: {
        type: "group",
        seq: 3,
        group: {
          state: "idle",
          positionMs: 0,
          rate: 1,
          fileId: 0,
          seekedFromMs: 0,
          isHeldPlaying: false,
        },
      },
    });
    // A group without its position, rate and file was read as at 0, rate 1, playing nothing.
    expect(readTogetherMessage('{"v":3,"type":"group","seq":3,"group":{"state":"idle"}}')).toEqual({
      outcome: "refused",
      why: 'type "group" at group.positionMs: missing',
    });
    expect(
      readTogetherMessage(
        '{"type":"group","group":{"state":"Dancing","positionMs":0,"rate":1,"fileId":0}}',
      ),
    ).toEqual({
      outcome: "refused",
      why: 'type "group" at group.state: expected ("idle" | "waiting" | "paused" | "playing")',
    });
    expect(readTogetherMessage("not json")).toEqual({ outcome: "refused", why: "not JSON" });
    expect(readTogetherMessage('{"type":"rtc","sdp":"x"}')).toEqual({
      outcome: "refused",
      why: 'type "rtc" at fromDeviceId: missing',
    });
    // A kind this client does not use is passed over, as before: no refusal.
    expect(readTogetherMessage('{"type":"aNewerKind"}')).toEqual({
      outcome: "unknown",
      type: "aNewerKind",
    });
  });

  it("reads an event, a device's status and a cast's state this client does not know as none, as a newer server may send", () => {
    const device = { id: 4, role: "video", status: "dreaming", castState: "orbiting" };
    const read = readTogetherMessage(
      JSON.stringify({ type: "roster", roster: [{ id: 1, name: "A", devices: [device] }] }),
    );
    expect(read).toEqual({
      outcome: "read",
      message: {
        type: "roster",
        roster: [
          {
            ...{ id: 1, name: "A", joinOrder: 0, isHost: false },
            devices: [
              {
                id: 4,
                role: "video",
                isBuffering: false,
                status: undefined,
                isLeader: false,
                isCatchingUp: false,
                isLinkPoor: false,
                isSendingVoice: false,
                isCastee: false,
                castState: undefined,
              },
            ],
          },
        ],
        isOpen: false,
      },
    });
    expect(
      readTogetherMessage(
        '{"type":"group","group":{"state":"paused","positionMs":5,"rate":1,"fileId":2,"event":"danced"}}',
      ),
    ).toMatchObject({ outcome: "read", message: { group: { state: "paused", event: undefined } } });
  });

  it("refuses whole a roster with a member the server would never send, where it once dropped the member alone (audit-web-2026-12-08 F5)", () => {
    expect(
      readTogetherMessage(JSON.stringify({ type: "roster", roster: [{ id: 1, devices: [] }] })),
    ).toEqual({ outcome: "refused", why: 'type "roster" at roster.[].name: missing' });
  });

  it("reads the title the group's film plays as, the one its host opened it from (B0 question 20)", () => {
    expect(
      readTogetherMessage(
        '{"type":"group","group":{"state":"playing","positionMs":0,"rate":1,"fileId":20,"itemId":2020}}',
      ),
    ).toMatchObject({ outcome: "read", message: { group: { fileId: 20, itemId: 2020 } } });
    expect(
      readTogetherMessage(
        '{"type":"group","group":{"state":"playing","positionMs":0,"rate":1,"fileId":20}}',
      ),
    ).not.toHaveProperty("message.group.itemId"); // GroupView's ItemID is omitempty
  });

  it("reads a cast's end by its reason, and the gone movedHere, which no receiver now sends, as gone (D446 §4)", () => {
    expect(readTogetherMessage('{"type":"ended","reason":"takenBack"}')).toEqual({
      outcome: "read",
      message: { type: "ended", reason: "takenBack" },
    });
    expect(readTogetherMessage('{"type":"ended","reason":"movedHere"}')).toEqual({
      outcome: "read",
      message: { type: "ended", reason: "gone" },
    });
  });

  it("reads where a castee that ended its cast itself said its film stood, and keeps it with the end (D675 §9)", () => {
    const said =
      '{"type":"ended","reason":"receiverRefusedForVersion","place":{"positionMs":40500,"isPaused":true}}';
    expect(readTogetherMessage(said)).toEqual({
      outcome: "read",
      message: {
        type: "ended",
        reason: "receiverRefusedForVersion",
        place: { positionMs: 40_500, isPaused: true },
      },
    });
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]?.onOpen();
    sockets.opened[0]?.onMessage(said);
    expect(connection.snapshot()).toMatchObject({
      status: "ended",
      endReason: "receiverRefusedForVersion",
      endPlace: { positionMs: 40_500, isPaused: true },
    });
  });

  it("refuses whole a message that does not fit, reporting each kind of failure once, naming no value in it, and acting on none (audit-web-2026-12-08 F5)", () => {
    const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const before = connection.snapshot();
    const secretRoster = JSON.stringify({
      type: "roster",
      roster: [{ id: 1, name: "secret-name", devices: "secret-device" }],
    });
    sockets.opened[0]!.onMessage(secretRoster);
    sockets.opened[0]!.onMessage(secretRoster);
    sockets.opened[0]!.onMessage('{"type":"group","seq":9,"group":{"state":"playing"}}');
    expect(connection.snapshot()).toBe(before);
    const lines = reported.mock.calls.map((call) => String(call[1]));
    expect(lines).toEqual([
      'Error: the session socket refused a message: type "roster" at roster.[].devices: expected Array',
      'Error: the session socket refused a message: type "group" at group.positionMs: missing',
    ]);
    expect(lines.join(" ")).not.toContain("secret");
    reported.mockRestore();
  });
});

describe("voice signalling on the session socket (D193 §4)", () => {
  /** A connection in role, opened and welcomed as device 9 of member 7. */
  function welcomed(role?: "panel" | "both"): {
    readonly sockets: FakeSockets;
    readonly connection: ReturnType<typeof createTogetherConnection>;
  } {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      role,
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    return { sockets, connection };
  }

  it("says hello in the role it was given, a voice device claiming no player's rate", () => {
    const { sockets, connection } = welcomed("panel");
    expect(sockets.sent[0]).toEqual({
      protocolVersion: coreProtocolVersion,
      type: "hello",
      channel: "together",
      credential: "c",
      role: "panel",
    });
    expect(connection.snapshot().deviceId).toBe(9);
    expect(welcomed("both").sockets.sent[0]).toMatchObject({ role: "both", canSetRate: true });
  });

  it("sends signalling to the device it names, and hands what others send to its listeners", () => {
    const { sockets, connection } = welcomed("panel");
    const heard: unknown[] = [];
    const unsubscribe = connection.subscribeToVoiceSignals((fromDeviceId, signal) => {
      heard.push({ fromDeviceId, signal });
    });
    const before = connection.snapshot();
    connection.sendVoiceSignal(12, { sdp: "offer" });
    connection.sendVoiceSignal(12, { candidate: '{"candidate":"c1"}' });
    expect(sockets.sent.filter((each) => each["type"] === "rtc")).toEqual([
      { type: "rtc", toDeviceId: 12, sdp: "offer" },
      { type: "rtc", toDeviceId: 12, candidate: '{"candidate":"c1"}' },
    ]);
    sockets.opened[0]!.onMessage('{"v":3,"type":"rtc","fromDeviceId":12,"sdp":"answer"}');
    sockets.opened[0]!.onMessage('{"v":3,"type":"rtc","fromDeviceId":12,"candidate":"c2"}');
    expect(heard).toEqual([
      { fromDeviceId: 12, signal: { sdp: "answer" } },
      { fromDeviceId: 12, signal: { candidate: "c2" } },
    ]);
    expect(connection.snapshot()).toBe(before);
    unsubscribe();
    sockets.opened[0]!.onMessage('{"v":3,"type":"rtc","fromDeviceId":12,"sdp":"again"}');
    expect(heard).toHaveLength(2);
  });

  it("reads an rtc message's sender and signalling, and none that says nothing", () => {
    expect(readTogetherMessage('{"v":3,"type":"rtc","fromDeviceId":4,"sdp":"s"}')).toEqual({
      outcome: "read",
      message: { type: "rtc", fromDeviceId: 4, signal: { sdp: "s" } },
    });
    expect(readTogetherMessage('{"type":"rtc","fromDeviceId":4,"candidate":"c"}')).toEqual({
      outcome: "read",
      message: { type: "rtc", fromDeviceId: 4, signal: { candidate: "c" } },
    });
    expect(readTogetherMessage('{"type":"rtc","fromDeviceId":4}')).toEqual({
      outcome: "refused",
      why: 'type "rtc" at the message: expected check',
    });
  });
});
