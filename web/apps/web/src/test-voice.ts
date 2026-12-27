// SPDX-License-Identifier: MPL-2.0

import { startingTuning, type SyncTuning, noRight } from "@orpheum/sdk/together";
import type {
  MicrophoneProcessing,
  VoiceCall,
  VoiceCallSetup,
  VoiceMicrophone,
} from "@orpheum/sdk/together-voice-call";
import type { BrowserVoiceDevices } from "@orpheum/sdk-web";

import { servedBy, type Heard } from "./test-dom.tsx";
import { fakeTogetherServer, type FakeTogetherServer } from "./test-together.ts";

// A Watch Together voice as the tests of the page's voice have it: stand-in devices whose calls are
// read and driven, and the session they join.

/** A call as a test sees it. */
interface FakeCall extends VoiceCall {
  readonly setup: VoiceCallSetup<MediaStream>;
  gain: number | undefined;
  /** What it was told to send since it was made: the microphone, or nothing. */
  readonly sent: (VoiceMicrophone | undefined)[];
}

/** Stand-in devices for voice: a microphone of one track, and the calls made. */
interface FakeDevices {
  readonly devices: BrowserVoiceDevices;
  readonly track: MediaStreamTrack;
  readonly calls: FakeCall[];
  /** Whether each opening of the microphone asked for the browser's processing. */
  readonly processedAsked: MicrophoneProcessing[];
  /** How many times the microphone's track was stopped. */
  readonly stoppedTracks: () => number;
}

/** Stand-in voice devices, the microphone opening by openMicrophone where given. */
export function fakeDevices(openMicrophone?: () => Promise<MediaStream>): FakeDevices {
  let stopped = 0;
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- a stand-in track: a page makes none
  const track = {
    enabled: true,
    stop: () => {
      stopped += 1;
    },
    addEventListener: () => undefined,
  } as unknown as MediaStreamTrack;
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- a stand-in stream: a page makes none
  const microphone = { getAudioTracks: () => [track] } as unknown as MediaStream;
  const calls: FakeCall[] = [];
  const processedAsked: MicrophoneProcessing[] = [];
  return {
    track,
    calls,
    processedAsked,
    stoppedTracks: () => stopped,
    devices: {
      openMicrophone: (processing) => {
        processedAsked.push(processing);
        return openMicrophone?.() ?? Promise.resolve(microphone);
      },
      startCall: (setup) => {
        const call: FakeCall = {
          setup,
          gain: undefined,
          sent: [],
          send: (sent) => {
            call.sent.push(sent);
          },
          offer: () => Promise.resolve("offer"),
          answer: () => Promise.resolve("answer"),
          accept: () => Promise.resolve(),
          addCandidate: () => Promise.resolve(),
          setGain: (gain) => {
            call.gain = gain;
          },
          measure: () => Promise.reject(new Error("not measured here")),
          readLevel: () => Promise.resolve({ level: 0, receivedAtMs: undefined }),
          diagnose: () => Promise.reject(new Error("not diagnosed here")),
          close: () => undefined,
        };
        calls.push(call);
        return call;
      },
      readMicrophoneLevel: () => 0.1,
      measureMicrophone: () => ({}),
      prepareToHear: () => undefined,
      isWaitingForATap: () => false,
      subscribeToTapWaiting: () => () => undefined,
      playAtTap: () => undefined,
      microphoneClosed: () => undefined,
      close: () => undefined,
    },
  };
}

/** The membership of this person's page. */
export const membership: { readonly sessionId: number; readonly credential: string } = {
  sessionId: 1,
  credential: "viewer-credential",
};

/** A tuning whose microphone processing is the opposite of the starting one's in both parts. */
const echoCancelledTuning: SyncTuning = {
  ...startingTuning,
  shouldCancelMicrophoneEcho: true,
  shouldBrowserLevelMicrophone: false,
};

/** The relay the core names for the session's calls. */
export const relay: {
  readonly urls: string[];
  readonly username: string;
  readonly credential: string;
  readonly expiresAtMs: number;
} = { urls: ["turn:orpheum.test:443"], username: "u", credential: "p", expiresAtMs: 1 };

/** A device of a member, as a welcome's roster says it. */
interface WelcomedDevice {
  readonly id: number;
  readonly role: string;
  readonly isSendingVoice?: boolean;
}

/** A member, as a welcome's roster says them. */
interface WelcomedMember {
  readonly id: number;
  readonly name: string;
  readonly isHost?: boolean;
  readonly devices: readonly WelcomedDevice[];
}

/** The welcome of this person's voice device 8; Karl's voice device 4 is in the session too. */
export const welcome: Readonly<Record<string, unknown>> & {
  readonly roster: readonly WelcomedMember[];
} = {
  type: "welcome",
  rights: noRight,
  tuning: echoCancelledTuning,
  seq: 1,
  sessionId: 1,
  memberId: 2,
  deviceId: 8,
  group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
  roster: [
    {
      id: 1,
      name: "Karl",
      isHost: true,
      devices: [
        { id: 3, role: "video" },
        { id: 4, role: "panel" },
      ],
    },
    {
      id: 2,
      name: "Gran",
      devices: [
        { id: 7, role: "video" },
        { id: 8, role: "panel" },
      ],
    },
  ],
};

/** Services whose server answers the relay and whose voice devices are devices'; heard keeps what was asked. */
export function voiceServices(
  devices: FakeDevices,
  heard: Heard[] = [],
): { services: ReturnType<typeof servedBy>; server: FakeTogetherServer } {
  const server = fakeTogetherServer();
  return {
    server,
    services: {
      ...servedBy({ "GET /together/1/ice": [200, { iceServers: [relay] }] }, heard),
      openTogetherSocket: server.openSocket,
      voiceDevices: () => devices.devices,
    },
  };
}
