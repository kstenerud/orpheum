// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "./together.ts";
import { describe, expect, it, vi } from "vitest";

import { castReportEveryMs, createTogetherConnection } from "./together-connection.ts";
import { startingSnapshot } from "./together-connection-snapshot.ts";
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

/** A welcome of member 7's device 9, its session paused. */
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

describe("what a device's state tells its session of its player (cut-a §5.1)", () => {
  it("tells the group, in its state, that even its lowest quality cannot keep up, and when it can again (D247 §8)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    connection.setPlayer(() => ({ fileId: 7, positionMs: 0, isPlaying: false, isBuffering: true }));
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const lastState = (): Record<string, unknown> | undefined =>
      sockets.sent.filter((each) => each["type"] === "state").at(-1);
    connection.setCannotKeepUp({ linkKbps: 612.4, lowestKbps: 750 });
    expect(lastState()?.["cannotKeepUp"]).toEqual({ linkKbps: 612, lowestKbps: 750 });
    connection.setCannotKeepUp({ linkKbps: undefined, lowestKbps: 750 });
    expect(lastState()?.["cannotKeepUp"]).toEqual({ lowestKbps: 750 });
    connection.setCannotKeepUp(undefined);
    expect(lastState()).not.toHaveProperty("cannotKeepUp");
  });

  it("tells the group, in its state, that its page is hidden, its film paused, and says nothing once shown (D372 §5)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    let isPageHidden = true;
    connection.setPlayer(() => ({
      fileId: 7,
      positionMs: 0,
      isPlaying: false,
      isBuffering: false,
      ...(isPageHidden ? { isPageHidden } : {}),
    }));
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const lastState = (): Record<string, unknown> | undefined =>
      sockets.sent.filter((each) => each["type"] === "state").at(-1);
    expect(lastState()?.["isPageHidden"]).toBe(true);
    isPageHidden = false;
    connection.reportState();
    expect(lastState()).not.toHaveProperty("isPageHidden");
  });

  it("tells the core, in its state, the drift its page leaves alone, which it judges it in step by (D911 §1)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    let leavesDriftUpToMs = 150;
    connection.setPlayer(() => ({
      fileId: 7,
      positionMs: 0,
      isPlaying: false,
      isBuffering: false,
      leavesDriftUpToMs,
    }));
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const lastState = (): Record<string, unknown> | undefined =>
      sockets.sent.filter((each) => each["type"] === "state").at(-1);
    expect(lastState()?.["leavesDriftUpToMs"]).toBe(150);
    leavesDriftUpToMs = 400; // it corrects by seeks alone now
    connection.reportState();
    expect(lastState()?.["leavesDriftUpToMs"]).toBe(400);
  });

  it("tells the group, in its state, that its player played its film to its end, and nothing before (D516)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    let isAtTheEnd = false;
    connection.setPlayer(() => ({
      fileId: 7,
      positionMs: 2_400_000,
      isPlaying: false,
      isBuffering: false,
      ...(isAtTheEnd ? { isAtTheEnd } : {}),
    }));
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const lastState = (): Record<string, unknown> | undefined =>
      sockets.sent.filter((each) => each["type"] === "state").at(-1);
    expect(lastState()).not.toHaveProperty("isAtTheEnd");
    isAtTheEnd = true;
    connection.reportState();
    expect(lastState()?.["isAtTheEnd"]).toBe(true);
  });

  it("tells the group, in its first state at its welcome, its player's position and that it is its own (D377 §3, §4)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    let isPlaceRemembered = false;
    connection.setPlayer(() => ({
      fileId: 3,
      positionMs: 75_000.4,
      isPlaying: true,
      isBuffering: false,
      isPlaceRemembered,
    }));
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const states = (): Record<string, unknown>[] =>
      sockets.sent.filter((each) => each["type"] === "state");
    expect(states().at(-1)).not.toHaveProperty("remembersPlace"); // a page loaded afresh
    isPlaceRemembered = true;
    sockets.opened[0]!.onClose(1006); // dropped; connected again after its wait
    sockets.sent.length = 0;
    connection.open();
    sockets.opened[1]!.onOpen();
    sockets.opened[1]!.onMessage(JSON.stringify(welcome));
    expect(states()[0]).toMatchObject({ positionMs: 75_000, remembersPlace: true });
  });
});

describe("what a connection closed reads as", () => {
  it("reads, closed by its page, as one not yet opened, never as the session's end (the owner, 2026-12-22)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    connection.close();
    expect(connection.snapshot()).toStrictEqual(startingSnapshot);
  });

  it("keeps, closed after the session ended it, its end and reason", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    sockets.opened[0]!.onMessage('{"type":"ended","reason":"hostEnded"}');
    connection.close();
    expect(connection.snapshot()).toMatchObject({ status: "ended", endReason: "hostEnded" });
  });
});

describe("what a device tells its session of how it plays the film", () => {
  it("says its playback apart from its state, again at a beat only where it changed (D905 §4)", () => {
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
        isPlaying: true,
        isBuffering: false,
      }));
      let qualityKbps = 4200;
      connection.setPlayback(() => ({ playbackId: 77, delivery: "converted", qualityKbps }));
      sockets.opened[0]!.onOpen();
      sockets.opened[0]!.onMessage(JSON.stringify(welcome));
      const playbacks = (): unknown[] =>
        sockets.sent.filter((each) => each["type"] === "playback").map((each) => each["playback"]);
      expect(playbacks()).toEqual([{ playbackId: 77, delivery: "converted", qualityKbps: 4200 }]);
      vi.advanceTimersByTime(castReportEveryMs * 3);
      expect(playbacks(), "an unchanged playback is not said again at the beat").toHaveLength(1);
      const states = sockets.sent.filter((each) => each["type"] === "state");
      expect(states.length).toBeGreaterThan(3);
      expect(states.some((each) => "playback" in each)).toBe(false);
      qualityKbps = 1800;
      vi.advanceTimersByTime(castReportEveryMs);
      expect(playbacks()).toEqual([
        { playbackId: 77, delivery: "converted", qualityKbps: 4200 },
        { playbackId: 77, delivery: "converted", qualityKbps: 1800 },
      ]);
      connection.close();
    } finally {
      vi.useRealTimers();
    }
  });
});
