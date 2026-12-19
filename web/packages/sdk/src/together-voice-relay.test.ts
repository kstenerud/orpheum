// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "./together.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TogetherSocketListeners } from "./together.ts";
import { callRetryWaitsMs, createTogetherVoice, type TogetherVoice } from "./together-voice.ts";
import { heldAlone } from "./test-held-connection.ts";
import type { VoiceCall, VoiceCallSetup, VoiceMicrophone } from "./together-voice-call.ts";
import type { VoiceCallDiagnosis } from "./together-voice-diagnosis.ts";
import { RelayCredentials } from "./rtc-relay-credentials.ts";
import type { IceServer } from "./rtc-types.ts";
import { networkOf, voiceRelayAfterMs, type VoiceRelay } from "./together-voice-relay.ts";

/** The hosted relay the credentials name: over UDP, and over TLS. */
const udpRelay: IceServer = { urls: ["turn:relay.test:3478"], username: "u", credential: "p" };
const tlsRelay: IceServer = {
  urls: ["turns:relay.test:443?transport=tcp"],
  username: "u",
  credential: "p",
};
const ownServer: IceServer = { urls: ["stun:own.test:3478"] };

/** What every fake call reads of itself: its kinds and counts, and an address the account must not carry. */
const diagnosedCall: VoiceCallDiagnosis = {
  iceState: "ice checking, gathering complete; servers stun 1, stuns 0, turn 1, turns 0",
  ownCandidates: "1 host mDNS udp, 1 relay IPv4 udp",
  partnerCandidates: "1 srflx IPv4 udp",
  candidatePairs: "1 succeeded relay→srflx udp",
};
const strayAddress = "192.0.2.7";

interface FakeCall extends VoiceCall {
  readonly setup: VoiceCallSetup<VoiceMicrophone>;
  isClosed: boolean;
}

function fakeCall(setup: VoiceCallSetup<VoiceMicrophone>): FakeCall {
  const call: FakeCall = {
    setup,
    isClosed: false,
    send: () => undefined,
    offer: () => Promise.resolve("offer-sdp"),
    answer: (offerSdp) => Promise.resolve(`answer to ${offerSdp}`),
    accept: () => Promise.resolve(),
    addCandidate: () => Promise.resolve(),
    measure: () => Promise.reject(new Error("not measured here")),
    readLevel: () => Promise.resolve({ level: 0, receivedAtMs: undefined }),
    // A reading with more in it than the account may carry: an address, as a browser's stats hold.
    diagnose: () =>
      Promise.resolve({
        ...diagnosedCall,
        carriedBy: "relay→srflx udp",
        localAddress: strayAddress,
        relayUrl: "turn:relay.test:3478",
      }),
    setGain: () => undefined,
    close: () => {
      call.isClosed = true;
    },
  };
  return call;
}

/** Voice over fakes: this person's voice device 20 offers to Karl's 30 and Bo's 40, and answers Ann's 15. */
interface Rig {
  readonly voice: TogetherVoice;
  readonly sent: Record<string, unknown>[];
  readonly tell: (message: Record<string, unknown>) => void;
  /** Each call made, in the order made: Karl's, Bo's and Ann's first. */
  readonly calls: FakeCall[];
}

let open: TogetherVoice[] = [];
let nowMs = 1000;

const roster = [
  {
    id: 7,
    name: "Gran",
    devices: [
      { id: 9, role: "video" },
      { id: 20, role: "panel" },
    ],
  },
  { id: 8, name: "Karl", devices: [{ id: 30, role: "panel" }] },
  { id: 6, name: "Bo", devices: [{ id: 40, role: "panel" }] },
  { id: 5, name: "Ann", devices: [{ id: 15, role: "both" }] },
];

function credentials(): RelayCredentials {
  return new RelayCredentials({ iceServers: [ownServer, udpRelay, tlsRelay] }, undefined);
}

const page: VoiceRelay = {
  credentials,
  browser: "firefox",
  network: () => ({ type: "wifi", effectiveType: "4g", downlink: 10 }),
};

