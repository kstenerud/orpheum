// SPDX-License-Identifier: MPL-2.0

import { reportFailure } from "./problem.ts";
import { TalkingMicrophone } from "./together-voice-microphone.ts";
import { setVoiceLive } from "./voice-live.ts";
import { waitMs } from "./wait-ms.ts";
import { voiceFirstStatsAfterMs, voiceStatsEveryMs } from "./together-voice-stats.ts";
import { watchCallsLink, type TellsLink } from "./together-link.ts";
import {
  connectedCallsOf,
  HearingJudge,
  heardCallsOf,
  type TellsVoiceSending,
} from "./together-voice-hearing.ts";
import {
  CallEntry,
  heardLevelsOf,
  microphoneFailureOf,
  partnersIn,
  type MicrophoneProcessing,
  type PartnerDevice,
  type CallRelay,
  type VoiceCallState,
  type VoiceDevices,
  type VoiceFailure,
  type VoiceMicrophone,
  type VoicePartner,
} from "./together-voice-call.ts";
import type {
  RelaysVoiceSignals,
  TogetherConnection,
  TogetherConnectionOptions,
  VoiceCallStep,
} from "./together-connection.ts";
import {
  startingTuning,
  type SyncTuning,
  type TogetherEndReason,
  type VoiceSignal,
} from "./together.ts";
import type { IceServer } from "./rtc-types.ts";
import { followVoicesGain, ownGainOf, playedGain, type VoicesGain } from "./together-voice-gain.ts";
import {
  unreadCall,
  type VoiceCallDiagnosis,
  type VoiceCallReading,
} from "./together-voice-diagnosis.ts";
import {
  attemptOf,
  networkOf,
  relayNeedOf,
  relayServersOf,
  relayWordOf,
  type VoiceRelay,
} from "./together-voice-relay.ts";

/**
 * Whether this person talks: not, opening the microphone, talking, or stopped by a failure (the
 * snapshot's failure says which). They hear the others whatever it is, while isHearing (D281 §1).
 */
type VoiceStatus = "off" | "starting" | "on" | "failed";

/** What voice knows now. */
export interface VoiceSnapshot {
  readonly status: VoiceStatus;
  readonly failure: VoiceFailure | undefined;
  /** Whether this person hears the others: from the start, until voice fails or is left. */
  readonly isHearing: boolean;
  /** Whether the microphone, open, sends nothing: the others are heard as ever (D281 §3). */
  readonly isMuted: boolean;
  /**
   * How loud each other person's voice plays, by their member id, from 0 to partnerGainMost, 1 as
   * it came: apart from the film's volume, and 1 for one not set (D281 §4); the voices' balance
   * scales it as it plays, up to partnerGainMost (TogetherVoiceOptions.voicesGain, D768 §2).
   */
  readonly partnerGains: Readonly<Record<number, number>>;
  /** Whether the voice device's own connection to the session is up. */
  readonly isConnected: boolean;
  /** Every other person's voice device, in the roster's order. */
  readonly partners: readonly VoicePartner[];
  /** How the session says the microphone is processed, as its welcome said (D250 §1). */
  readonly tuning: SyncTuning;
  /**
   * Why the session ended, as its connection was told, once it has: the voice device's connection is
   * a page's one connection to the session while it plays nothing (D389 §1).
   */
  readonly endReason?: TogetherEndReason | undefined;
  /** The device the person's part moved to, by its name, where it ended movedAway (D740 §4). */
  readonly endMovedTo?: string | undefined;
}

/** A person's voice in their Watch Together session (watch-together.md, Voice). */
export interface TogetherVoice {
  readonly snapshot: () => VoiceSnapshot;
  /** Calls listener whenever the snapshot changes; returns the unsubscribing. */
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * Attaches this device for voice with no microphone, keeping a call with every other person's
   * voice device, hearing them (D281 §1); again after a failure, it tries again.
   */
  readonly hear: () => void;
  /**
   * Talk: opens the microphone, processed as processing says (the welcome's tuning), and sends it
   * on every call, hearing first if it was not: from a person's gesture (D281 §2).
   */
  readonly start: (processing: MicrophoneProcessing) => Promise<void>;
  /** Stop talking: closes the microphone and sends nothing, still hearing everyone (D281 §2). */
  readonly stop: () => void;
  /** Ends every call, detaches, and closes the microphone: the page is done with voice. */
  readonly leave: () => void;
  readonly setMuted: (isMuted: boolean) => void;
  /** How loud memberId's voice plays, from 0 to partnerGainMost (D281 §4). */
  readonly setPartnerGain: (memberId: number, gain: number) => void;
  /** This person's voice going out now, a root-mean-square from 0 to 1; 0 while not talking. */
  readonly readMicrophoneLevel: () => number;
  /**
   * How loud each other person's voice comes now, by member id, from 0 to 1, before this person's
   * volume for it: what their talking ring reads where their voice plays (D742 §1).
   */
  readonly readHeardLevels: () => Promise<ReadonlyMap<number, number>>;
  /** Whom this device cannot hear now, by member id, each look against the one before (HearingJudge). */
  readonly readUnheard: () => Promise<ReadonlySet<number>>;
}

