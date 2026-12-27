// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "./together.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TogetherSocketListeners } from "./together.ts";
import { linkLookEveryMs } from "./together-link.ts";
import { createTogetherVoice, type TogetherVoice } from "./together-voice.ts";
import { heldAlone } from "./test-held-connection.ts";
import type { VoiceCall, VoiceCallSetup, VoiceMicrophone } from "./together-voice-call.ts";
import type { VoiceCallStats } from "./together-voice-stats.ts";

// How voice judges this device's link from its calls, and tells its session (D740 §10).

/** What a clear call measures: little lost either way, a short round trip. */
const clearCall: VoiceCallStats = {
  roundTripMs: 40,
  jitterBufferMs: 35,
  jitterBufferTargetMs: 30,
  concealedShare: 0.001,
  packetsLost: 0,
  packetsReceived: 500,
  sentLossShare: 0,
  packetsLate: 0,
  fecPackets: 1,
  path: "direct",
  receivedLevel: 0.12,
  sentLevel: 0.08,
  sentKbps: 40,
  playback: "webAudio",
  playedLevel: 0.11,
};

interface FakeCall extends VoiceCall {
  readonly setup: VoiceCallSetup<VoiceMicrophone>;
  /** What it measures now. */
  measured: VoiceCallStats;
}

function fakeCall(setup: VoiceCallSetup<VoiceMicrophone>): FakeCall {
  const call: FakeCall = {
    setup,
    measured: clearCall,
    send: () => undefined,
    offer: () => Promise.resolve("offer-sdp"),
    answer: (offerSdp) => Promise.resolve(`answer to ${offerSdp}`),
    accept: () => Promise.resolve(),
    addCandidate: () => Promise.resolve(),
    measure: () => Promise.resolve(call.measured),
    readLevel: () => Promise.resolve({ level: 0, receivedAtMs: undefined }),
    diagnose: () => Promise.reject(new Error("not diagnosed here")),
    setGain: () => undefined,
    close: () => undefined,
  };
  return call;
}

let open: TogetherVoice[] = [];

interface Hearing {
  readonly voice: TogetherVoice;
  readonly calls: FakeCall[];
  /** Tells its session a message, as the server would. */
  readonly tell: (message: Record<string, unknown>) => void;
  /** Each word its session was told of its voice's sending, in order. */
  readonly sending: () => unknown[];
  /** Each link its session was told, in order. */
  readonly links: () => unknown[];
  /** Lets count looks at its link go by, its socket kept alive. */
  readonly looks: (count: number) => Promise<void>;
}

