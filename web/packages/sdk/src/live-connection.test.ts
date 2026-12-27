// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { createLiveConnection } from "./live-connection.ts";
import { readLiveMessage } from "./live-messages.ts";
import { pingEveryMs, reconnectWaitMs } from "./together-connection.ts";
import { coreProtocolVersion, unknownKeyCode, type TogetherSocketListeners } from "./together.ts";
import { answerUnknownKeysBy } from "./together-unknown-key.ts";

/** A stand-in for the server's end of each socket: what was opened, and every message sent. */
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

/** A cast as live.Receive hands it, with every field it always sends and none it omits. */
const handedCast = {
  castId: 1,
  membershipCredential: "c",
  fileId: 2,
  itemName: "",
  fromDeviceId: 3,
  fromDeviceName: "",
};

afterEach(() => {
  vi.useRealTimers();
});

describe("a page's live connection (D337 §2)", () => {
  it("says hello with the session token, never in the address, and keeps the devices it is told", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      clientScript: "index-T3st.js",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(sockets.sent[0]).toEqual({
      protocolVersion: coreProtocolVersion,
      type: "hello",
      channel: "live",
      sessionToken: "session",
      clientScript: "index-T3st.js",
    });
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [3, 4] }));
    expect(connection.snapshot()).toMatchObject({ isConnected: true, deviceIds: [3, 4] });
  });

  it("says its name and release in the hello, beside its client (D675 §6)", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      clientScript: "index-T3st.js",
      name: "orpheum-cast",
      release: "v0.9.1-3-gabc",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(sockets.sent[0]).toMatchObject({
      type: "hello",
      name: "orpheum-cast",
      release: "v0.9.1-3-gabc",
    });
  });

  it("notes at the debug level a message it cannot read, and goes on (the code audit of 2026-11-21, finding 3)", () => {
    const noted = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      clientScript: "index-T3st.js",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "aNewerKind", deviceIds: [3] }));
    expect(noted.mock.calls.map((call) => call.join(" "))).toEqual([
      'Orpheum: the live connection dropped a message it cannot read: type "aNewerKind"',
    ]);
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [3, 4] }));
    expect(connection.snapshot()).toMatchObject({ isConnected: true, deviceIds: [3, 4] });
    noted.mockRestore();
  });

  it("reads the core's welcome, as the core sends it, as its hello welcomed: connected, nothing dropped (D675 §4)", async () => {
    const noted = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { readFileSync } = await vi.importActual<{
      readonly readFileSync: (file: URL, encoding: "utf8") => string;
    }>("node:fs");
    const shared = JSON.parse(
      readFileSync(
        new URL("../../../../internal/core/api/testdata/live-welcome.json", import.meta.url),
        "utf8",
      ),
    ) as { readonly welcome: unknown };
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify(shared.welcome));
    expect(noted).not.toHaveBeenCalled();
    expect(reported).not.toHaveBeenCalled();
    expect(connection.snapshot()).toMatchObject({ isConnected: true, isRefused: false });
    noted.mockRestore();
    reported.mockRestore();
  });

  it("refuses whole a message that does not fit its schema, reporting each kind of failure once and no value in it (audit-web-2026-12-08 F5)", () => {
    const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [3, 4] }));
    sockets.opened[0]!.onMessage("{not json");
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: ["secret-9"] }));
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: ["secret-9"] }));
    sockets.opened[0]!.onMessage(
      JSON.stringify({ type: "receive", receive: { ...handedCast, membershipCredential: 5 } }),
    );
    expect(connection.snapshot()).toMatchObject({ deviceIds: [3, 4], receive: undefined });
    const lines = reported.mock.calls.map((call) => String(call[1]));
    expect(lines).toEqual([
      "Error: the live connection refused a message: not JSON",
      'Error: the live connection refused a message: type "devices" at deviceIds.[]: expected number',
      'Error: the live connection refused a message: type "receive" at receive.membershipCredential: expected string',
    ]);
    expect(lines.join(" ")).not.toContain("secret-9");
    reported.mockRestore();
  });

  it("connects again after a drop, with the growing wait, and pings as the session socket does", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    vi.advanceTimersByTime(pingEveryMs);
    expect(sockets.sent.at(-1)).toMatchObject({ type: "ping" });
    sockets.opened[0]!.onClose(1006);
    expect(connection.snapshot().isConnected).toBe(false);
    vi.advanceTimersByTime(reconnectWaitMs(0));
    expect(sockets.opened).toHaveLength(2);
  });

  it("connects no more once the server refuses the sign-in", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "lapsed",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onClose(1008);
    vi.advanceTimersByTime(60_000);
    expect(sockets.opened).toHaveLength(1);
    expect(connection.snapshot().isRefused).toBe(true);
  });

  it("keeps the server's words for refusing the sign-in, where its close frame said any (the 11-24 batch's item 3)", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "lapsed",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(connection.snapshot().refusalReason).toBeUndefined();
    sockets.opened[0]!.onClose(1008, "sign in first");
    expect(connection.snapshot()).toMatchObject({
      isRefused: true,
      refusalReason: "sign in first",
    });
  });

  it("connects no more once the server says the sign-in ended, the device removed from another", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "removed",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [3] }));
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "signedOut" }));
    expect(connection.snapshot()).toMatchObject({ isConnected: false, isRefused: true });
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(60_000);
    expect(sockets.opened).toHaveLength(1);
  });

  it("counts each time the server says the person's Watch Together part changed, for the page to read it again", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(connection.snapshot().togetherChanges).toBe(0);
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "together" }));
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "together" }));
    expect(connection.snapshot().togetherChanges).toBe(2);
  });

  // The walk on staging, 2026-12-27: a television's page offered to take its person's place in a
  // session lost with the core's restart, for as long as it stayed open.
  it("counts a connection welcomed again as a change of the person's part and devices, what it missed while away", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "welcome" }));
    expect(connection.snapshot()).toMatchObject({ togetherChanges: 0, devicesChanges: 0 });
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(reconnectWaitMs(0));
    sockets.opened[1]!.onOpen();
    sockets.opened[1]!.onMessage(JSON.stringify({ type: "welcome" }));
    expect(connection.snapshot()).toMatchObject({
      isConnected: true,
      togetherChanges: 1,
      devicesChanges: 1,
      playingChanges: 1,
    });
  });

  it("counts each time the server says the person's devices changed, for the page to read them again (D752 §6)", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(connection.snapshot().devicesChanges).toBe(0);
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devicesChanged" }));
    expect(connection.snapshot().devicesChanges).toBe(1);
    expect(connection.snapshot().togetherChanges).toBe(0);
  });

  it("counts each time the server says what a device of the person's plays changed, for the sheet to read it again (D872 §1)", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(connection.snapshot().playingChanges).toBe(0);
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "playing" }));
    expect(connection.snapshot().playingChanges).toBe(1);
    expect(connection.snapshot().devicesChanges).toBe(0);
  });

  it("hands each guest receiver the core says is ready to those hearing then, and keeps none of it (D684 §1)", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    const ready = { receiverDeviceId: 12, receiverName: "Living room TV" };
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "guestReady", guestReady: ready }));
    const heard: unknown[] = [];
    const stopHearing = connection.hearGuestReady((each) => heard.push(each));
    expect(heard).toEqual([]); // said before anyone heard: kept nowhere
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "guestReady", guestReady: ready }));
    expect(heard).toEqual([ready]);
    stopHearing();
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "guestReady", guestReady: ready }));
    expect(heard).toEqual([ready]);
  });

  it("keeps the device's own session as handed, and refuses one with no credential (D829 §1)", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(connection.snapshot().ownSession).toBeUndefined();
    const own = { sessionId: 41, membershipCredential: "a-credential" };
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "ownSession", ownSession: own }));
    expect(connection.snapshot().ownSession).toEqual(own);
    sockets.opened[0]!.onMessage(
      JSON.stringify({
        type: "ownSession",
        ownSession: { sessionId: 42, membershipCredential: "" },
      }),
    );
    expect(connection.snapshot().ownSession).toEqual(own);
  });

  it("keeps a cast handed to it until it is taken", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(
      JSON.stringify({
        type: "receive",
        receive: {
          castId: 7,
          membershipCredential: "cast",
          fileId: 3,
          itemName: "Metropolis",
          positionMs: 61_000,
          fromDeviceId: 2,
          fromDeviceName: "Pixel",
        },
      }),
    );
    expect(connection.snapshot().receive).toEqual({
      castId: 7,
      membershipCredential: "cast",
      fileId: 3,
      itemName: "Metropolis",
      positionMs: 61_000,
      fromDeviceId: 2,
      fromDeviceName: "Pixel",
    });
    connection.takeReceive();
    expect(connection.snapshot().receive).toBeUndefined();
  });

  it("hands on a cast started from a film paused as paused, and nothing else as paused (the owner, 2026-11-08)", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    const handed = (isPaused: unknown): unknown => {
      sockets.opened[0]!.onMessage(
        JSON.stringify({
          type: "receive",
          receive: { ...handedCast, castId: 7, fileId: 3, positionMs: 61_000, isPaused },
        }),
      );
      const isPausedHanded = connection.snapshot().receive?.isPaused;
      connection.takeReceive();
      return isPausedHanded;
    };
    expect(handed(true)).toBe(true);
    expect(handed(false)).toBe(false);
    expect(handed(undefined)).toBeUndefined();
    // Refused whole (audit-web-2026-12-08 F5): no cast is handed on.
    expect(handed("yes")).toBeUndefined();
  });

  it("knows nothing was handed on connecting once the ping after the devices is answered (D383 §2)", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(sockets.sent).toHaveLength(1); // the hello alone, before the server has spoken
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [3] }));
    expect(connection.snapshot().isReceiveKnown).toBe(false);
    expect(sockets.sent.at(-1)).toEqual({ type: "ping", tMono: 1000 });
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [3, 4] }));
    expect(sockets.sent).toHaveLength(2); // asked once
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "pong", tMono: 999 }));
    expect(connection.snapshot().isReceiveKnown).toBe(false);
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "pong", tMono: 1000 }));
    expect(connection.snapshot()).toMatchObject({ isReceiveKnown: true, receive: undefined });
  });

  it("knows a cast was handed on connecting as it is handed", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [3] }));
    sockets.opened[0]!.onMessage(
      JSON.stringify({
        type: "receive",
        receive: { ...handedCast, castId: 7, fileId: 3 },
      }),
    );
    expect(connection.snapshot()).toMatchObject({ isReceiveKnown: true, receive: { castId: 7 } });
  });

  it("says whether its tab is in front, in the hello and as it moves, and keeps the devices in front (D338 §2)", () => {
    const sockets = fakeSockets();
    let isInFront = false;
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
      isInFront: () => isInFront,
    });
    connection.open();
    connection.showFront(true); // before the hello, which says where the tab is then
    expect(sockets.sent).toEqual([]);
    sockets.opened[0]!.onOpen();
    expect(sockets.sent[0]).toEqual({
      protocolVersion: coreProtocolVersion,
      type: "hello",
      channel: "live",
      sessionToken: "session",
      isBehind: true,
    });
    isInFront = true;
    connection.showFront(true);
    connection.showFront(false);
    expect(sockets.sent.slice(1)).toEqual([{ type: "front" }, { type: "front", isBehind: true }]);
    sockets.opened[0]!.onMessage(
      JSON.stringify({ type: "devices", deviceIds: [3, 4], inFrontDeviceIds: [4] }),
    );
    expect(connection.snapshot()).toMatchObject({ deviceIds: [3, 4], inFrontDeviceIds: [4] });
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [3] }));
    expect(connection.snapshot().inFrontDeviceIds).toEqual([]);
  });

  it("keeps the devices receiving a cast as it is told, which no device may cast to (D386 §1)", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(
      JSON.stringify({ type: "devices", deviceIds: [3, 4], receivingDeviceIds: [4] }),
    );
    expect(connection.snapshot().receivingDeviceIds).toEqual([4]);
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [3, 4] }));
    expect(connection.snapshot().receivingDeviceIds).toEqual([]);
  });

  it("keeps the cast this device sends as it is told, and that it sends none (D364 §6)", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(connection.snapshot()).toMatchObject({ sending: undefined, isSendingKnown: false });
    sockets.opened[0]!.onMessage(
      JSON.stringify({
        type: "sending",
        sending: {
          castId: 7,
          receiverDeviceId: 2,
          receiverName: "Fire TV",
          fileId: 3,
          itemName: "Metropolis",
          durationMs: 6_000_000,
          isAccepted: true,
        },
      }),
    );
    expect(connection.snapshot()).toMatchObject({
      isSendingKnown: true,
      sending: {
        castId: 7,
        receiverDeviceId: 2,
        receiverName: "Fire TV",
        fileId: 3,
        itemName: "Metropolis",
        durationMs: 6_000_000,
        isAccepted: true,
      },
    });
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "sending" }));
    expect(connection.snapshot()).toMatchObject({ sending: undefined, isSendingKnown: true });
  });

  it("starts from the cast the page's start said this device sends, before any message (D723 §6)", () => {
    const sending = {
      castId: 7,
      receiverDeviceId: 2,
      receiverName: "Fire TV",
      fileId: 3,
      itemName: "Metropolis",
      durationMs: 6_000_000,
      isAccepted: true,
      isGuestReceiver: false,
    };
    const said = createLiveConnection({
      sessionToken: "session",
      openSocket: fakeSockets().open,
      monotonicMs,
      sendingAtStart: { sending },
    });
    expect(said.snapshot()).toMatchObject({ sending, isSendingKnown: true });
    const saidNone = createLiveConnection({
      sessionToken: "session",
      openSocket: fakeSockets().open,
      monotonicMs,
      sendingAtStart: { sending: undefined },
    });
    expect(saidNone.snapshot()).toMatchObject({ sending: undefined, isSendingKnown: true });
  });

  // The core's word that a person stopped a cast with its receiver still its own comes in the very
  // sending message that ends it (D686 §1), so the page reads the end and the word in one change.
  it("keeps the cast said stopped with its receiver in the change that ends it, until the next sending message", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(connection.snapshot().castStoppedWithItsReceiver).toBeUndefined();
    sockets.opened[0]!.onMessage(
      JSON.stringify({ type: "sending", stoppedWithItsReceiver: { castId: 7 } }),
    );
    expect(connection.snapshot()).toMatchObject({
      sending: undefined,
      castStoppedWithItsReceiver: 7,
    });
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "sending" }));
    expect(connection.snapshot().castStoppedWithItsReceiver).toBeUndefined();
  });

  // A cast a move took along goes on from another device (D871 §6): the sending message that ends it
  // here says so, for the page to let go of its Google Cast session and leave the receiver playing.
  it("keeps the cast said moved on in the change that ends it, until the next sending message", () => {
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    expect(connection.snapshot().castMovedOn).toBeUndefined();
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "sending", movedOn: { castId: 7 } }));
    expect(connection.snapshot()).toMatchObject({ sending: undefined, castMovedOn: 7 });
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "sending" }));
    expect(connection.snapshot().castMovedOn).toBeUndefined();
  });

  // The tray's Cast sign and the ending of a Cast session no cast holds (D634) take sending as the
  // server's word now only once the socket open now has said it: a reconnected socket says the devices
  // a moment before it says what this device sends, and the cast kept from the lost one may be over.
  it("takes what this device sends as told on the socket open now only once that socket says it again", () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [1] }));
    expect(connection.snapshot().isSendingToldOnSocket).toBe(false);
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "sending" }));
    expect(connection.snapshot().isSendingToldOnSocket).toBe(true);
    sockets.opened[0]!.onClose(1006);
    vi.advanceTimersByTime(reconnectWaitMs(0));
    sockets.opened[1]!.onOpen();
    sockets.opened[1]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [1] }));
    expect(connection.snapshot()).toMatchObject({
      isConnected: true,
      isSendingKnown: true,
      isSendingToldOnSocket: false,
    });
    sockets.opened[1]!.onMessage(JSON.stringify({ type: "sending" }));
    expect(connection.snapshot().isSendingToldOnSocket).toBe(true);
  });

  it("reads a receiver's credential for the session its person hosts (D364 §11)", () => {
    expect(
      readLiveMessage(
        JSON.stringify({
          type: "receive",
          receive: { ...handedCast, fileId: 0, togetherCredential: "hosted" },
        }),
      ),
    ).toMatchObject({
      outcome: "read",
      message: { receive: { fileId: 0, togetherCredential: "hosted" } },
    });
  });

  it("reads the title a receiver's film plays as, the one it was opened from (B0 question 20)", () => {
    const handed = (itemId?: number): unknown =>
      readLiveMessage(
        JSON.stringify({ type: "receive", receive: { ...handedCast, fileId: 20, itemId } }),
      );
    expect(handed(2020)).toMatchObject({ message: { receive: { fileId: 20, itemId: 2020 } } });
    expect(handed()).not.toHaveProperty("message.receive.itemId");
  });

  it("reads the session a receiver's cast is in, none from a core that names none (D555 §7)", () => {
    const handed = (sessionId?: number): unknown =>
      readLiveMessage(
        JSON.stringify({ type: "receive", receive: { ...handedCast, fileId: 20, sessionId } }),
      );
    expect(handed(40)).toMatchObject({ message: { receive: { sessionId: 40 } } });
    expect(handed()).not.toHaveProperty("message.receive.sessionId");
  });

  it("reads a receiver's credential for the session its person is a guest in, which it follows (D371 §4)", () => {
    expect(
      readLiveMessage(
        JSON.stringify({
          type: "receive",
          receive: {
            ...handedCast,
            fileId: 0,
            togetherCredential: "guest",
            isTogetherFollower: true,
          },
        }),
      ),
    ).toMatchObject({
      message: { receive: { togetherCredential: "guest", isTogetherFollower: true } },
    });
  });

  it("reads a cast with no position as one starting where the person left the film", () => {
    expect(readLiveMessage(JSON.stringify({ type: "receive", receive: handedCast }))).toEqual({
      outcome: "read",
      message: { type: "receive", receive: handedCast },
    });
  });

  it("refuses whole a cast handed without what live.Receive always sends, guessing nothing (audit-web-2026-12-08 F5)", () => {
    expect(readLiveMessage(JSON.stringify({ type: "receive", receive: { castId: 1 } }))).toEqual({
      outcome: "refused",
      why: 'type "receive" at receive.membershipCredential: missing',
    });
    const withoutFile = { ...handedCast, fileId: undefined };
    expect(readLiveMessage(JSON.stringify({ type: "receive", receive: withoutFile }))).toEqual({
      outcome: "refused",
      why: 'type "receive" at receive.fileId: missing',
    });
    expect(
      readLiveMessage(
        JSON.stringify({ type: "sending", sending: { castId: 1, receiverDeviceId: 2 } }),
      ),
    ).toMatchObject({ outcome: "refused" });
  });

  it("reads a sending message's cast, isGuestReceiver false where live.Sending omits it", () => {
    const sending = {
      castId: 1,
      receiverDeviceId: 2,
      receiverName: "TV",
      fileId: 0,
      itemName: "",
      durationMs: 0,
      isAccepted: false,
    };
    expect(readLiveMessage(JSON.stringify({ type: "sending", sending }))).toEqual({
      outcome: "read",
      message: { type: "sending", sending: { ...sending, isGuestReceiver: false } },
    });
  });
});