/**
 * The page's one connection of the membership, held for voice until released (D759): voice rides it, as a
 * page is one device to its session whatever it shows, and is no second device of its own.
 */
interface HeldVoiceConnection {
  readonly connection: TogetherConnection & RelaysVoiceSignals & TellsLink & TellsVoiceSending;
  /** Lets the connection go: the page closes it once nothing else holds it. */
  readonly release: () => void;
}

export interface TogetherVoiceOptions<Microphone extends VoiceMicrophone> extends Pick<
  TogetherConnectionOptions,
  "monotonicMs"
> {
  /**
   * Holds the page's connection of the membership for voice, opened by whoever holds it; the
   * holder makes the device one that takes calls (a "panel" or "both" role: the others call no other).
   */
  readonly holdConnection: () => HeldVoiceConnection;
  /** The relay's ICE servers for this membership (GET /together/{id}/ice). */
  readonly fetchIceServers: () => Promise<readonly IceServer[]>;
  readonly devices: VoiceDevices<Microphone>;
  /**
   * The hosted relay a call that has not connected without it asks (D727 §2), and what its account
   * says of the page (§5); absent, or without credentials, every call is made as ever.
   */
  readonly relay?: VoiceRelay | undefined;
  /** What every other person's voice is scaled by (D768 §2); 1, as they came, where absent. */
  readonly voicesGain?: VoicesGain | undefined;
}

const offSnapshot: VoiceSnapshot = {
  status: "off",
  failure: undefined,
  isHearing: false,
  isMuted: false,
  partnerGains: {},
  isConnected: false,
  partners: [],
  tuning: startingTuning,
};

/**
 * How long the relay's ICE servers are used before a new call asks for them again: half of their
 * credentials' day (D243 §8), so a call made late in a long session is not refused by the relay
 * (M4's audit).
 */
export const iceServersFreshForMs: number = 12 * 60 * 60 * 1000;

/**
 * How long a failed call waits before it is made again, by how many times in a row it has failed;
 * the last wait for every one after (D281 §6). A call that connects starts the count again.
 */
export const callRetryWaitsMs: readonly number[] = [1000, 2000, 4000, 8000, 10_000];

/** How long a call may take to connect before it is failed and made again (D281 §6). */
export const callConnectsWithinMs = 15_000;

class VoiceSession<Microphone extends VoiceMicrophone> implements TogetherVoice {
  readonly #options: TogetherVoiceOptions<Microphone>;
  readonly #listeners = new Set<() => void>();
  readonly #calls = new Map<number, CallEntry<Microphone>>();
  #snapshot = offSnapshot;
  /** The microphone, open while its person talks; one that opens after a stop is closed at once. */
  readonly #microphone: TalkingMicrophone<Microphone>;
  #connection: HeldVoiceConnection["connection"] | undefined;
  /** Lets the held connection go (HeldVoiceConnection.release); undefined while none is held. */
  #release: (() => void) | undefined;
  #unsubscribes: (() => void)[] = [];
  /** This device's id on the voice connection now: a new one on each welcome. */
  #ownDeviceId: number | undefined;
  #iceServers: Promise<readonly IceServer[]> = Promise.resolve([]);
  /** When the ICE servers were last asked for, on the monotonic clock. */
  #iceServersAskedMonoMs = 0;
  #lastIceServers: readonly IceServer[] = [];
  #measuring: ReturnType<typeof setInterval> | undefined;
  /** Stops this connection's looks at voice's link (watchCallsLink). */
  #stopLookingAtLink: (() => void) | undefined;
  /** How many times in a row each partner device's call has failed (D281 §6). */
  readonly #failures = new Map<number, number>();
  /**
   * The relay rung each partner device's call connected through, for the session's life: its later
   * calls ask it at once. Voice's own, apart from the page's connection to its core (D727 §2).
   */
  readonly #relayNeeded = new Map<number, number>();
  readonly #hearing = new HearingJudge();