/** This person's device 20 hears Karl on device 30 and Bo on 40, both calls connected. */
async function hearing(): Promise<Hearing> {
  const sockets: TogetherSocketListeners[] = [];
  const sent: Record<string, unknown>[] = [];
  const calls: FakeCall[] = [];
  const voice = createTogetherVoice({
    ...heldAlone({
      credential: "membership",
      openSocket: (listeners) => {
        sockets.push(listeners);
        return {
          send: (text) => {
            sent.push(JSON.parse(text) as Record<string, unknown>);
          },
          close: () => undefined,
        };
      },
      monotonicMs: () => 1000,
    }),
    relay: undefined,
    fetchIceServers: () => Promise.resolve([]),
    devices: {
      openMicrophone: () =>
        Promise.resolve({
          getAudioTracks: () => [
            { enabled: true, stop: () => undefined, addEventListener: () => undefined },
          ],
        }),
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
  const tell = (message: Record<string, unknown>): void => {
    sockets.at(-1)!.onMessage(JSON.stringify(message));
  };
  sockets[0]!.onOpen();
  tell({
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
      { id: 8, name: "Karl", devices: [{ id: 30, role: "panel" }] },
      { id: 6, name: "Bo", devices: [{ id: 40, role: "panel" }] },
    ],
  });
  await vi.advanceTimersByTimeAsync(0);
  for (const call of calls) {
    call.setup.events.onState("connected");
  }
  return {
    voice,
    calls,
    tell,
    sending: () =>
      sent.filter((each) => each["type"] === "voiceSending").map((each) => each["isSendingVoice"]),
    links: () => sent.filter((each) => each["type"] === "link").map((each) => each["link"]),
    looks: async (count) => {
      for (let look = 0; look < count; look += 1) {
        await vi.advanceTimersByTimeAsync(linkLookEveryMs);
        tell({ type: "pong", tMono: 1000 }); // its socket lives on
      }
    },
  };
}

afterEach(() => {
  for (const voice of open) {
    voice.leave();
  }
  open = [];
  vi.useRealTimers();
});

describe("voice's judgement of this device's link (D740 §10)", () => {
  it("tells its session its link is poor once every call breaks up through two looks, and fine once one is clear through four", async () => {
    vi.useFakeTimers();
    const { calls, links, looks } = await hearing();
    expect(calls).toHaveLength(2);
    // Karl hears 10% of this device's voice lost; Bo's call takes 600 ms there and back.
    calls[0]!.measured = { ...clearCall, sentLossShare: 0.1 };
    calls[1]!.measured = { ...clearCall, roundTripMs: 600 };
    await looks(1);
    expect(links()).toEqual([]); // one bad look is a moment's burst
    await looks(1);
    expect(links()).toEqual(["poor"]);
    await looks(2);
    expect(links()).toEqual(["poor"]); // said once, not at each look
    // Karl's call clears and Bo's does not: his is his own link, and this device's is fine.
    calls[0]!.measured = clearCall;
    await looks(3);
    expect(links()).toEqual(["poor"]);
    await looks(1);
    expect(links()).toEqual(["poor", "fine"]);
  });

  it("judges a call by the share of packets it lost since its last look, not since it began", async () => {
    vi.useFakeTimers();
    const { calls, links, looks } = await hearing();
    const measure = (packetsLost: number, packetsReceived: number): void => {
      for (const call of calls) {
        call.measured = { ...clearCall, packetsLost, packetsReceived };
      }
    };
    // Both calls lose 10% through two looks, then nothing more: the share since each began stays
    // over 5% for a while; since the last look, it is none.
    measure(50, 450);
    await looks(1);
    measure(100, 900);
    await looks(1);
    expect(links()).toEqual(["poor"]);
    measure(100, 1800); // 100 of 1900 since it began, 5.3%
    await looks(4);
    expect(links()).toEqual(["poor", "fine"]);
  });
});

describe("voice's word of its sending, and whom it cannot hear (D867 §12)", () => {
  it("tells its session its voice sends while its microphone is on and not muted", async () => {
    vi.useFakeTimers();
    const { voice, sending } = await hearing();
    expect(sending()).toEqual([]); // hearing alone sends nothing
    await voice.start({ shouldCancelEcho: false, shouldLevel: true });
    expect(sending()).toEqual([true]);
    voice.setMuted(true);
    voice.setMuted(false);
    voice.stop();
    expect(sending()).toEqual([true, false, true, false]);
  });

  it("cannot hear one whose device says it sends and whose connected call carried nothing since its last look", async () => {
    vi.useFakeTimers();
    const { voice, calls, tell } = await hearing();
    const devices = [{ id: 30, role: "panel", isSendingVoice: true }];
    tell({
      type: "roster",
      roster: [
        { id: 7, name: "Gran", devices: [{ id: 20, role: "panel" }] },
        { id: 8, name: "Karl", devices },
        { id: 6, name: "Bo", devices: [{ id: 40, role: "panel" }] }, // silent: not sending
      ],
    });
    expect(await voice.readUnheard()).toEqual(new Set());
    expect(await voice.readUnheard()).toEqual(new Set([8])); // Bo's call carried nothing either
    calls[0]!.measured = { ...clearCall, packetsReceived: 501 };
    expect(await voice.readUnheard()).toEqual(new Set());
  });
});