async function hearing(relay: VoiceRelay | undefined = page): Promise<Rig> {
  const sockets: TogetherSocketListeners[] = [];
  const sent: Record<string, unknown>[] = [];
  const calls: FakeCall[] = [];
  const voice = createTogetherVoice({
    ...heldAlone({
      credential: "membership",
      openSocket: (listeners) => {
        sockets.push(listeners);
        return {
          send: (text) => sent.push(JSON.parse(text) as Record<string, unknown>),
          close: () => undefined,
        };
      },
      monotonicMs: () => nowMs,
    }),
    relay,
    fetchIceServers: () => Promise.resolve([ownServer]),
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
  const tell = (message: Record<string, unknown>): void => {
    sockets.at(-1)!.onMessage(JSON.stringify(message));
  };
  voice.hear();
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
    roster,
  });
  await vi.advanceTimersByTimeAsync(0);
  return { voice, sent, tell, calls };
}

/** Every URL of the ICE servers a call was made with. */
function urlsOf(call: FakeCall): string[] {
  return call.setup.iceServers.flatMap((server) =>
    typeof server.urls === "string" ? [server.urls] : [...server.urls],
  );
}

/** The offers sent to toDeviceId, without their protocol version. */
function offersTo(sent: readonly Record<string, unknown>[], toDeviceId: number): unknown[] {
  return sent
    .filter((each) => each["type"] === "rtc" && each["toDeviceId"] === toDeviceId)
    .filter((each) => "sdp" in each)
    .map((each) => ({ sdp: each["sdp"], relay: each["relay"] }));
}

function relayedNotes(sent: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  return sent
    .filter((each) => each["type"] === "note")
    .map((each) => each["note"] as Record<string, unknown>)
    .filter((note) => note["kind"] === "voiceRelayed");
}

/** Karl's and Bo's answers to this device's offers, as the server relays them. */
async function accepted(rig: Rig): Promise<void> {
  rig.tell({ type: "rtc", fromDeviceId: 30, sdp: "karl-answer" });
  rig.tell({ type: "rtc", fromDeviceId: 40, sdp: "bo-answer" });
  await vi.advanceTimersByTimeAsync(0);
}

afterEach(() => {
  nowMs = 1000;
  for (const voice of open) {
    voice.leave();
  }
  open = [];
  vi.useRealTimers();
});

