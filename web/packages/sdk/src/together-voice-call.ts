// SPDX-License-Identifier: MPL-2.0

import type { MicrophoneMeasured } from "./together-voice-level.ts";
import type { VoiceCallStats } from "./together-voice-stats.ts";
import type { VoiceCallReading } from "./together-voice-diagnosis.ts";
import type { RosterMember } from "./together.ts";
import type { IceServer } from "./rtc-types.ts";
import {
  voiceRelayAfterMs,
  type VoiceAttempt,
  type VoiceRelayAccount,
} from "./together-voice-relay.ts";

/**
 * Why a call asked the relay, and its attempt without it as it was given up where it made one, read
 * as it was closed.
 */
export interface RelayAsked {
  readonly asked: VoiceRelayAccount["asked"];
  readonly withoutRelay?: Promise<VoiceAttempt> | undefined;
}

/** A call's relay rung, and why it asked the relay where it is the offer's to account for (D727). */
export interface CallRelay extends Partial<RelayAsked> {
  readonly need: number;
}

/**
 * Why the microphone did not open: the person or the browser refused it, there is none, another
 * app holds it, this page cannot reach one at all (no https, or a browser without it), or anything
 * else.
 */
export type MicrophoneFailure = "refused" | "none" | "busy" | "unsupported" | "failed";

/**
 * Why talking stopped: its microphone did not open. A call that fails is made again, whatever its
 * failure (D281 §6).
 */
export type VoiceFailure = MicrophoneFailure;

/** Which failure an error from opening the microphone is, by the DOMException's name. */
export function microphoneFailureOf(error: unknown): MicrophoneFailure {
  const name: unknown =
    typeof error === "object" && error !== null ? Reflect.get(error, "name") : undefined;
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "refused";
    case "NotFoundError":
    case "OverconstrainedError":
      return "none";
    case "NotReadableError":
    case "AbortError":
      return "busy";
    case "NotSupportedError":
      return "unsupported";
    default:
      return "failed";
  }
}

/** An error's name and message as the browser gave them, or its text when it has neither. */
export function browserReasonOf(error: unknown): string {
  const field = (name: string): string => {
    const value: unknown =
      typeof error === "object" && error !== null ? Reflect.get(error, name) : undefined;
    return typeof value === "string" ? value : "";
  };
  const [name, message] = [field("name"), field("message")];
  if (name === "") {
    return message === "" ? String(error) : message;
  }
  return message === "" ? name : `${name}: ${message}`;
}

/** A microphone's sound track: a browser's MediaStreamTrack is one. */
export interface VoiceTrack {
  // eslint-disable-next-line @typescript-eslint/naming-convention -- MediaStreamTrack's own name, which this stands in for
  enabled: boolean;
  stop(): void;
}

/**
 * The microphone, open: a browser's MediaStream is one. Its tracks are enabled while it sends,
 * and stopped when voice goes off.
 */
export interface VoiceMicrophone {
  getAudioTracks(): VoiceTrack[];
}

/** How one call with another device goes: setting up, carrying voice, or given up on by ICE. */
export type VoiceCallState = "connecting" | "connected" | "failed";

/** What a call tells as it goes: each of its own ICE candidates, as JSON text, and its state. */
export interface VoiceCallEvents {
  readonly onCandidate: (candidate: string) => void;
  readonly onState: (state: VoiceCallState) => void;
}

/**
 * One audio call with one other device (a browser's RTCPeerConnection): it hears the other from
 * the start, and sends the microphone only while its person talks (D281 §1, §2).
 */
export interface VoiceCall<Microphone extends VoiceMicrophone = VoiceMicrophone> {
  /** Sends microphone on the call, or nothing when undefined: the call is not made again. */
  readonly send: (microphone: Microphone | undefined) => void;
  /** Makes the offer and takes it as its own: the session description to send. */
  readonly offer: () => Promise<string>;
  /** Takes the other's offer and makes the answer: the session description to send back. */
  readonly answer: (offerSdp: string) => Promise<string>;
  /** Takes the other's answer to this call's offer. */
  readonly accept: (answerSdp: string) => Promise<void>;
  /** Takes one of the other's ICE candidates, as the JSON text it sent. */
  readonly addCandidate: (candidate: string) => Promise<void>;
  /** How loud the other device's voice plays, from 0 (silent) through 1 (as it came) to louder. */
  readonly setGain: (gain: number) => void;
  /** The call as its receiver measured it so far (D262 §1). */
  readonly measure: () => Promise<VoiceCallStats>;
  /** How loud the other's voice comes now, before the person's volume for it (D742 §1). */
  readonly readLevel: () => Promise<HeardLevel>;
  /**
   * What the call reads of itself as it fails, or as it is given up for one through the relay, for
   * the core's log: asked before it is closed, and a close that follows waits for the reading.
   */
  readonly diagnose: () => Promise<VoiceCallReading>;
  readonly close: () => void;
}

