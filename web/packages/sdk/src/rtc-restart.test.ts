// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  disconnectedGraceMs,
  peerLookEveryMs,
  restartConnectsWithinMs,
  watchGone,
  type StatesPeer,
} from "./rtc-peer.ts";
import { regatherBeginsWithinMs, restarterOf, type RestartingPeer } from "./rtc-restart.ts";
import { forgetSteps } from "./steps.ts";
import type {
  IceConnectionState,
  IceGatheringState,
  PeerConnectionState,
  SessionDescription,
  SignalingState,
} from "./rtc-types.ts";

// The owner's Mac renewed its temporary IPv6 address on each Wi-Fi rejoin, eleven times in seven
// hours, and each time both of its page's connections stayed disconnected for disconnectedGraceMs, were
// replaced, and every request on them was asked again: posters stuck for seconds, a video that never
// started until a reload (2026-12-31). A connection that can restart its ICE restarts it at once.

/** A browser's peer connection whose states the test moves, telling no event. */
class MovedStates implements StatesPeer {
  connectionState: PeerConnectionState = "connected";
  iceConnectionState: IceConnectionState = "connected";
  signalingState: SignalingState = "stable";

  addEventListener(): void {
    // The looks see the states.
  }

  disconnect(): void {
    this.connectionState = "disconnected";
    this.iceConnectionState = "disconnected";
  }

  reconnect(): void {
    this.connectionState = "connected";
    this.iceConnectionState = "connected";
  }
}

/** A restart the test settles, counting the times it was begun. */
function heldRestart(): {
  readonly restart: () => Promise<void>;
  readonly begun: () => number;
  readonly answer: () => void;
  readonly fail: (why: string) => void;
} {
  let begun = 0;
  let settle: { resolve: () => void; reject: (error: Error) => void } | undefined;
  return {
    restart: () => {
      begun += 1;
      return new Promise((resolve, reject) => {
        settle = { resolve, reject };
      });
    },
    begun: () => begun,
    answer: () => settle?.resolve(),
    fail: (why) => settle?.reject(new Error(why)),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  forgetSteps();
});

describe("a connection that can restart its ICE, disconnected", () => {
  it("restarts at once, and is not gone after the grace once the restart connected it again", async () => {
    const peer = new MovedStates();
    const held = heldRestart();
    const told: string[] = [];
    watchGone(peer, (why) => told.push(why), { restart: held.restart });
    peer.disconnect();
    vi.advanceTimersByTime(peerLookEveryMs);
    expect(held.begun()).toBe(1);
    held.answer();
    await vi.advanceTimersByTimeAsync(peerLookEveryMs);
    peer.reconnect();
    await vi.advanceTimersByTimeAsync(disconnectedGraceMs + restartConnectsWithinMs);
    expect(told).toEqual([]);
    expect(held.begun()).toBe(1);
  });

  it("restarts again when it goes disconnected again after it was connected", async () => {
    const peer = new MovedStates();
    const held = heldRestart();
    watchGone(peer, () => undefined, { restart: held.restart });
    peer.disconnect();
    vi.advanceTimersByTime(peerLookEveryMs);
    held.answer();
    peer.reconnect();
    await vi.advanceTimersByTimeAsync(peerLookEveryMs);
    peer.disconnect();
    await vi.advanceTimersByTimeAsync(peerLookEveryMs);
    expect(held.begun()).toBe(2);
  });

  it("is gone when its restart fails while it is still disconnected", async () => {
    const peer = new MovedStates();
    const held = heldRestart();
    const told: string[] = [];
    watchGone(peer, (why) => told.push(why), { restart: held.restart });
    peer.disconnect();
    vi.advanceTimersByTime(peerLookEveryMs);
    held.fail("the core answered as for a new connection: it no longer holds this one");
    await vi.advanceTimersByTimeAsync(0);
    expect(told).toEqual([
      "its ICE restart failed: the core answered as for a new connection: it no longer holds this one",
    ]);
  });

  it("is gone when the core answered its restart and it did not connect within the bound", async () => {
    const peer = new MovedStates();
    const held = heldRestart();
    const told: string[] = [];
    watchGone(peer, (why) => told.push(why), { restart: held.restart });
    peer.disconnect();
    vi.advanceTimersByTime(peerLookEveryMs);
    held.answer();
    await vi.advanceTimersByTimeAsync(restartConnectsWithinMs - 1);
    expect(told).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(told).toEqual([
      `its ICE restart did not connect within ${String(restartConnectsWithinMs)} ms`,
    ]);
  });

  it("is not gone when it flapped back by itself and its restart then failed (Firefox)", async () => {
    const peer = new MovedStates();
    const held = heldRestart();
    const told: string[] = [];
    watchGone(peer, (why) => told.push(why), { restart: held.restart });
    peer.iceConnectionState = "disconnected"; // Firefox's flap, its connection still connected
    vi.advanceTimersByTime(peerLookEveryMs);
    peer.reconnect();
    held.fail("the signaller's post was refused");
    await vi.advanceTimersByTimeAsync(disconnectedGraceMs * 3);
    expect(told).toEqual([]);
  });

  it("is not gone at once when the browser says its network changed: it restarts", () => {
    const peer = new MovedStates();
    const held = heldRestart();
    const told: string[] = [];
    let changed = (): void => undefined;
    watchGone(peer, (why) => told.push(why), {
      restart: held.restart,
      onNetworkChanged: (listener) => {
        changed = listener;
      },
    });
    peer.disconnect();
    changed();
    expect(told).toEqual([]);
    expect(held.begun()).toBe(1);
  });
});