  constructor(options: TogetherVoiceOptions<Microphone>) {
    this.#options = options;
    this.#microphone = new TalkingMicrophone(options.devices, {
      reopened: (microphone) => {
        this.#talkWith(microphone);
      },
      failed: (error) => {
        this.#failedToOpen(error);
      },
    });
  }

  readonly snapshot = (): VoiceSnapshot => this.#snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly hear = (): void => {
    if (this.#connection !== undefined) {
      return;
    }
    this.#options.devices.prepareToHear();
    this.#change({
      ...this.#snapshot,
      isHearing: true,
      failure: undefined,
    });
    this.#attach();
  };

  readonly start = async (processing: MicrophoneProcessing): Promise<void> => {
    if (this.#snapshot.status === "starting" || this.#snapshot.status === "on") {
      return;
    }
    this.hear();
    this.#change({
      ...this.#snapshot,
      status: "starting",
      failure: undefined,
    });
    // A stop meanwhile closes the opening (TalkingMicrophone.close): undefined, as for a failure.
    const microphone = await this.#microphone.open(processing);
    if (microphone === undefined) {
      return;
    }
    this.#talkWith(microphone);
    this.#change({ ...this.#snapshot, status: "on", isMuted: false });
  };

  /** Sends microphone, opened, on every call, told to the core's log. */
  #talkWith(microphone: Microphone): void {
    for (const entry of this.#calls.values()) {
      entry.call?.send(microphone);
    }
    this.#connection?.note({ kind: "voiceTalk", why: "talking" });
  }

  /** The microphone did not open: voice failed, saying why, and the others are still heard. */
  #failedToOpen(error: unknown): void {
    this.#closeMicrophone();
    this.#change({
      ...this.#snapshot,
      status: "failed",
      failure: microphoneFailureOf(error),
    });
    // The browser's own words are for the log, never the person's screen (D758).
    reportFailure(error, "Orpheum: the microphone did not open", {
      whatFailed: "voice: opening the microphone",
    });
  }

  readonly stop = (): void => {
    if (this.#microphone.current !== undefined) {
      this.#connection?.note({ kind: "voiceTalk", why: "stopped" });
    }
    this.#closeMicrophone();
    this.#change({ ...this.#snapshot, status: "off", isMuted: false });
  };

  /** Closes the microphone and any opening of it, the calls sending nothing; others are still heard. */
  #closeMicrophone(): void {
    if (this.#microphone.current !== undefined) {
      for (const entry of this.#calls.values()) {
        entry.call?.send(undefined);
      }
    }
    this.#microphone.close();
  }

  /** Turns voice off: the page is done with it, told to the core's log as left. */
  readonly leave = (): void => {
    this.#end();
  };

  /** Turns voice off, telling the core's log the person left. */
  #end(): void {
    this.#connection?.note({ kind: "voiceOff", why: "left" });
    this.#closeMicrophone();
    this.#closeCalls();
    for (const unsubscribe of this.#unsubscribes) {
      unsubscribe();
    }
    this.#unsubscribes = [];
    clearInterval(this.#measuring);
    this.#measuring = undefined;
    this.#stopLookingAtLink?.();
    this.#connection?.setSendingVoice(false);
    this.#release?.();
    this.#release = undefined;
    this.#connection = undefined;
    this.#ownDeviceId = undefined;
    this.#change({ ...offSnapshot, partnerGains: this.#snapshot.partnerGains });
  }

  readonly setMuted = (isMuted: boolean): void => {
    if (this.#microphone.current === undefined) {
      return;
    }
    this.#microphone.setMuted(isMuted);
    this.#connection?.note({ kind: "voiceTalk", why: isMuted ? "muted" : "unmuted" });
    this.#change({ ...this.#snapshot, isMuted });
  };

  readonly setPartnerGain = (memberId: number, gain: number): void => {
    const partnerGain = ownGainOf(gain);
    this.#change({
      ...this.#snapshot,
      partnerGains: { ...this.#snapshot.partnerGains, [memberId]: partnerGain },
    });
    this.#regain();
  };

  /** Plays every call at its gain again, a gain or the voices' balance having moved (D768 §2). */
  #regain(): void {
    for (const entry of this.#calls.values()) {
      entry.call?.setGain(this.#gainOf(entry.memberId));
    }
  }

  readonly readMicrophoneLevel = (): number =>
    this.#microphone.current === undefined || this.#snapshot.isMuted
      ? 0
      : this.#options.devices.readMicrophoneLevel();

  readonly readHeardLevels = async (): Promise<ReadonlyMap<number, number>> =>
    await heardLevelsOf(this.#calls.values());

  readonly readUnheard = async (): Promise<ReadonlySet<number>> =>
    await this.#hearing.look(heardCallsOf(this.#calls.values(), this.#connection?.snapshot()));

  /** How loud memberId's voice plays: as set, else as it came, scaled by the balance (playedGain). */
  #gainOf(memberId: number): number {
    return playedGain(this.#snapshot.partnerGains[memberId] ?? 1, this.#options.voicesGain);
  }

  #change(next: VoiceSnapshot): void {
    this.#snapshot = next;
    this.#connection?.setSendingVoice(next.status === "on" && !next.isMuted);
    setVoiceLive(
      next.status === "on" && next.partners.some((partner) => partner.state === "connected"),
    );
    for (const listener of this.#listeners) {
      listener();
    }
  }

  #partners(): VoicePartner[] {
    return [...this.#calls.values()].map((entry) => entry.partner());
  }

  /**
   * Holds the page's connection of this membership for voice, and follows what it says from now:
   * it may be connected already, as the page's other parts hold it too.
   */
  #attach(): void {
    const { connection, release } = this.#options.holdConnection();
    this.#connection = connection;
    this.#release = release;
    this.#unsubscribes = [
      connection.subscribe(() => {
        this.#follow(connection);
      }),
      connection.subscribeToVoiceSignals((fromDeviceId, signal) => {
        this.#hear(fromDeviceId, signal);
      }),
      followVoicesGain(this.#options.voicesGain, () => {
        this.#regain();
      }),
    ];
    this.#follow(connection);
    this.#measuring = setInterval(() => {
      this.#reportCalls(connection);
    }, voiceStatsEveryMs);
    // The calls connected now, whose measures judge this device's link (D740 §10).
    this.#stopLookingAtLink = watchCallsLink(
      () => connectedCallsOf(this.#calls.values()).map((connected) => connected.call),
      connection,
    );
  }

  /** Tells the core's log how each connected call is going (D262 §1). */
  #reportCalls(connection: TogetherConnection): void {
    for (const entry of this.#calls.values()) {
      this.#reportCall(connection, entry);
    }
  }

  /** Tells the core's log how one call is going, if it is connected. */
  #reportCall(connection: TogetherConnection, entry: CallEntry<Microphone>): void {
    const { call } = entry;
    if (call === undefined || entry.isClosed || entry.partner().state !== "connected") {
      return;
    }
    call.measure().then(
      (stats) => {
        connection.note({
          kind: "voiceStats",
          // What the Talk button's ring reads now, to say whether a still ring read nothing; and what
          // the microphone's levelling and the browser did to it, to say whether the room was raised.
          voice: {
            partnerDeviceId: entry.deviceId,
            ...stats,
            ...this.#options.devices.measureMicrophone(),
            ringLevel: this.readMicrophoneLevel(),
            partnerGain: this.#gainOf(entry.memberId),
          },
        });
      },
      () => undefined, // a call that cannot say is said nothing of; its next measure may
    );
  }

  /** Keeps a call with every other person's voice device the session's roster lists. */
  #follow(connection: TogetherConnection): void {
    const session = connection.snapshot();
    const isConnected = session.status === "connected";
    if (isConnected && session.deviceId !== this.#ownDeviceId) {
      // Welcomed anew, as a new device: the others end their calls with the old one, and so does
      // this one, and every call is made again.
      this.#closeCalls();
      this.#ownDeviceId = session.deviceId;
      this.#askForIceServers();
    }
    if (session.status === "ended") {
      this.#closeCalls();
    } else if (isConnected && session.memberId !== undefined) {
      this.#keepCallsWith(partnersIn(session.roster, session.memberId));
    }
    this.#change({
      ...this.#snapshot,
      isConnected,
      partners: this.#partners(),
      tuning: session.tuning,
      endReason: session.status === "ended" ? session.endReason : undefined,
      endMovedTo: session.status === "ended" ? session.endMovedTo : undefined,
    });
  }

  /** The relay's ICE servers, or the last ones given when asking fails. */
  #askForIceServers(): void {
    this.#iceServersAskedMonoMs = this.#options.monotonicMs();
    this.#iceServers = this.#fetchIceServers();
  }

  async #fetchIceServers(): Promise<readonly IceServer[]> {
    try {
      this.#lastIceServers = await this.#options.fetchIceServers();
    } catch {
      // The last ones still serve, as they last a day (D243 §8); with none, ICE tries directly.
    }
    return this.#lastIceServers;
  }

  #keepCallsWith(partners: readonly PartnerDevice[]): void {
    const wanted = new Set(partners.map((partner) => partner.deviceId));
    for (const [deviceId, entry] of this.#calls) {
      if (!wanted.has(deviceId)) {
        entry.close();
        this.#calls.delete(deviceId);
      }
    }
    for (const partner of partners) {
      if (!this.#calls.has(partner.deviceId)) {
        this.#calls.set(partner.deviceId, this.#startCall(partner));
      }
    }
  }

  /**
   * A call with partner, made once the ICE servers are known, after afterMs when it is made again;
   * the lower device id offers. Signalling heard meanwhile waits its turn on it. One not connected
   * within callConnectsWithinMs is failed, and so made again (D281 §6). It asks the relay rung
   * relay's need, the relay's servers beside its own, where the credentials name it; one this device
   * offers asks, where none is given, the rung its partner's calls last connected through (D727 §2).
   */
  #startCall(partner: PartnerDevice, afterMs = 0, relay?: CallRelay): CallEntry<Microphone> {
    const entry = new CallEntry<Microphone>(
      partner,
      (this.#ownDeviceId ?? 0) < partner.deviceId,
      () => {
        this.#setState(entry, "failed");
      },
    );
    const asking = relay ?? (entry.isOffering ? this.#rememberedRelay(entry.deviceId) : undefined);
    entry.askRelay(asking);
    entry.madeMonoMs = this.#options.monotonicMs() + afterMs;
    entry.connectTimer = setTimeout(() => {
      if (entry.partner().state !== "connected") {
        this.#setState(entry, "failed");
      }
    }, afterMs + callConnectsWithinMs);
    // A call made long after the last ask asks again: the relay's credentials last a day (D243 §8).
    if (this.#options.monotonicMs() - this.#iceServersAskedMonoMs > iceServersFreshForMs) {
      this.#askForIceServers();
    }
    const iceServers = this.#iceServers;
    entry.run(async () => {
      if (afterMs > 0) {
        await waitMs(afterMs);
      }
      const servers = await iceServers;
      const relayServers = await this.#relayServers(entry.need);
      if (entry.isClosed) {
        return;
      }
      entry.madeMonoMs = this.#options.monotonicMs();
      const call = this.#options.devices.startCall({
        iceServers: [...servers, ...relayServers],
        // Its person talking by the time the call is made sends from the start.
        microphone: this.#microphone.current,
        events: {
          onCandidate: (candidate) => {
            this.#send(entry, { candidate });
          },
          onState: (state) => {
            this.#setState(entry, state);
          },
        },
      });
      entry.call = call;
      call.setGain(this.#gainOf(entry.memberId));
      if (entry.isOffering) {
        // The offer says its rung, so its answer is made with the relay's servers too (D727 §2).
        const sdp = await call.offer();
        this.#send(entry, entry.need > 0 ? { sdp, relay: entry.need } : { sdp });
        this.#noteStep(entry.deviceId, "offered");
      }
    });
    return entry;
  }

  /** The rung a call this device offers to deviceId asks first: the one its calls connected through. */
  #rememberedRelay(deviceId: number): CallRelay | undefined {
    const remembered = this.#relayNeeded.get(deviceId);
    const need =
      remembered === undefined
        ? undefined
        : relayNeedOf(this.#options.relay?.credentials(), remembered);
    return need === undefined ? undefined : { need, asked: "remembered" };
  }

  /** The relay's servers of the rung of need, none for 0 or without credentials, or where they fail. */
  async #relayServers(need: number): Promise<readonly IceServer[]> {
    const credentials = this.#options.relay?.credentials();
    if (need === 0 || credentials === undefined) {
      return [];
    }
    // Credentials that cannot be fetched again leave the call to its own servers.
    return await relayServersOf(credentials, need).catch(() => []);
  }

  /**
   * Makes a call this device offered again with the relay's servers beside its own, once it has not
   * connected voiceRelayAfterMs after its offer was accepted and the credentials name a relay: a
   * call made again, not a failure, its attempt without the relay read as it was given up for the
   * account (D727 §2, §5).
   */
  #askRelayLater(entry: CallEntry<Microphone>): void {
    const need = relayNeedOf(this.#options.relay?.credentials(), 1);
    if (entry.need > 0 || need === undefined) {
      return;
    }
    entry.waitForRelay(() => {
      if (entry.isClosed || entry.partner().state === "connected") {
        return;
      }
      const hadMs = this.#options.monotonicMs() - entry.madeMonoMs;
      const withoutRelay = this.#readCall(entry).then((reading) => attemptOf(reading, hadMs));
      entry.close();
      const relayed = this.#startCall(entry, 0, { need, asked: "late", withoutRelay });
      this.#calls.set(entry.deviceId, relayed);
      this.#change({ ...this.#snapshot, partners: this.#partners() });
    });
  }

  /** What the call reads of itself, asked before it is closed; unreadCall where it cannot read. */
  #readCall(entry: CallEntry<Microphone>): Promise<VoiceCallReading> {
    return (entry.call?.diagnose() ?? Promise.resolve(unreadCall)).catch(() => unreadCall);
  }

  /**
   * Tells the core's log, once, the account of a call that asked the relay, as it connected or
   * failed: read before it is closed (D727 §5). Only the offering side sends it, one a call.
   */
  #noteRelayed(entry: CallEntry<Microphone>, outcome: "connected" | "failed"): void {
    const asked = entry.takeRelayAsked();
    const relay = this.#options.relay;
    if (asked === undefined || relay === undefined) {
      return;
    }
    const hadMs = this.#options.monotonicMs() - entry.madeMonoMs;
    void Promise.all([this.#readCall(entry), asked.withoutRelay]).then(
      ([reading, withoutRelay]) => {
        this.#connection?.note({
          kind: "voiceRelayed",
          partnerDeviceId: entry.deviceId,
          relayAccount: {
            asked: asked.asked,
            relay: relayWordOf(entry.need),
            outcome,
            withoutRelay,
            withRelay: attemptOf(reading, hadMs),
            carriedBy: reading.carriedBy,
            browser: relay.browser,
            ...networkOf(relay.network()),
          },
        });
      },
    );
  }

  /** Signalling from another device, taken in turn on its call; none from a device not called. */
  #hear(fromDeviceId: number, signal: VoiceSignal): void {
    let entry = this.#calls.get(fromDeviceId);
    if (entry === undefined) {
      this.#noteStep(fromDeviceId, "signalDropped");
      return;
    }
    const need = "sdp" in signal ? (signal.relay ?? 0) : entry.need;
    if (!entry.isOffering && (("sdp" in signal && entry.hasAnswered) || need !== entry.need)) {
      // The other made the call again, after a failure this side did not see, or with another relay
      // rung, its servers asked on both ends together (D727 §2): so does this one.
      entry.close();
      entry = this.#startCall(entry, 0, { need });
      this.#calls.set(fromDeviceId, entry);
    }
    const heard = entry;
    heard.run(async () => {
      const call = heard.call;
      if (call === undefined) {
        return;
      }
      if ("candidate" in signal) {
        // A candidate that does not fit is one path fewer, never a failed call.
        await call.addCandidate(signal.candidate).catch(() => undefined);
      } else if (heard.isOffering) {
        await call.accept(signal.sdp);
        this.#noteStep(heard.deviceId, "accepted");
        this.#askRelayLater(heard);
      } else {
        heard.hasAnswered = true;
        this.#send(heard, { sdp: await call.answer(signal.sdp) });
        this.#noteStep(heard.deviceId, "answered");
      }
    });
  }

  /** Tells the core's log the step a call with partnerDeviceId took. */
  #noteStep(partnerDeviceId: number, why: VoiceCallStep): void {
    this.#connection?.note({ kind: "voiceCall", partnerDeviceId, why });
  }

  /**
   * Tells the core's log a call failed, with what it read of itself as it failed: asked
   * before the call is closed and noted once read; noted without it where no call was made yet, or
   * it could not read.
   */
  #noteFailed(entry: CallEntry<Microphone>): void {
    const partnerDeviceId = entry.deviceId;
    const diagnosing = entry.call?.diagnose();
    if (diagnosing === undefined) {
      this.#noteStep(partnerDeviceId, "failed");
      return;
    }
    void diagnosing.then(
      (diagnosis: VoiceCallDiagnosis) => {
        // Its four kinds and counts alone: the pair that carried it is the relay's account's.
        const { iceState, ownCandidates, partnerCandidates, candidatePairs } = diagnosis;
        this.#connection?.note({
          kind: "voiceCall",
          partnerDeviceId,
          why: "failed",
          iceState,
          ownCandidates,
          partnerCandidates,
          candidatePairs,
        });
      },
      () => {
        this.#noteStep(partnerDeviceId, "failed");
      },
    );
  }

  #send(entry: CallEntry<Microphone>, signal: VoiceSignal): void {
    if (!entry.isClosed) {
      this.#connection?.sendVoiceSignal(entry.deviceId, signal);
    }
  }

  /**
   * A call's new state. A call that failed is made again after a wait that grows with each failure
   * in a row, its microphone sent on the new one as it was (D281 §6, the owner: "auto-reconnect
   * until the user turns off the voice button").
   */
  #setState(entry: CallEntry<Microphone>, state: VoiceCallState): void {
    if (entry.isClosed) {
      return;
    }
    if (state === "failed") {
      // Read before #makeAgain closes it.
      this.#noteFailed(entry);
      this.#noteRelayed(entry, "failed");
      this.#makeAgain(entry);
      return;
    }
    if (state === "connected" && entry.partner().state !== state) {
      this.#noteStep(entry.deviceId, state);
      this.#noteRelayed(entry, "connected");
      if (entry.isOffering && entry.need > 0) {
        this.#relayNeeded.set(entry.deviceId, entry.need);
      }
      const connection = this.#connection;
      if (connection !== undefined) {
        // The first measure soon after: a call that carries silence, or plays to no one, is said
        // before its people give up on it (the owner's test, 2026-10-08: calls of 8 s).
        setTimeout(() => {
          this.#reportCall(connection, entry);
        }, voiceFirstStatsAfterMs);
      }
    }
    if (state === "connected") {
      this.#failures.delete(entry.deviceId);
    }
    entry.setState(state);
    this.#change({ ...this.#snapshot, partners: this.#partners() });
  }

  /** Makes a failed call again, after its wait, in its place; it shows as connecting meanwhile. */
  #makeAgain(failed: CallEntry<Microphone>): void {
    failed.close();
    if (this.#calls.get(failed.deviceId) !== failed) {
      return; // already replaced, or its device gone
    }
    const failures = (this.#failures.get(failed.deviceId) ?? 0) + 1;
    this.#failures.set(failed.deviceId, failures);
    const afterMs = callRetryWaitsMs[Math.min(failures, callRetryWaitsMs.length) - 1] ?? 0;
    // One this device answers keeps its rung, the offer that comes saying whether it changed; one it
    // offers asks the rung its partner's calls last connected through, if any (D727 §2).
    const relay = failed.isOffering ? undefined : { need: failed.need };
    this.#calls.set(failed.deviceId, this.#startCall(failed, afterMs, relay));
    this.#change({ ...this.#snapshot, partners: this.#partners() });
  }

  #closeCalls(): void {
    for (const entry of this.#calls.values()) {
      entry.close();
    }
    this.#calls.clear();
  }
}

/**
 * A person's voice in their session (watch-together.md, Voice; D68, D193 §4, D281): hearing, it
 * attaches a second device of the membership as its panel (D338 §4), no microphone, then keeps
 * one audio call with every other person's voice device in the roster, the lower device id making
 * the offer, through the relay's ICE servers. Talk opens the microphone and sends it on those calls,
 * and stopping closes it, neither making a call again. A device leaving the roster ends its call; a
 * new welcome, after the voice socket connects again, makes every call again; a call that fails,
 * or does not connect in time, is made again after a wait that grows to callRetryWaitsMs's last. Muting switches the microphone's tracks off;
 * each person's gain sets how loud their voice plays.
 */
export function createTogetherVoice<Microphone extends VoiceMicrophone>(
  options: TogetherVoiceOptions<Microphone>,
): TogetherVoice {
  return new VoiceSession(options);
}