/**
 * The other's voice as a call receives it now: its level from 0 to 1, before the person's volume
 * for it, and when its last audio came, on the browser's clock in ms, undefined where the browser
 * does not say. A browser keeps reporting the last level of a sender for some 10 s after it stops
 * sending, so a level whose time has not moved is no voice (heardLevelsOf).
 */
export interface HeardLevel {
  readonly level: number;
  readonly receivedAtMs: number | undefined;
}

/** What a call is made with. */
export interface VoiceCallSetup<Microphone extends VoiceMicrophone> {
  readonly iceServers: readonly IceServer[];
  /** The microphone it sends from the start, while its person talks; undefined while they do not. */
  readonly microphone: Microphone | undefined;
  readonly events: VoiceCallEvents;
}

/** What the browser does to the microphone for voice, as the welcome's tuning says. */
export interface MicrophoneProcessing {
  /** Echo cancelling: on Android it makes a call of voice, turning the film down. */
  readonly shouldCancelEcho: boolean;
  /**
   * Gain control and noise suppression: Chrome on Android runs them without a call when echo
   * cancelling is off, but Firefox on Android still makes a call of them.
   */
  readonly shouldLevel: boolean;
}

/** What voice reaches the microphone and the calls through: the browser's, or a test's. */
export interface VoiceDevices<Microphone extends VoiceMicrophone> {
  /**
   * Opens the microphone, processed as processing says, or fails with the browser's error
   * (microphoneFailureOf reads it).
   */
  readonly openMicrophone: (processing: MicrophoneProcessing) => Promise<Microphone>;
  readonly startCall: (setup: VoiceCallSetup<Microphone>) => VoiceCall<Microphone>;
  /**
   * Readies the others' voices to play, before any microphone: the page's audio, which plays from
   * its person's next tap where the browser waits for one (D281 §1).
   */
  readonly prepareToHear: () => void;
  /** The open microphone's level now, a root-mean-square from 0 to 1; 0 with none open. */
  readonly readMicrophoneLevel: () => number;
  /**
   * What the open microphone's levelling and the browser did to it, as last looked, for a call's
   * report (the research on the room's noise, 2026-12-04, §5 step 1); nothing with none open.
   */
  readonly measureMicrophone: () => MicrophoneMeasured;
  /**
   * The microphone stopped: what the devices did for it is undone, the microphone's levelling and,
   * on iOS, the call it made of the browser's sound (the owner's test, 2026-10-08).
   */
  readonly microphoneClosed: () => void;
}

/** One other person's voice device this one has a call with, and how it goes. */
export interface VoicePartner {
  readonly deviceId: number;
  /** Its member, by whom its volume is kept (D281 §4). */
  readonly memberId: number;
  /** The name its member chose. */
  readonly name: string;
  readonly state: VoiceCallState;
}

export function stopTracks(microphone: VoiceMicrophone): void {
  for (const track of microphone.getAudioTracks()) {
    track.stop();
  }
}

/** The roles of devices that carry a person's voice (D120). */
const voiceRoles: ReadonlySet<string> = new Set(["panel", "both"]);

/** A person's voice device: its id, and its member's id and name. */
export interface PartnerDevice {
  readonly deviceId: number;
  readonly memberId: number;
  readonly name: string;
}

/** Every other person's voice device in roster: none of this member's own. */
export function partnersIn(roster: readonly RosterMember[], ownMemberId: number): PartnerDevice[] {
  return roster
    .filter((member) => member.id !== ownMemberId)
    .flatMap((member) =>
      member.devices
        .filter((device) => voiceRoles.has(device.role))
        .map((device) => ({ deviceId: device.id, memberId: member.id, name: member.name })),
    );
}

