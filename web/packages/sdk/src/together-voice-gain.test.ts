// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "./together.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TogetherSocketListeners } from "./together.ts";
import { createTogetherVoice, type TogetherVoice } from "./together-voice.ts";
import {
  followVoicesGain,
  ownGainOf,
  partnerGainMost,
  playedGain,
  type VoicesGain,
} from "./together-voice-gain.ts";
import { heldAlone } from "./test-held-connection.ts";
import type { VoiceCall } from "./together-voice-call.ts";

// Every other person's voice scaled by the Voices ↔ Film balance on the device (D768 §2).

/** A balance a test moves, and how many follow it. */
function movedBalance(): VoicesGain & {
  readonly set: (scale: number) => void;
  readonly followers: () => number;
} {
  let scale = 1;
  const listeners = new Set<() => void>();
  return {
    read: () => scale,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next) => {
      scale = next;
      for (const listener of listeners) {
        listener();
      }
    },
    followers: () => listeners.size,
  };
}

/** A call that keeps the gain it was last set to. */
interface GainedCall extends VoiceCall {
  gain: number | undefined;
}

function gainedCall(): GainedCall {
  const call: GainedCall = {
    gain: undefined,
    send: () => undefined,
    offer: () => Promise.resolve("offer-sdp"),
    answer: (offerSdp) => Promise.resolve(`answer to ${offerSdp}`),
    accept: () => Promise.resolve(),
    addCandidate: () => Promise.resolve(),
    measure: () => Promise.reject(new Error("not measured here")),
    readLevel: () => Promise.reject(new Error("not read here")),
    diagnose: () => Promise.reject(new Error("not diagnosed here")),
    setGain: (gain) => {
      call.gain = gain;
    },
    close: () => undefined,
  };
  return call;
}

let open: TogetherVoice[] = [];

/** This person's device 20 hears Ada on device 30 and Kim on 40, balance scaling them. */
async function hearing(
  balance: VoicesGain,
): Promise<{ voice: TogetherVoice; calls: GainedCall[] }> {
  const sockets: TogetherSocketListeners[] = [];
  const calls: GainedCall[] = [];
  const voice = createTogetherVoice({
    ...heldAlone({
      credential: "membership",
      openSocket: (listeners) => {
        sockets.push(listeners);
        return { send: () => undefined, close: () => undefined };
      },
      monotonicMs: () => 1000,
    }),
    relay: undefined,
    voicesGain: balance,
    fetchIceServers: () => Promise.resolve([]),
    devices: {
      openMicrophone: () => Promise.reject(new Error("no microphone here")),
      startCall: () => {
        const call = gainedCall();
        calls.push(call);
        return call;
      },
      readMicrophoneLevel: () => 0,
      measureMicrophone: () => ({}),
      prepareToHear: () => undefined,
      microphoneClosed: () => undefined,
    },
  });
  open.push(voice);
  voice.hear();
  sockets[0]!.onOpen();
  sockets[0]!.onMessage(
    JSON.stringify({
      type: "welcome",
      rights: noRight,
      tuning: startingTuning,
      seq: 1,
      sessionId: 1,
      memberId: 7,
      deviceId: 20,
      group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
      roster: [
        { id: 7, name: "Grace", devices: [{ id: 20, role: "panel" }] },
        { id: 8, name: "Ada", devices: [{ id: 30, role: "panel" }] },
        { id: 6, name: "Kim", devices: [{ id: 40, role: "panel" }] },
      ],
    }),
  );
  await vi.advanceTimersByTimeAsync(0);
  return { voice, calls };
}

afterEach(() => {
  for (const voice of open) {
    voice.leave();
  }
  open = [];
  vi.useRealTimers();
});

describe("a voice's gain as it plays (D768 §2)", () => {
  it("keeps a person's own gain between silent and partnerGainMost", () => {
    expect([ownGainOf(-1), ownGainOf(2), ownGainOf(9)]).toEqual([0, 2, partnerGainMost]);
  });

  it("scales the own gain by the balance, as it came where there is none, never past partnerGainMost", () => {
    const balance = movedBalance();
    balance.set(0.5);
    expect(playedGain(2, balance)).toBe(1);
    expect(playedGain(2, undefined)).toBe(2);
    balance.set(4);
    expect(playedGain(2, balance)).toBe(partnerGainMost);
  });

  it("follows nothing where there is no balance", () => {
    expect(() => {
      followVoicesGain(undefined, () => undefined)();
    }).not.toThrow();
  });
});

describe("the session's voices scaled by the balance (D768 §2)", () => {
  it("plays every call at the balance from its start", async () => {
    vi.useFakeTimers();
    const balance = movedBalance();
    balance.set(0.5);
    const { calls } = await hearing(balance);
    expect(calls.map((call) => call.gain)).toEqual([0.5, 0.5]);
  });

  it("scales every voice as the balance moves, each person's own gain kept, and follows it no more once left", async () => {
    vi.useFakeTimers();
    const balance = movedBalance();
    const { voice, calls } = await hearing(balance);
    voice.setPartnerGain(8, 0.5);
    balance.set(2);
    expect(calls.map((call) => call.gain)).toEqual([1, 2]); // Ada's, Kim's
    expect(voice.snapshot().partnerGains).toEqual({ 8: 0.5 });
    // A person's own gain set later is scaled too, and the most is the most.
    voice.setPartnerGain(6, 3);
    expect(calls.map((call) => call.gain)).toEqual([1, partnerGainMost]);
    // The Film end: the voices at their quietest.
    balance.set(0);
    expect(calls.map((call) => call.gain)).toEqual([0, 0]);
    voice.leave();
    expect(balance.followers()).toBe(0);
  });
});