/** A peer connection whose restart the test watches: its offers, and the answer it was given. */
class RestartedPeer implements RestartingPeer {
  iceGatheringState: IceGatheringState = "complete";
  localDescription: { readonly sdp: string } | null = null;
  restarts = 0;
  remote: SessionDescription | undefined;
  private readonly gatheringListeners: (() => void)[] = [];

  restartIce(): void {
    this.restarts += 1;
  }

  createOffer(): Promise<SessionDescription> {
    return Promise.resolve({ type: "offer", sdp: `offer ${String(this.restarts)}` });
  }

  setLocalDescription(description: SessionDescription): Promise<void> {
    this.localDescription = { sdp: description.sdp ?? "" };
    return Promise.resolve();
  }

  setRemoteDescription(description: SessionDescription): Promise<void> {
    this.remote = description;
    return Promise.resolve();
  }

  addEventListener(_type: "icegatheringstatechange", listener: () => void): void {
    this.gatheringListeners.push(listener);
  }
}

const coresAnswer = "v=0\r\na=fingerprint:sha-256 AA:BB\r\na=ice-ufrag:first\r\n";

describe("a connection's ICE restart", () => {
  it("sends its new offer and sets the core's answer when it is the connection's own", async () => {
    const peer = new RestartedPeer();
    const asked: string[] = [];
    const restarted = restarterOf({
      peer,
      answerSdp: coresAnswer,
      ask: (sdp) => {
        asked.push(sdp);
        return Promise.resolve(coresAnswer.replace("first", "second"));
      },
      gathered: () => Promise.resolve(),
      withinMs: 10_000,
    })();
    await vi.advanceTimersByTimeAsync(regatherBeginsWithinMs);
    await restarted;
    expect(peer.restarts).toBe(1);
    expect(asked).toEqual(["offer 1"]);
    expect(peer.remote).toEqual({ type: "answer", sdp: coresAnswer.replace("first", "second") });
  });

  it("fails, setting nothing, when the core answered with another connection's certificate", async () => {
    const peer = new RestartedPeer();
    const restarted = restarterOf({
      peer,
      answerSdp: coresAnswer,
      ask: () => Promise.resolve(coresAnswer.replace("AA:BB", "CC:DD")),
      gathered: () => Promise.resolve(),
      withinMs: 10_000,
    })();
    const failure = expect(restarted).rejects.toThrow(/no longer holds this one/u);
    await vi.advanceTimersByTimeAsync(regatherBeginsWithinMs);
    await failure;
    expect(peer.remote).toBeUndefined();
  });

  it("fails after its bound when the core does not answer, its ask given up", async () => {
    const peer = new RestartedPeer();
    let askSignal: AbortSignal | undefined;
    const restarted = restarterOf({
      peer,
      answerSdp: coresAnswer,
      ask: (_sdp, signal) => {
        askSignal = signal;
        return new Promise(() => undefined);
      },
      gathered: () => Promise.resolve(),
      withinMs: 3000,
    })();
    const failure = expect(restarted).rejects.toThrow("it took over 3000 ms");
    await vi.advanceTimersByTimeAsync(3000);
    await failure;
    expect(askSignal?.aborted).toBe(true);
  });
});
