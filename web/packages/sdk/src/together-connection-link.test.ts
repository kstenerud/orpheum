// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "./together.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTogetherConnection, reconnectWaitMs } from "./together-connection.ts";
import { linkLookEveryMs } from "./together-link.ts";
import type { PlayerState } from "./together-notes.ts";
import type { TogetherSocketListeners } from "./together.ts";

/** A stand-in for the server's end of each socket: what was opened, and every message sent, parsed. */
function fakeSockets(): {
  readonly opened: TogetherSocketListeners[];
  readonly sent: Record<string, unknown>[];
  readonly open: (listeners: TogetherSocketListeners) => {
    send: (text: string) => void;
    close: () => void;
  };
} {
  const opened: TogetherSocketListeners[] = [];
  const sent: Record<string, unknown>[] = [];
  return {
    opened,
    sent,
    open: (listeners) => {
      opened.push(listeners);
      return {
        send: (text) => {
          sent.push(JSON.parse(text) as Record<string, unknown>);
        },
        close: () => undefined,
      };
    },
  };
}

const monotonicMs = (): number => 1000;

/** A welcome of member 7's device 9, its session playing film 3. */
const welcome = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 4,
  sessionId: 1,
  memberId: 7,
  deviceId: 9,
  group: { state: "playing", positionMs: 1000, rate: 1, fileId: 3 },
  roster: [{ id: 7, name: "Gran", devices: [{ id: 9, role: "video" }] }],
};

const playing: PlayerState = { fileId: 3, positionMs: 1000, isPlaying: true, isBuffering: false };
const stalled: PlayerState = { ...playing, isPlaying: false, isBuffering: true };

/**
 * A connection welcomed into a playing session, its player read from player(); the links it said; and
 * looks(n), n of its looks at its link going by, each answered by a pong, so its socket lives on.
 */
function welcomed(player: () => PlayerState): {
  readonly links: () => unknown[];
  readonly looks: (count: number) => void;
  readonly sockets: ReturnType<typeof fakeSockets>;
  readonly connection: ReturnType<typeof createTogetherConnection>;
} {
  const sockets = fakeSockets();
  const connection = createTogetherConnection({
    credential: "c",
    openSocket: sockets.open,
    monotonicMs,
  });
  connection.open();
  connection.setPlayer(player);
  sockets.opened[0]!.onOpen();
  sockets.opened[0]!.onMessage(JSON.stringify(welcome));
  const links = (): unknown[] =>
    sockets.sent.filter((each) => each["type"] === "link").map((each) => each["link"]);
  const looks = (count: number): void => {
    for (let look = 0; look < count; look += 1) {
      vi.advanceTimersByTime(linkLookEveryMs);
      sockets.opened.at(-1)!.onMessage(JSON.stringify({ type: "pong", tMono: 1000 }));
    }
  };
  return { links, looks, sockets, connection };
}