describe("a voice call asking the relay (D727)", () => {
  it("never asks the relay, nor sends an account, for a call that connects directly within 3 s", async () => {
    vi.useFakeTimers();
    const rig = await hearing();
    const [karl, bo] = [rig.calls[0]!, rig.calls[1]!];
    await accepted(rig);
    karl.setup.events.onState("connected");
    bo.setup.events.onState("connected");
    await vi.advanceTimersByTimeAsync(voiceRelayAfterMs * 2);
    expect(rig.calls).toHaveLength(3); // Karl's, Bo's and Ann's, each made once
    expect(urlsOf(karl)).toEqual(["stun:own.test:3478"]);
    expect(offersTo(rig.sent, 30)).toEqual([{ sdp: "offer-sdp", relay: undefined }]);
    expect(relayedNotes(rig.sent)).toEqual([]);
  });

  it("makes a call not connected 3 s after its offer was accepted again, with the relay's UDP servers", async () => {
    vi.useFakeTimers();
    const rig = await hearing();
    const karl = rig.calls[0]!;
    await accepted(rig);
    await vi.advanceTimersByTimeAsync(voiceRelayAfterMs - 1);
    expect(rig.calls).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(karl.isClosed).toBe(true);
    // Both Karl's and Bo's were given up; the new ones carry the relay over UDP, not over TLS.
    const remade = rig.calls.slice(3);
    expect(remade).toHaveLength(2);
    for (const call of remade) {
      expect(urlsOf(call)).toEqual([
        "stun:own.test:3478",
        "stun:own.test:3478",
        "turn:relay.test:3478",
      ]);
    }
    expect(offersTo(rig.sent, 30)).toEqual([
      { sdp: "offer-sdp", relay: undefined },
      { sdp: "offer-sdp", relay: 1 },
    ]);
  });

  it("sends one account of the call that asked late: both attempts, its outcome and the page, and no address", async () => {
    vi.useFakeTimers();
    const rig = await hearing();
    rig.tell({ type: "rtc", fromDeviceId: 30, sdp: "karl-answer" });
    await vi.advanceTimersByTimeAsync(0);
    nowMs = 4200;
    await vi.advanceTimersByTimeAsync(voiceRelayAfterMs);
    const relayed = rig.calls.at(-1)!;
    nowMs = 4700;
    relayed.setup.events.onState("connected");
    relayed.setup.events.onState("connected"); // told twice, accounted once
    await vi.advanceTimersByTimeAsync(0);
    const attempt = { ...diagnosedCall };
    const notes = relayedNotes(rig.sent);
    expect(notes).toEqual([
      {
        kind: "voiceRelayed",
        partnerDeviceId: 30,
        relayAccount: {
          asked: "late",
          relay: "udp",
          outcome: "connected",
          withoutRelay: { ms: 3200, ...attempt },
          withRelay: { ms: 500, ...attempt },
          carriedBy: "relay→srflx udp",
          browser: "firefox",
          networkType: "wifi",
          effectiveType: "4g",
        },
      },
    ]);
    const text = JSON.stringify(notes);
    expect(text).not.toContain(strayAddress);
    expect(text).not.toContain("relay.test");
    expect(text).not.toContain("downlink");
  });

  it("asks the relay at once of the partner whose call needed it, and of no other", async () => {
    vi.useFakeTimers();
    const rig = await hearing();
    rig.tell({ type: "rtc", fromDeviceId: 30, sdp: "karl-answer" });
    await vi.advanceTimersByTimeAsync(voiceRelayAfterMs);
    const relayed = rig.calls.at(-1)!;
    relayed.setup.events.onState("connected");
    // Karl's relayed call and Bo's direct one both fail, and are made again.
    relayed.setup.events.onState("failed");
    const bo = rig.calls[1]!;
    bo.setup.events.onState("failed");
    await vi.advanceTimersByTimeAsync(callRetryWaitsMs[0]!);
    const madeAgain = rig.calls.slice(-2);
    const asking = madeAgain.filter((call) => urlsOf(call).includes("turn:relay.test:3478"));
    expect(asking).toHaveLength(1);
    expect(offersTo(rig.sent, 30).at(-1)).toEqual({ sdp: "offer-sdp", relay: 1 });
    expect(offersTo(rig.sent, 40).at(-1)).toEqual({ sdp: "offer-sdp", relay: undefined });
    asking[0]!.setup.events.onState("connected");
    await vi.advanceTimersByTimeAsync(0);
    const accounts = relayedNotes(rig.sent).map(
      (note) => note["relayAccount"] as Record<string, unknown>,
    );
    expect(accounts.map((account) => [account["asked"], account["outcome"]])).toEqual([
      ["late", "connected"],
      ["remembered", "connected"],
    ]);
    expect(accounts[1]).not.toHaveProperty("withoutRelay");
  });

  it("makes a call as before where the page holds no relay credentials", async () => {
    vi.useFakeTimers();
    const rig = await hearing({ ...page, credentials: () => undefined });
    await accepted(rig);
    await vi.advanceTimersByTimeAsync(voiceRelayAfterMs * 2);
    expect(rig.calls).toHaveLength(3);
    expect(rig.calls[0]!.isClosed).toBe(false);
    expect(offersTo(rig.sent, 30)).toEqual([{ sdp: "offer-sdp", relay: undefined }]);
    expect(relayedNotes(rig.sent)).toEqual([]);
  });

  it("answers an offer that asks the relay with a call made with the relay's servers too", async () => {
    vi.useFakeTimers();
    const rig = await hearing();
    const before = rig.calls.length;
    rig.tell({ type: "rtc", fromDeviceId: 15, sdp: "ann-offer", relay: 1 });
    await vi.advanceTimersByTimeAsync(0);
    expect(rig.calls).toHaveLength(before + 1);
    expect(urlsOf(rig.calls.at(-1)!)).toContain("turn:relay.test:3478");
    expect(rig.sent).toContainEqual(
      expect.objectContaining({ type: "rtc", toDeviceId: 15, sdp: "answer to ann-offer" }),
    );
    // The answering side sends no account: the offer's does.
    rig.calls.at(-1)!.setup.events.onState("connected");
    await vi.advanceTimersByTimeAsync(0);
    expect(relayedNotes(rig.sent)).toEqual([]);
  });
});

describe("networkOf", () => {
  it("names the connection by its closed vocabulary, and anything else unknown", () => {
    expect(networkOf({ type: "cellular", effectiveType: "3g" })).toEqual({
      networkType: "cellular",
      effectiveType: "3g",
    });
    expect(networkOf({ type: "10.0.0.1", effectiveType: "5g" })).toEqual({
      networkType: "unknown",
      effectiveType: "unknown",
    });
    expect(networkOf(undefined)).toEqual({ networkType: "unknown", effectiveType: "unknown" });
  });
});
