// SPDX-License-Identifier: MPL-2.0

import { coreProtocolVersion, noRight, overReason, startingTuning } from "./together.ts";
import { describe, expect, it, vi } from "vitest";

import { createTogetherConnection, reconnectWaitMs } from "./together-connection.ts";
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

describe("a device's hello and welcome (cut-a §5.1)", () => {
  it("names the client its page runs in the hello, for the server's log (agent-failures A28)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "membership",
      clientScript: "index-T3st.js",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(sockets.sent[0]).toMatchObject({ type: "hello", clientScript: "index-T3st.js" });
  });

  it("says its name and release in the hello, beside its client (D675 §6)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "membership",
      clientScript: "index-T3st.js",
      name: "orpheum-web",
      release: "v0.9.1-3-gabc",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(sockets.sent[0]).toMatchObject({
      type: "hello",
      clientScript: "index-T3st.js",
      name: "orpheum-web",
      release: "v0.9.1-3-gabc",
    });
  });

  it("names its device in the hello, and reads the device each member joined on from the roster (D742 §3)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "membership",
      deviceName: "Chrome on Android",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(sockets.sent[0]).toMatchObject({ type: "hello", deviceName: "Chrome on Android" });
    sockets.opened[0]!.onMessage(
      JSON.stringify({
        ...welcome,
        roster: [
          { id: 7, name: "Gran", device: "Safari on iPhone", devices: [{ id: 9, role: "video" }] },
          { id: 8, name: "Gran", devices: [] },
        ],
      }),
    );
    expect(connection.snapshot().roster.map((member) => member.device)).toEqual([
      "Safari on iPhone",
      undefined,
    ]);
  });

  it("keeps the rights its welcome gives its member, and none where it says none (D271 §4)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "membership",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    expect(connection.snapshot().rights).toEqual({
      canPlayPause: false,
      canSeek: false,
      canNext: false,
    });
    sockets.opened[0]!.onMessage(
      JSON.stringify({ ...welcome, rights: { canPlayPause: true, canSeek: false, canNext: true } }),
    );
    expect(connection.snapshot().rights).toEqual({
      canPlayPause: true,
      canSeek: false,
      canNext: true,
    });
  });

  it("says its version in its hello, and ends, connecting no more, when the core refuses it for its version (cut-a §5.1)", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "membership",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(sockets.sent[0]).toMatchObject({ protocolVersion: coreProtocolVersion, type: "hello" });
    sockets.opened[0]!.onMessage(
      JSON.stringify({
        type: "error",
        error: { code: "versionMismatch", message: "m" },
        endsConnection: true,
      }),
    );
    sockets.opened[0]!.onClose(1008);
    expect(connection.snapshot()).toMatchObject({ status: "ended", endReason: "versionMismatch" });
    vi.advanceTimersByTime(reconnectWaitMs(5));
    expect(sockets.opened).toHaveLength(1);
    vi.useRealTimers();
  });

  it("goes on after a refusal of another code, connected (cut-a §5.2)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "membership",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    sockets.opened[0]!.onMessage(
      JSON.stringify({
        type: "error",
        error: { code: "invalidRequest", message: "m" },
        endsConnection: false,
        basedOnSeq: 4,
      }),
    );
    expect(connection.snapshot()).toMatchObject({
      status: "connected",
      lastRejectionCode: "invalidRequest",
    });
  });

  it("leaves an ending error of a code it knows to the close, which connects again for the server's failure (D675 §8)", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "membership",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(
      JSON.stringify({
        type: "error",
        error: { code: "internal", message: "m" },
        endsConnection: true,
      }),
    );
    expect(connection.snapshot().status).not.toBe("ended");
    sockets.opened[0]!.onClose(1011);
    vi.advanceTimersByTime(reconnectWaitMs(5));
    expect(sockets.opened).toHaveLength(2);
    vi.useRealTimers();
  });

  it("ends as refused on an ending error of a code it does not know, said as gone (D675 §8)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "membership",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    sockets.opened[0]!.onMessage(
      JSON.stringify({
        type: "error",
        error: { code: "addedLater", message: "m" },
        endsConnection: true,
      }),
    );
    expect(connection.snapshot()).toMatchObject({ status: "ended", endReason: "refused" });
    expect(overReason("refused")).toBe("gone");
    expect(overReason("hostEnded")).toBe("hostEnded");
  });

  it("goes on after a refusal of an unknown key once connected, and ends on one that ends (D670, D675 §8)", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "membership",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const refusal = (isEnding: boolean): string =>
      JSON.stringify({
        type: "error",
        error: { code: "unknownKey", message: "m" },
        endsConnection: isEnding,
        key: "rat",
      });
    sockets.opened[0]!.onMessage(refusal(false));
    expect(connection.snapshot().status).toBe("connected");
    sockets.opened[0]!.onMessage(refusal(true));
    expect(connection.snapshot()).toMatchObject({ status: "ended", endReason: "unknownKey" });
  });
});

