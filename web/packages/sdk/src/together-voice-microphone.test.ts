// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "./together.ts";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createTogetherConnection } from "./together-connection.ts";
import type { TogetherSocketListeners } from "./together.ts";
import { recentFailures } from "./problem.ts";
import { createTogetherVoice, type TogetherVoice } from "./together-voice.ts";
import type {
  MicrophoneProcessing,
  VoiceCall,
  VoiceMicrophone,
  VoiceTrack,
} from "./together-voice-call.ts";

// A microphone whose device goes, a headset unplugged, has its track ended by the browser: voice
// opens it again and sends the new one (production, 2026-12-27).

/** A microphone of one track, which a test ends as the browser does when its device goes. */
interface FakeMicrophone extends VoiceMicrophone {
  readonly track: VoiceTrack;
  readonly isStopped: () => boolean;
  readonly end: () => void;
}

function fakeMicrophone(): FakeMicrophone {
  let isStopped = false;
  const ended: (() => void)[] = [];
  const track: VoiceTrack = {
    enabled: true,
    stop: () => {
      isStopped = true;
    },
    addEventListener: (_type, listener) => {
      ended.push(listener);
    },
  };
  const end = (): void => {
    for (const listener of ended) {
      listener();
    }
  };
  return { track, isStopped: () => isStopped, end, getAudioTracks: () => [track] };
}

/** A call that keeps what it was told to send. */
function fakeCall(sent: (VoiceMicrophone | undefined)[]): VoiceCall {
  return {
    send: (microphone) => {
      sent.push(microphone);
    },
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

interface Rig {
  readonly voice: TogetherVoice;
  /** What the one call, with Karl's device 30, was told to send. */
  readonly sent: (VoiceMicrophone | undefined)[];
  readonly processedAsked: MicrophoneProcessing[];
  /** The voiceTalk notes' whys, in the order sent. */
  readonly talkNotes: () => unknown[];
  /** How many times the devices were told the microphone closed. */
  readonly closed: () => number;
}

const welcome = {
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
};

/** Voice on a welcomed connection, the microphone opening by openMicrophone. */
function rig(openMicrophone: () => Promise<FakeMicrophone>): Rig {
  const sockets: TogetherSocketListeners[] = [];
  const written: Record<string, unknown>[] = [];
  const connection = createTogetherConnection({
    credential: "membership",
    role: "both",
    openSocket: (listeners) => {
      sockets.push(listeners);
      return {
        send: (text) => {
          written.push(JSON.parse(text) as Record<string, unknown>);
        },
        close: () => undefined,
      };
    },
    monotonicMs: () => 1000,
  });
  connection.open();
  sockets[0]!.onOpen();
  sockets[0]!.onMessage(JSON.stringify(welcome));
  const sent: (VoiceMicrophone | undefined)[] = [];
  const processedAsked: MicrophoneProcessing[] = [];
  let closed = 0;
  const voice = createTogetherVoice({
    holdConnection: () => ({ connection, release: () => undefined }),
    monotonicMs: () => 1000,
    relay: undefined,
    fetchIceServers: () => Promise.resolve([]),
    devices: {
      openMicrophone: (processing) => {
        processedAsked.push(processing);
        return openMicrophone();
      },
      startCall: () => fakeCall(sent),
      readMicrophoneLevel: () => 0,
      measureMicrophone: () => ({}),
      prepareToHear: () => undefined,
      microphoneClosed: () => {
        closed += 1;
      },
    },
  });
  const talkNotes = (): unknown[] =>
    written
      .filter((message) => message["type"] === "note")
      .map((message) => message["note"] as { readonly kind?: unknown; readonly why?: unknown })
      .filter((note) => note.kind === "voiceTalk")
      .map((note) => note.why);
  return { voice, sent, processedAsked, talkNotes, closed: () => closed };
}

const levelled: MicrophoneProcessing = { shouldCancelEcho: true, shouldLevel: true };

afterEach(() => {
  vi.useRealTimers();
});

describe("a microphone whose device goes (production, 2026-12-27)", () => {
  it("is opened again as it was processed, muted as it was, and sent on every call", async () => {
    vi.useFakeTimers();
    const opened = [fakeMicrophone(), fakeMicrophone()];
    let opening = 0;
    const { voice, sent, processedAsked, talkNotes } = rig(() =>
      Promise.resolve(opened[opening++]!),
    );
    await voice.start(levelled);
    await vi.advanceTimersByTimeAsync(0);
    voice.setMuted(true);
    opened[0]!.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(processedAsked).toEqual([levelled, levelled]);
    expect(sent.at(-1)).toBe(opened[1]);
    expect(opened[0]!.isStopped()).toBe(true);
    expect(opened[1]!.track.enabled).toBe(false);
    expect(voice.snapshot()).toMatchObject({ status: "on", isMuted: true });
    expect(talkNotes().at(-1)).toBe("talking");
    expect(recentFailures().at(-1)).toMatchObject({
      whatFailed: "voice: the microphone's track ended, opening it again",
    });
    voice.leave();
  });

  it("fails voice, saying why, when it does not open again", async () => {
    vi.useFakeTimers();
    const first = fakeMicrophone();
    let opening = 0;
    const { voice, sent, closed } = rig(() =>
      opening++ === 0
        ? Promise.resolve(first)
        : Promise.reject(new DOMException("gone", "NotFoundError")),
    );
    await voice.start(levelled);
    await vi.advanceTimersByTimeAsync(0);
    first.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(voice.snapshot()).toMatchObject({ status: "failed", failure: "none" });
    expect(sent.at(-1)).toBeUndefined();
    expect(first.isStopped()).toBe(true);
    expect(closed()).toBe(1);
    voice.leave();
  });

  it("is not opened again when its track ends after voice was turned off", async () => {
    const microphone = fakeMicrophone();
    const { voice, processedAsked } = rig(() => Promise.resolve(microphone));
    await voice.start(levelled);
    voice.stop();
    microphone.end();
    await Promise.resolve();
    expect(processedAsked).toHaveLength(1);
    expect(voice.snapshot().status).toBe("off");
    voice.leave();
  });
});
