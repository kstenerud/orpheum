// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "./together.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TogetherSocketListeners } from "./together.ts";
import { createTogetherVoice, type TogetherVoice } from "./together-voice.ts";
import { heldAlone } from "./test-held-connection.ts";
import type {
  HeardLevel,
  VoiceCall,
  VoiceCallSetup,
  VoiceMicrophone,
} from "./together-voice-call.ts";

// How loud each other person is heard, read where their voice plays (D742 §1).

interface FakeCall extends VoiceCall {
  readonly setup: VoiceCallSetup<VoiceMicrophone>;
  heard: HeardLevel;
}

function fakeCall(setup: VoiceCallSetup<VoiceMicrophone>): FakeCall {
  const call: FakeCall = {
    setup,
    heard: { level: 0, receivedAtMs: undefined },
    send: () => undefined,
    offer: () => Promise.resolve("offer-sdp"),
    answer: (offerSdp) => Promise.resolve(`answer to ${offerSdp}`),
    accept: () => Promise.resolve(),
    addCandidate: () => Promise.resolve(),
    measure: () => Promise.reject(new Error("not measured here")),
    readLevel: () => Promise.resolve(call.heard),
    diagnose: () => Promise.reject(new Error("not diagnosed here")),
    setGain: () => undefined,
    close: () => undefined,
  };
  return call;
}

let open: TogetherVoice[] = [];

/** This person's device 20 hears Karl on two devices, 30 and 35, and Bo on 40. */
async function hearing(): Promise<{ voice: TogetherVoice; calls: FakeCall[] }> {
  const sockets: TogetherSocketListeners[] = [];
  const calls: FakeCall[] = [];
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
    fetchIceServers: () => Promise.resolve([]),
    devices: {
      openMicrophone: () => Promise.reject(new Error("no microphone here")),
      startCall: (setup) => {
        const call = fakeCall(setup);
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
        { id: 7, name: "Gran", devices: [{ id: 20, role: "panel" }] },
        {
          id: 8,
          name: "Karl",
          devices: [
            { id: 30, role: "panel" },
            { id: 35, role: "panel" },
          ],
        },
        { id: 6, name: "Bo", devices: [{ id: 40, role: "panel" }] },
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

describe("how loud each other person is heard (D742 §1)", () => {
  it("reads one level per person, the loudest of their devices", async () => {
    vi.useFakeTimers();
    const { voice, calls } = await hearing();
    expect(calls).toHaveLength(3);
    calls[0]!.heard = { level: 0.1, receivedAtMs: 500 };
    calls[1]!.heard = { level: 0.4, receivedAtMs: 500 };
    calls[2]!.heard = { level: 0.2, receivedAtMs: 500 };
    expect(await voice.readHeardLevels()).toEqual(
      new Map([
        [8, 0.4],
        [6, 0.2],
      ]),
    );
  });

  it("reads a voice whose last packet has not moved since the last read as silent", async () => {
    vi.useFakeTimers();
    const { voice, calls } = await hearing();
    for (const call of calls) {
      call.heard = { level: 0.3, receivedAtMs: 500 };
    }
    expect((await voice.readHeardLevels()).get(6)).toBe(0.3);
    // The browser keeps the last level it measured after the voice stops coming.
    expect((await voice.readHeardLevels()).get(6)).toBe(0);
    calls[2]!.heard = { level: 0.3, receivedAtMs: 520 };
    expect((await voice.readHeardLevels()).get(6)).toBe(0.3);
  });

  it("reads a voice without a packet time at its level, as nothing says it is stale", async () => {
    vi.useFakeTimers();
    const { voice, calls } = await hearing();
    calls[2]!.heard = { level: 0.3, receivedAtMs: undefined };
    await voice.readHeardLevels();
    expect((await voice.readHeardLevels()).get(6)).toBe(0.3);
  });
});