describe("what a device's page waits on (the owner's session, 2026-10-18)", () => {
  it("tells what its page waits on once per change, again on each new connection, and reads each device's status (the owner's session, 2026-10-18)", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const standings = (): unknown[] =>
      sockets.sent.filter((each) => each["type"] === "standing").map((each) => each["standing"]);
    connection.setStanding("needsTap");
    connection.setStanding("needsTap");
    connection.setStanding("");
    connection.setStanding("needsTap");
    expect(standings()).toEqual(["needsTap", "", "needsTap"]);
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(reconnectWaitMs(0));
    sockets.opened[1]!.onOpen();
    sockets.opened[1]!.onMessage(
      JSON.stringify({
        ...welcome,
        roster: [{ id: 7, name: "Gran", devices: [{ id: 9, role: "video", status: "needsTap" }] }],
      }),
    );
    expect(standings()).toEqual(["needsTap", "", "needsTap", "needsTap"]);
    expect(connection.snapshot().roster[0]?.devices[0]?.status).toBe("needsTap");
    connection.setStanding("");
    expect(standings().at(-1)).toBe("");
    sockets.opened[1]!.onMessage(
      JSON.stringify({
        type: "roster",
        roster: [{ id: 7, name: "Gran", devices: [{ id: 9, role: "video", status: "dancing" }] }],
      }),
    );
    expect(connection.snapshot().roster[0]?.devices[0]?.status).toBeUndefined(); // one this client does not know
    vi.useRealTimers();
  });
});

describe("what state a cast is in, as its castee says (D555 §4)", () => {
  it("tells what state its cast is in once per change, again on each new connection, and reads each device's", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const states = (): unknown[] =>
      sockets.sent.filter((each) => each["type"] === "castState").map((each) => each["castState"]);
    connection.setCastState("waitingForOK");
    connection.setCastState("waitingForOK");
    connection.setCastState("running");
    expect(states()).toEqual(["waitingForOK", "running"]);
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(reconnectWaitMs(0));
    sockets.opened[1]!.onOpen();
    sockets.opened[1]!.onMessage(
      JSON.stringify({
        ...welcome,
        roster: [
          {
            id: 7,
            name: "Gran",
            devices: [
              { id: 9, role: "video", castState: "running" },
              { id: 10, role: "panel", castState: "dancing" },
            ],
          },
        ],
      }),
    );
    expect(states()).toEqual(["waitingForOK", "running", "running"]);
    const devices = connection.snapshot().roster[0]?.devices;
    expect(devices?.[0]?.castState).toBe("running");
    expect(devices?.[1]?.castState).toBeUndefined(); // one this client does not know
    vi.useRealTimers();
  });
});

describe("a castee handed its cast again by a newer credential (the Chromecast on production, v0.8.26)", () => {
  it("says its next hello by the newest credential handed, the socket open now going on", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "first",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    connection.sayHelloBy("second");
    connection.sayHelloBy("third");
    expect(sockets.opened).toHaveLength(1);
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(reconnectWaitMs(0));
    sockets.opened[1]!.onOpen();
    const hellos = sockets.sent.filter((each) => each["type"] === "hello");
    expect(hellos.map((each) => each["credential"])).toEqual(["first", "third"]);
    vi.useRealTimers();
  });
});

describe("a page's one connection, whose part is what the page does now", () => {
  it("says a new role at once with whether it can set its rate, once per change, and in each hello after", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      role: "panel",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(sockets.sent[0]).toMatchObject({ type: "hello", role: "panel" });
    expect(sockets.sent[0]).not.toHaveProperty("canSetRate");
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const roles = (): unknown[] => sockets.sent.filter((each) => each["type"] === "role");
    connection.setRole("video");
    connection.setRole("video");
    connection.setRole("panel");
    expect(roles()).toEqual([
      { type: "role", role: "video", canSetRate: true },
      { type: "role", role: "panel" },
    ]);
    connection.setRole("both");
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(reconnectWaitMs(0));
    sockets.opened[1]!.onOpen();
    expect(sockets.sent.at(-1)).toMatchObject({ type: "hello", role: "both", canSetRate: true });
    vi.useRealTimers();
  });

  it("says where it is at the interval set last", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      stateEveryMs: 60_000,
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.setPlayer(() => ({
      fileId: 3,
      positionMs: 1000,
      isPlaying: false,
      isBuffering: false,
    }));
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const states = (): number => sockets.sent.filter((each) => each["type"] === "state").length;
    const atWelcome = states();
    // Within the pings' silence limit, as nothing answers them here.
    connection.setStateEveryMs(4000);
    vi.advanceTimersByTime(4000);
    expect(states()).toBe(atWelcome + 1);
    connection.setStateEveryMs(8000);
    vi.advanceTimersByTime(7000);
    expect(states()).toBe(atWelcome + 1);
    vi.advanceTimersByTime(1000);
    expect(states()).toBe(atWelcome + 2);
    vi.useRealTimers();
  });
});

describe("a guest's rights, as the host gives them (R24, D752 §7)", () => {
  it("follows the guest's own roster entry at once, and keeps them where the roster says none", () => {
    const sockets = fakeSockets();
    const connection = createTogetherConnection({
      credential: "c",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(welcome));
    const given = { canPlayPause: true, canSeek: true, canNext: true };
    const rosterGiving = (rights: unknown): string =>
      JSON.stringify({
        type: "roster",
        roster: [
          { id: 1, name: "Host", isHost: true, devices: [] },
          { id: 7, name: "Gran", devices: [{ id: 9, role: "video" }], rights },
        ],
      });
    sockets.opened[0]!.onMessage(rosterGiving(given));
    expect(connection.snapshot().rights).toEqual(given);
    expect(connection.snapshot().roster[1]?.rights).toEqual(given);
    sockets.opened[0]!.onMessage(rosterGiving(noRight));
    expect(connection.snapshot().rights).toEqual(noRight);
    sockets.opened[0]!.onMessage(rosterGiving(given));
    sockets.opened[0]!.onMessage(rosterGiving(undefined));
    expect(connection.snapshot().rights).toEqual(given);
  });
});