/** A call this device keeps with another, and the work done on it, one step after another. */
export class CallEntry<Microphone extends VoiceMicrophone = VoiceMicrophone> {
  readonly deviceId: number;
  readonly memberId: number;
  readonly name: string;
  /** Whether this device makes the offer: the lower device id does, so both never offer at once. */
  readonly isOffering: boolean;
  #state: VoiceCallState = "connecting";
  call: VoiceCall<Microphone> | undefined;
  isClosed = false;
  /** Whether it answered an offer: another offer after that is a new call, made afresh. */
  hasAnswered = false;
  /** Fails the call that has not connected in time (callConnectsWithinMs). */
  connectTimer: ReturnType<typeof setTimeout> | undefined;
  /** Makes the call again with the relay, its attempt without it not connected (voiceRelayAfterMs). */
  #relayTimer: ReturnType<typeof setTimeout> | undefined;
  /** The relay rung the call asks (rungsOf's need): 0 asks none (D727 §2). */
  need = 0;
  /** When the call's attempt began, on the monotonic clock: what its account's ms count from. */
  madeAtMs = 0;
  /**
   * Why a call that asks the relay asked it, and the attempt without it given up (D727 §5): the
   * account sent once this call connects or fails; undefined for a call that asks none, or answers.
   */
  #relayAsked: RelayAsked | undefined;
  readonly #onFailed: () => void;
  #work: Promise<void> = Promise.resolve();
  /** When the call's audio last came, as its reading before said (readHeard). */
  #heardAtMs: number | undefined;

  constructor(partner: PartnerDevice, isOffering: boolean, onFailed: () => void) {
    this.deviceId = partner.deviceId;
    this.memberId = partner.memberId;
    this.name = partner.name;
    this.isOffering = isOffering;
    this.#onFailed = onFailed;
  }

  /**
   * Runs step once every step before it is done, unless the call is closed by then: so an offer
   * is answered before the candidates after it are added. A step that fails fails the call.
   */
  run(step: () => Promise<void>): void {
    this.#work = this.#work
      .then(async () => {
        if (!this.isClosed) {
          await step();
        }
      })
      .catch(() => {
        this.#onFailed();
      });
  }

  close(): void {
    this.isClosed = true;
    clearTimeout(this.connectTimer);
    clearTimeout(this.#relayTimer);
    this.call?.close();
  }

  /** Asks the relay rung of relay's need, none where undefined, and keeps why where this offers. */
  askRelay(relay: CallRelay | undefined): void {
    this.need = relay?.need ?? 0;
    this.#relayAsked =
      this.isOffering && relay?.asked !== undefined
        ? { asked: relay.asked, withoutRelay: relay.withoutRelay }
        : undefined;
  }

  /** Why the call asked the relay, once: undefined after, so its account is sent once. */
  takeRelayAsked(): RelayAsked | undefined {
    const asked = this.#relayAsked;
    this.#relayAsked = undefined;
    return asked;
  }

  /** Runs giveUp voiceRelayAfterMs from now, unless the call is closed first. */
  waitForRelay(giveUp: () => void): void {
    this.#relayTimer = setTimeout(giveUp, voiceRelayAfterMs);
  }

  setState(state: VoiceCallState): void {
    this.#state = state;
  }

  /**
   * How loud the other's voice comes now, 0 where its audio has not come since the reading before
   * (HeardLevel), the call is not made yet, or it cannot read itself.
   */
  async readHeard(): Promise<number> {
    const heard = await this.call?.readLevel().catch(() => undefined);
    if (heard === undefined) {
      return 0;
    }
    const isStale = heard.receivedAtMs !== undefined && heard.receivedAtMs === this.#heardAtMs;
    this.#heardAtMs = heard.receivedAtMs;
    return isStale ? 0 : heard.level;
  }

  partner(): VoicePartner {
    return {
      deviceId: this.deviceId,
      memberId: this.memberId,
      name: this.name,
      state: this.#state,
    };
  }
}

/**
 * How loud each other person's voice comes now, by their member id: the loudest of their devices'
 * calls (CallEntry.readHeard), each read at once.
 */
export async function heardLevelsOf<Microphone extends VoiceMicrophone>(
  entries: Iterable<CallEntry<Microphone>>,
): Promise<ReadonlyMap<number, number>> {
  const read = await Promise.all(
    [...entries].map(async (entry) => [entry.memberId, await entry.readHeard()] as const),
  );
  const levels = new Map<number, number>();
  for (const [memberId, level] of read) {
    levels.set(memberId, Math.max(levels.get(memberId) ?? 0, level));
  }
  return levels;
}