describe("a device's own judgement of its link (D740 §10)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says its link is poor once its film has stalled through two looks, and fine after four clear ones", () => {
    let player = playing;
    const { links, looks } = welcomed(() => player);
    looks(1);
    player = stalled;
    looks(1);
    expect(links()).toEqual([]); // one look stalled is a moment's burst
    looks(1);
    expect(links()).toEqual(["poor"]);
    looks(3);
    expect(links()).toEqual(["poor"]); // said once, not at each look
    player = playing;
    looks(3);
    expect(links()).toEqual(["poor"]);
    looks(1);
    expect(links()).toEqual(["poor", "fine"]);
  });

  it("counts no stall before its film has played, nor while its group does not play", () => {
    let player = stalled; // its first load
    const { links, looks, sockets } = welcomed(() => player);
    looks(4);
    expect(links()).toEqual([]);
    player = playing;
    looks(1);
    sockets.opened[0]!.onMessage(
      JSON.stringify({ type: "group", seq: 5, group: { ...welcome.group, state: "waiting" } }),
    );
    player = stalled;
    looks(4);
    expect(links()).toEqual([]);
  });

  it("counts no stall as its film loads again after a cast of it ends, its page having played none (the owner, staging, 2026-12-22)", () => {
    let player: PlayerState = playing;
    const { links, looks } = welcomed(() => player);
    looks(1);
    player = { fileId: 0, positionMs: 0, isPlaying: false, isBuffering: false }; // cast
    looks(2);
    player = stalled; // loading again, the cast stopped
    looks(3);
    expect(links()).toEqual([]);
    player = playing;
    looks(1);
    player = stalled;
    looks(2);
    expect(links()).toEqual(["poor"]); // a stall once it plays again still counts
  });

  it("says poor where another measure, its voice's, judges it so, and again on each new connection", () => {
    const { links, sockets, connection } = welcomed(() => playing);
    connection.setLink("poor");
    connection.setLink("poor");
    expect(links()).toEqual(["poor"]);
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(reconnectWaitMs(0));
    sockets.opened[1]!.onOpen();
    sockets.opened[1]!.onMessage(JSON.stringify(welcome));
    expect(links()).toEqual(["poor", "poor"]);
    connection.setLink("fine");
    expect(links()).toEqual(["poor", "poor", "fine"]);
  });
});

describe("a device's word that its voice sends (D867 §12)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says it only as it changes, again on each new connection, and reads the others' in the roster", () => {
    const { sockets, connection } = welcomed(() => playing);
    const said = (): unknown[] =>
      sockets.sent
        .filter((each) => each["type"] === "voiceSending")
        .map((each) => each["isSendingVoice"] ?? false);
    connection.setSendingVoice(false);
    expect(said()).toEqual([]); // a new device sends nothing until it says
    connection.setSendingVoice(true);
    connection.setSendingVoice(true);
    expect(said()).toEqual([true]);
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(reconnectWaitMs(0));
    sockets.opened[1]!.onOpen();
    sockets.opened[1]!.onMessage(JSON.stringify(welcome));
    expect(said()).toEqual([true, true]);
    connection.setSendingVoice(false);
    expect(said()).toEqual([true, true, false]);
    const devices = [{ id: 9, role: "video", isSendingVoice: true }];
    const roster = [{ id: 7, name: "Gran", devices }];
    sockets.opened[1]!.onMessage(JSON.stringify({ type: "roster", roster }));
    expect(connection.snapshot().roster[0]?.devices[0]?.isSendingVoice).toBe(true);
  });
});

describe("a device's word on the cast its browser makes (D871 §8)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says it only as it changes, cut to a name's length, and again on each new connection", () => {
    const { sockets, connection } = welcomed(() => playing);
    const said = (): unknown[] =>
      sockets.sent
        .filter((each) => each["type"] === "casting")
        .map((each) => each["casting"] ?? "none");
    connection.setCasting(undefined);
    connection.setCasting({ kind: "googleCast", receiverName: "  " });
    expect(said()).toEqual([]); // a new device casts nothing until it says, and an unnamed device is none
    connection.setCasting({ kind: "googleCast", receiverName: "the TV" });
    connection.setCasting({ kind: "googleCast", receiverName: "the TV" });
    expect(said()).toEqual([{ kind: "googleCast", receiverName: "the TV" }]);
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(reconnectWaitMs(0));
    sockets.opened[1]!.onOpen();
    sockets.opened[1]!.onMessage(JSON.stringify(welcome));
    connection.setCasting({ kind: "airPlay" });
    connection.setCasting(undefined);
    connection.setCasting({ kind: "googleCast", receiverName: "x".repeat(150) });
    expect(said()).toEqual([
      { kind: "googleCast", receiverName: "the TV" },
      { kind: "googleCast", receiverName: "the TV" },
      { kind: "airPlay" },
      "none",
      { kind: "googleCast", receiverName: "x".repeat(100) },
    ]);
  });
});