describe("a key the core refused in a live message (D673)", () => {
  afterEach(() => {
    answerUnknownKeysBy(undefined);
    vi.restoreAllMocks();
  });

  const refused = (key: string): string =>
    JSON.stringify({
      type: "error",
      error: { code: unknownKeyCode, message: "m" },
      endsConnection: false,
      key,
    });

  it("is answered by the page as a live one, once per key, and the connection goes on", () => {
    const answered: string[] = [];
    answerUnknownKeysBy((key, channel) => answered.push(`${channel} ${key}`));
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(JSON.stringify({ type: "devices", deviceIds: [3] }));
    sockets.opened[0]!.onMessage(refused("tMonoo"));
    sockets.opened[0]!.onMessage(refused("tMonoo"));
    sockets.opened[0]!.onMessage(refused("isBehindd"));
    expect(answered).toEqual(["live tMonoo", "live isBehindd"]);
    expect(connection.snapshot()).toMatchObject({ isConnected: true, isRefused: false });
  });

  it("in the hello, connects no more: opened again, it would be refused for ever", () => {
    vi.useFakeTimers();
    const answered: string[] = [];
    answerUnknownKeysBy((key) => answered.push(key));
    const sockets = fakeSockets();
    const connection = createLiveConnection({
      sessionToken: "session",
      openSocket: sockets.open,
      monotonicMs,
    });
    connection.open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(refused("isInFrontt"));
    sockets.opened[0]!.onClose(1008, "unknown key");
    vi.advanceTimersByTime(60_000);
    expect(answered).toEqual(["isInFrontt"]);
    expect(sockets.opened).toHaveLength(1);
    expect(connection.snapshot().isConnected).toBe(false);
  });

  it("is reported as this client's bug in a live message where the page says nothing of it, as the Cast receiver's", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sockets = fakeSockets();
    createLiveConnection({ sessionToken: "session", openSocket: sockets.open, monotonicMs }).open();
    sockets.opened[0]!.onOpen();
    sockets.opened[0]!.onMessage(refused("addedLater"));
    expect(String(logged.mock.calls[0]?.[1])).toMatch(
      /a live connection's message .*"addedLater".*a bug in this client \(D673\)/u,
    );
  });
});
