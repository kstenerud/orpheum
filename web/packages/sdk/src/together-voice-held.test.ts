// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "./together.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createTogetherConnection } from "./together-connection.ts";
import type { TogetherSocketListeners } from "./together.ts";
import { createTogetherVoice } from "./together-voice.ts";
import type { VoiceCall, VoiceCallSetup, VoiceMicrophone } from "./together-voice-call.ts";

// Voice rides the page's one connection of its membership, held from the page, and is no device of
// its own: a page with voice is still one device to its session.

function fakeCall(): VoiceCall {
  return {
    send: () => undefined,
    offer: () => Promise.resolve("offer-sdp"),
    answer: (offerSdp) => Promise.resolve(`answer to ${offerSdp}`),
    accept: () => Promise.resolve(),
    addCandidate: () => Promise.resolve(),
    measure: () => Promise.reject(new Error("not measured here")),
    readLevel: () => Promise.resolve({ level: 0, receivedAtMs: undefined }),
    diagnose: () => Promise.reject(new Error("not diagnosed here")),
    setGain: () => undefined,
    close: () => undefined,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("voice on the page's one connection", () => {
  it("calls the others at once on a connection already welcomed, opens no socket, and lets it go as it leaves", async () => {
    vi.useFakeTimers();
    const sockets: TogetherSocketListeners[] = [];
    const connection = createTogetherConnection({
      credential: "membership",
      role: "both",
      openSocket: (listeners) => {
        sockets.push(listeners);
        return { send: () => undefined, close: () => undefined };
      },
      monotonicMs: () => 1000,
    });
    connection.open();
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
          { id: 7, name: "Gran", devices: [{ id: 20, role: "both" }] },
          { id: 8, name: "Karl", devices: [{ id: 30, role: "panel" }] },
        ],
      }),
    );
    const setups: VoiceCallSetup<VoiceMicrophone>[] = [];
    let holds = 0;
    let releases = 0;
    const voice = createTogetherVoice({
      holdConnection: () => {
        holds += 1;
        return {
          connection,
          release: () => {
            releases += 1;
          },
        };
      },
      monotonicMs: () => 1000,
      relay: undefined,
      fetchIceServers: () => Promise.resolve([]),
      devices: {
        openMicrophone: () => Promise.reject(new Error("no microphone here")),
        startCall: (setup) => {
          setups.push(setup);
          return fakeCall();
        },
        readMicrophoneLevel: () => 0,
        measureMicrophone: () => ({}),
        prepareToHear: () => undefined,
        microphoneClosed: () => undefined,
      },
    });
    voice.hear();
    voice.hear();
    await vi.advanceTimersByTimeAsync(0);
    expect(holds).toBe(1);
    expect(sockets).toHaveLength(1);
    expect(voice.snapshot()).toMatchObject({ isConnected: true });
    expect(setups).toHaveLength(1); // with Karl's device 30
    expect(voice.snapshot().partners.map((partner) => partner.deviceId)).toEqual([30]);
    voice.leave();
    expect(releases).toBe(1);
    expect(connection.snapshot().status).toBe("connected");
  });
});
