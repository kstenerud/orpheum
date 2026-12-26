// SPDX-License-Identifier: MPL-2.0

import { setPageAudio } from "@orpheum/sdk/page-audio";
import type {
  HeardLevel,
  MicrophoneProcessing,
  VoiceCall,
  VoiceCallSetup,
  VoiceCallState,
  VoiceDevices,
} from "@orpheum/sdk/together-voice-call";
import { voiceCodecOrder, withOpusSettings } from "@orpheum/sdk/together-voice-codec";
import { type VoiceCallReading, voiceCallDiagnosisOf } from "@orpheum/sdk/together-voice-diagnosis";
import type { MicrophoneMeasured } from "@orpheum/sdk/together-voice-level";
import {
  type VoiceCallStats,
  voiceCallStatsOf,
  type VoicePlayedNow,
} from "@orpheum/sdk/together-voice-stats";

import { followLoss, markHighPriority } from "./voice-sender.ts";
import {
  heardLevelOf,
  type PlayedVoice,
  playbackOf,
  playVoice,
  TapWaiting,
} from "./voice-played.ts";

import {
  appliedProcessingOf,
  type LevelledMicrophone,
  levelMicrophone,
  meterMicrophone,
} from "./voice-web-audio.ts";

/**
 * The microphone as voice asks for it. Echo of the film is kept out by headphones (D63, tier 1),
 * so echo cancelling is rarely needed, and on Android it puts the phone in a call, which turns the
 * film down and takes its volume buttons (the owner's test, 2026-10-06). Gain control and noise
 * suppression apart from it are Chrome's own on Android, no call, but Firefox on Android still
 * makes a call of them (the owner's test, 2026-10-07); without gain control a voice is quiet.
 */
export function microphoneConstraints(processing: MicrophoneProcessing): MediaStreamConstraints {
  return {
    audio: {
      echoCancellation: processing.shouldCancelEcho,
      noiseSuppression: processing.shouldLevel,
      autoGainControl: processing.shouldLevel,
    },
    video: false,
  };
}

/** The browser's microphone; a page that cannot reach one (no https) fails as NotSupportedError. */
async function openBrowserMicrophone(processing: MicrophoneProcessing): Promise<MediaStream> {
  // Absent, not merely refused, outside a secure context: the http address on a home network.
  if (!("mediaDevices" in navigator)) {
    throw new DOMException("this page cannot reach a microphone", "NotSupportedError");
  }
  return await navigator.mediaDevices.getUserMedia(microphoneConstraints(processing));
}

/** A call's state, from its RTCPeerConnection's; a dropped path is one being set up again. */
function callStateOf(state: RTCPeerConnectionState): VoiceCallState {
  switch (state) {
    case "connected":
      return "connected";
    case "failed":
    case "closed":
      return "failed";
    case "new":
    case "connecting":
    case "disconnected":
      return "connecting";
  }
}

/** One of the other's ICE candidates, from the JSON text it sent. */
function candidateFrom(text: string): RTCIceCandidateInit {
  const parsed: unknown = JSON.parse(text);
  const field = (name: string): unknown =>
    typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, name) : undefined;
  const candidate = field("candidate");
  const sdpMid = field("sdpMid");
  const sdpMLineIndex = field("sdpMLineIndex");
  const usernameFragment = field("usernameFragment");
  return {
    candidate: typeof candidate === "string" ? candidate : "",
    sdpMid: typeof sdpMid === "string" ? sdpMid : null,
    sdpMLineIndex: typeof sdpMLineIndex === "number" ? sdpMLineIndex : null,
    usernameFragment: typeof usernameFragment === "string" ? usernameFragment : null,
  };
}

/**
 * Lists RED first among the codecs each of peer's audio transceivers takes (voiceCodecOrder), where
 * the browser lets a page choose them.
 */
function preferRed(peer: RTCPeerConnection): void {
  const codecs = RTCRtpReceiver.getCapabilities("audio")?.codecs;
  if (codecs === undefined) {
    return;
  }
  for (const transceiver of peer.getTransceivers()) {
    if ("setCodecPreferences" in transceiver) {
      transceiver.setCodecPreferences(voiceCodecOrder(codecs));
    }
  }
}

/** Takes a description peer made as its own, with voice's Opus settings, and returns what it took. */
async function takeOwn(peer: RTCPeerConnection, made: RTCSessionDescriptionInit): Promise<string> {
  const sdp = withOpusSettings(made.sdp ?? "");
  await peer.setLocalDescription({ type: made.type, sdp });
  return sdp;
}

/** The call as its receiver measured it so far, and how its sound plays (voiceCallStatsOf). */
async function measureCall(
  peer: RTCPeerConnection,
  played: VoicePlayedNow,
): Promise<VoiceCallStats> {
  return voiceCallStatsOf(await reportsOf(peer), played);
}

/** Each of peer's statistics' reports, as a plain record. */
async function reportsOf(peer: RTCPeerConnection): Promise<Record<string, unknown>[]> {
  const reports: Record<string, unknown>[] = [];
  (await peer.getStats()).forEach((report: Record<string, unknown>) => {
    reports.push({ ...report });
  });
  return reports;
}

/** What a failed call reads of itself: peer's ICE states now, its statistics, and its ICE servers. */
async function diagnoseCall(
  peer: RTCPeerConnection,
  iceServers: VoiceCallSetup<MediaStream>["iceServers"],
): Promise<VoiceCallReading> {
  const states = {
    iceConnectionState: peer.iceConnectionState,
    iceGatheringState: peer.iceGatheringState,
  };
  return voiceCallDiagnosisOf(await reportsOf(peer), states, iceServers);
}

/** Sends microphone on sender, raised to a speaking level where the browser's levelling is off; or nothing. */
function sendOn(
  sender: RTCRtpSender,
  microphone: MediaStream | undefined,
  levelOf: (microphone: MediaStream) => LevelledMicrophone | undefined,
): void {
  const levelled = microphone === undefined ? undefined : levelOf(microphone);
  levelled?.follow(sender);
  const track = levelled?.sentTrack() ?? microphone?.getAudioTracks()[0] ?? null;
  void sender.replaceTrack(track).catch(() => undefined);
}

/** What a browser call is made with, beside its setup: where its voice plays and how it is sent. */
interface BrowserCallWays {
  readonly context: AudioContext | undefined;
  /** The microphone raised to a speaking level, where the browser's levelling is off. */
  readonly levelOf: (microphone: MediaStream) => LevelledMicrophone | undefined;
  /** The senders of every call, each while it lasts, whose statistics give the level sent. */
  readonly sending: Set<RTCRtpSender>;
  /** The voices waiting for a tap to play. */
  readonly waiting: TapWaiting;
}

/**
 * One call over the browser's RTCPeerConnection, playing what comes from the start and sending the
 * microphone while its person talks: one audio transceiver that sends and receives, whose sender's
 * track is put and taken away with no new offer (D281 §1, §2). The offerer adds its transceiver;
 * the answerer takes the one the offer made, as a transceiver added before an offer arrives is never
 * matched to it, and a microphone put on it went nowhere (the owner's test, 2026-10-11: an
 * iPhone's voice unheard).
 */
class BrowserCall implements VoiceCall<MediaStream> {
  readonly #peer: RTCPeerConnection;
  readonly #ways: BrowserCallWays;
  #transceiver: RTCRtpTransceiver | undefined;
  #microphone: MediaStream | undefined;
  #gain = 1;
  #played: PlayedVoice | undefined;
  readonly #iceServers: VoiceCallSetup<MediaStream>["iceServers"];
  /** The diagnosis being read, which the peer's close waits for: a closed peer's statistics may be empty. */
  #diagnosing: Promise<VoiceCallReading> | undefined;
  /** Stops following the partner's reports of loss, once the call has connected and begun it. */
  #stopFollowingLoss: (() => void) | undefined;

  constructor(setup: VoiceCallSetup<MediaStream>, ways: BrowserCallWays) {
    this.#ways = ways;
    this.#iceServers = setup.iceServers;
    this.#microphone = setup.microphone;
    this.#peer = new RTCPeerConnection({
      iceServers: [...setup.iceServers],
      iceTransportPolicy: "all", // standard ICE picks the path: direct, or through the relay (D193 §4)
    });
    const peer = this.#peer;
    peer.addEventListener("icecandidate", (event) => {
      if (event.candidate !== null) {
        setup.events.onCandidate(JSON.stringify(event.candidate.toJSON()));
      }
    });
    peer.addEventListener("connectionstatechange", () => {
      if (peer.connectionState === "connected" && this.#transceiver !== undefined) {
        markHighPriority([this.#transceiver.sender]);
        this.#stopFollowingLoss ??= followLoss(this.#transceiver.sender);
      }
      setup.events.onState(callStateOf(peer.connectionState));
    });
    peer.addEventListener("track", (event) => {
      this.#played?.stop();
      this.#played = playVoice(
        event.streams[0] ?? new MediaStream([event.track]),
        ways.context,
        ways.waiting,
      );
      this.#played.setGain(this.#gain);
    });
  }

  /** Takes transceiver as the call's own: it sends and receives, and sends the microphone if open. */
  #own(transceiver: RTCRtpTransceiver): void {
    this.#transceiver = transceiver;
    this.#ways.sending.add(transceiver.sender);
    Object.assign(transceiver, { direction: "sendrecv" });
    sendOn(transceiver.sender, this.#microphone, this.#ways.levelOf);
    preferRed(this.#peer);
  }

  readonly offer = async (): Promise<string> => {
    if (this.#transceiver === undefined) {
      this.#own(this.#peer.addTransceiver("audio", { direction: "sendrecv" }));
    }
    return await takeOwn(this.#peer, await this.#peer.createOffer());
  };

  readonly answer = async (offerSdp: string): Promise<string> => {
    await this.#peer.setRemoteDescription({ type: "offer", sdp: offerSdp });
    if (this.#transceiver === undefined) {
      this.#own(
        this.#peer.getTransceivers().find((each) => each.receiver.track.kind === "audio") ??
          this.#peer.addTransceiver("audio", { direction: "sendrecv" }),
      );
    }
    return await takeOwn(this.#peer, await this.#peer.createAnswer());
  };

  readonly accept = async (answerSdp: string): Promise<void> => {
    await this.#peer.setRemoteDescription({ type: "answer", sdp: answerSdp });
  };

  readonly addCandidate = async (candidate: string): Promise<void> => {
    await this.#peer.addIceCandidate(candidateFrom(candidate));
  };

  readonly setGain = (gain: number): void => {
    this.#gain = gain;
    this.#played?.setGain(gain);
  };

  readonly send = (microphone: MediaStream | undefined): void => {
    this.#microphone = microphone;
    if (this.#transceiver !== undefined) {
      sendOn(this.#transceiver.sender, microphone, this.#ways.levelOf);
    }
  };

  readonly measure = async (): Promise<VoiceCallStats> =>
    await measureCall(this.#peer, {
      playback: this.#played?.playback() ?? playbackOf(this.#ways.context),
      playedLevel: this.#played?.playedLevel() ?? 0,
      isElementPaused: this.#played?.isElementPaused(),
    });

  readonly readLevel = async (): Promise<HeardLevel> => {
    const reports = await this.#transceiver?.receiver.getStats();
    const read: Record<string, unknown>[] = [];
    reports?.forEach((report: Record<string, unknown>) => {
      read.push(report);
    });
    return heardLevelOf(read, this.#played?.comingLevel() ?? 0);
  };

  readonly diagnose = async (): Promise<VoiceCallReading> => {
    this.#diagnosing = diagnoseCall(this.#peer, this.#iceServers);
    return await this.#diagnosing;
  };

  readonly close = (): void => {
    if (this.#transceiver !== undefined) {
      this.#ways.sending.delete(this.#transceiver.sender);
    }
    this.#played?.stop();
    this.#stopFollowingLoss?.();
    const peer = this.#peer;
    if (this.#diagnosing === undefined) {
      peer.close();
      return;
    }
    void this.#diagnosing
      .catch(() => undefined)
      .finally(() => {
        peer.close();
      });
  };
}

/**
 * The level the calls send, from their statistics, for while iOS has interrupted the audio
 * context a microphone's meter reads through, as it does when the microphone opens (WebKit
 * 273511): read from the first call's sender every sentLevelEveryMs while the microphone is open.
 */
function sentLevelReader(sending: ReadonlySet<RTCRtpSender>): {
  readonly start: () => void;
  readonly stop: () => void;
  /** The level last read; undefined while no call's statistics have given one, as Firefox's do not. */
  readonly level: () => number | undefined;
} {
  let level: number | undefined;
  let reading: ReturnType<typeof setInterval> | undefined;
  const read = (): void => {
    const [sender] = sending;
    void sender
      ?.getStats()
      .then((reports) => {
        reports.forEach((report: Record<string, unknown>) => {
          const audioLevel = report["audioLevel"];
          if (report["type"] === "media-source" && typeof audioLevel === "number") {
            level = audioLevel;
          }
        });
      })
      .catch(() => undefined);
  };
  return {
    start: () => {
      clearInterval(reading);
      reading = setInterval(read, sentLevelEveryMs);
    },
    stop: () => {
      clearInterval(reading);
      reading = undefined;
      level = undefined;
    },
    level: () => level,
  };
}

/**
 * The events at which a browser lets a page start its sound, each of which resumes Web Audio
 * (resumeAtTaps): a finger's tap activates the page only as it lifts, so Firefox for Android refused
 * a resume at its touch's start, and a guest who tapped around the page heard no voice until Talk
 * (the owner's test, 2026-12-21; idiosyncrasies.md, "A finger's pointerdown does not let a page
 * start its sound"). A mouse's press and a key, a remote's included, activate it as they go down.
 */
export const resumingEvents = ["pointerdown", "pointerup", "keydown"] as const;

/**
 * Resumes context at the person's next tap or key anywhere on page while it does not run: iOS
 * suspends or interrupts it as the microphone opens, and resumes it only from a gesture (WebKit
 * 273511), and Firefox for Android makes it suspended where no gesture came before. Its voices play
 * through their elements meanwhile (playVoice).
 */
export function resumeAtTaps(
  context: {
    readonly state: string;
    readonly resume: () => Promise<void>;
    readonly addEventListener: (type: "statechange", listener: () => void) => void;
  },
  page: {
    readonly addEventListener: (
      type: (typeof resumingEvents)[number],
      listener: () => void,
    ) => void;
    readonly removeEventListener: (
      type: (typeof resumingEvents)[number],
      listener: () => void,
    ) => void;
  },
): void {
  const resume = (): void => {
    void context.resume().catch(() => undefined);
  };
  const follow = (): void => {
    const isPlaying = context.state === "running" || context.state === "closed";
    for (const type of resumingEvents) {
      if (isPlaying) {
        page.removeEventListener(type, resume);
      } else {
        page.addEventListener(type, resume);
      }
    }
  };
  context.addEventListener("statechange", follow);
  follow();
}

/**
 * At every tap anywhere on page, the tap that turns the film's sound on among them, readies voice to
 * be heard, its Web Audio made and resumed though no one has spoken yet, and plays the voices the
 * browser refused: an iPhone guest tapped for the film's sound and again to hear the voices (the
 * owner, 2026-10-13: "Is there a way to make it so that the iphone user only needs to tap once to
 * hear both video and voice?"), and iOS lets audio start only from a tap, a voice that starts later
 * playing through the Web Audio the tap started. A click, not a touch's start, which iOS does not
 * let play. A refused voice too though Web Audio runs, as a tap resumes it at the touch's start
 * (resumeAtTaps; an Android guest heard no one, the owner's test, 2026-12-15). Returns the stopping.
 */
export function playWaitingAtTaps(
  voice: {
    readonly prepareToHear: () => void;
    readonly isWaiting: () => boolean;
    readonly hasRefused: () => boolean;
    readonly playNow: () => void;
  },
  page: {
    readonly addEventListener: (type: "click", listener: () => void, isCapture: boolean) => void;
    readonly removeEventListener: (type: "click", listener: () => void, isCapture: boolean) => void;
  },
): () => void {
  const tapped = (): void => {
    voice.prepareToHear();
    if (voice.isWaiting() || voice.hasRefused()) {
      voice.playNow();
    }
  };
  page.addEventListener("click", tapped, true);
  return () => {
    page.removeEventListener("click", tapped, true);
  };
}

/**
 * What the Talk button's ring reads of the microphone (D281 §7). Levelled here, what the levelling
 * measured and sends: a second analyser on the same microphone read zeros on Firefox for Android,
 * hosting, while the levelling's heard the voice, which the iPhone heard at 0.1 (the owner's test,
 * 2026-10-11). Levelled by the browser, an analyser of its own.
 */
function ringMeterOf(
  microphone: MediaStream,
  context: AudioContext | undefined,
  level: LevelledMicrophone | undefined,
): ReturnType<typeof meterMicrophone> {
  if (level !== undefined) {
    return { read: level.sentLevel, close: () => undefined };
  }
  return context === undefined ? undefined : meterMicrophone(microphone, context);
}

/**
 * The louder of the microphone's meter, while its audio context runs, and the level a call's
 * statistics give, while one is up: the meter reads zeros on iOS (the owner's test, 2026-10-11, the
 * Talk ring still while the call's statistics gave 0.173), whose audio context is also interrupted as
 * the microphone opens (WebKit 273511), and Firefox's statistics give no level, its meter reading the
 * voice.
 */
function louderLevel(
  context: AudioContext | undefined,
  meter: { readonly read: () => number } | undefined,
  sent: { readonly level: () => number | undefined } | undefined,
): number {
  const metered = context?.state === "running" && meter !== undefined ? meter.read() : 0;
  return Math.max(metered, sent?.level() ?? 0);
}

/** How often the sent level is read from a call's statistics while the microphone is open, in ms. */
const sentLevelEveryMs = 200;

/** The browser's devices for voice, and the audio context its voices play through. */
export interface BrowserVoiceDevices extends VoiceDevices<MediaStream> {
  /**
   * Whether the others' voices wait for a tap: the browser refused to play them, and its Web Audio
   * does not run (the owner's test, 2026-10-11).
   */
  readonly isWaitingForATap: () => boolean;
  /** Calls listener as that may have changed; returns the unsubscribing. */
  readonly subscribeToTapWaiting: (listener: () => void) => () => void;
  /** From a tap: plays the voices that waited for one. */
  readonly playAtTap: () => void;
  /** Lets go of the page's audio context, kept for the next voice, and the microphone: once voice is over. */
  readonly close: () => void;
}

/**
 * The browser's microphone and RTCPeerConnection for voice, its voices played through the page's one
 * Web Audio context (pageVoiceContext). The context is made as voice is first heard, and resumed at
 * once where the browser lets it, else at the person's next tap (resumeAtTaps); its voices play
 * through their elements meanwhile (D281 §1).
 */
export function browserVoiceDevices(): BrowserVoiceDevices {
  return new BrowserDevices();
}

/** The page's audio context for voice (pageVoiceContext), once made. */
let pageContext: AudioContext | undefined;

/**
 * The page's one audio context for voice, made as voice is first readied and kept while the page
 * lasts, every voice's devices playing through it, so a tap that readied one voice readies the next:
 * a signed-in guest's Join readied the devices of the page it left, the voice of the Play page it
 * went to made a context of its own after the tap, and Firefox for Android kept that one suspended,
 * no voice heard until the guest's microphone opened (the owner's test, 2026-12-20).
 */
function pageVoiceContext(): AudioContext {
  if (pageContext === undefined || pageContext.state === "closed") {
    pageContext = new AudioContext();
    resumeAtTaps(pageContext, document);
  }
  return pageContext;
}

/** browserVoiceDevices's devices: the page's audio context for voice, and the microphone open now. */
class BrowserDevices implements BrowserVoiceDevices {
  #context: AudioContext | undefined;
  /** The microphone open now, levelled or not. */
  #microphone: MediaStream | undefined;
  /** The microphone open now, raised to a speaking level: one at a time, the last Talk's. */
  #levelled: { readonly microphone: MediaStream; readonly level: LevelledMicrophone } | undefined;
  /** The open microphone's meter, which the Talk button's ring reads (D281 §7). */
  #meter: ReturnType<typeof meterMicrophone>;
  readonly #sending = new Set<RTCRtpSender>();
  /** The level the calls send, which the ring reads too. */
  readonly #sent = sentLevelReader(this.#sending);
  readonly #waiting = new TapWaiting(() => this.#context);

  readonly isWaitingForATap = this.#waiting.isWaiting;
  readonly subscribeToTapWaiting = this.#waiting.subscribe;
  readonly playAtTap = this.#waiting.playNow;

  readonly prepareToHear = (): void => {
    if (this.#context === undefined && "AudioContext" in window) {
      // Voice is heard from the start, through Web Audio, before any microphone opens (D281): in the
      // browser's own session iOS then follows the silent switch, and an iPhone guest heard neither
      // voice nor the film, even after its tap for sound (the owner's VQ30, 2026-10-12). The session
      // plays as a film app's; the microphone, when it opens, makes it a call again.
      endCallAudio();
      this.#context = pageVoiceContext();
      this.#context.addEventListener("statechange", this.#waiting.changed);
      this.#waiting.changed();
      void this.#context.resume().catch(() => undefined);
    }
  };

  /** Voice readied at the person's every tap (playWaitingAtTaps), until it is closed. */
  readonly #stopTaps =
    typeof document === "undefined"
      ? (): void => undefined
      : playWaitingAtTaps(
          {
            prepareToHear: this.prepareToHear,
            isWaiting: this.#waiting.isWaiting,
            hasRefused: this.#waiting.hasRefused,
            playNow: this.#waiting.playNow,
          },
          document,
        );

  readonly openMicrophone = async (processing: MicrophoneProcessing): Promise<MediaStream> => {
    this.prepareToHear();
    startCallAudio();
    const microphone = await openBrowserMicrophone(processing);
    const context = this.#context;
    // iOS can pause the context as the microphone opens: it plays on once resumed. Never waited
    // for: Firefox keeps a resume pending until it lets the page play sound, and voice hung at
    // "Asking for your microphone" (the browser tier, 2026-10-06).
    void context?.resume().catch(() => undefined);
    this.#releaseMicrophone();
    // Without the browser's levelling, which on Android makes a call of voice, a phone's microphone
    // is too quiet to hear: it is raised here instead (the owner's choice, 2026-10-08).
    const level =
      processing.shouldLevel || context === undefined
        ? undefined
        : levelMicrophone(microphone, context);
    this.#microphone = microphone;
    this.#levelled = level === undefined ? undefined : { microphone, level };
    this.#meter = ringMeterOf(microphone, context, level);
    this.#sent.start();
    return microphone;
  };

  readonly readMicrophoneLevel = (): number =>
    louderLevel(this.#context, this.#meter, this.#sending.size > 0 ? this.#sent : undefined);

  readonly measureMicrophone = (): MicrophoneMeasured =>
    this.#microphone === undefined
      ? {}
      : { ...this.#levelled?.level.measure(), ...appliedProcessingOf(this.#microphone) };

  readonly microphoneClosed = (): void => {
    this.#releaseMicrophone();
    endCallAudio();
  };

  readonly startCall = (setup: VoiceCallSetup<MediaStream>): VoiceCall<MediaStream> =>
    new BrowserCall(setup, {
      context: this.#context,
      levelOf: (microphone) =>
        this.#levelled?.microphone === microphone ? this.#levelled.level : undefined,
      sending: this.#sending,
      waiting: this.#waiting,
    });

  readonly close = (): void => {
    this.#stopTaps();
    this.#releaseMicrophone();
    // The page's context is kept for the next voice, readied by the taps this one had (pageVoiceContext).
    this.#context?.removeEventListener("statechange", this.#waiting.changed);
    this.#context = undefined;
  };

  /** Undoes what was done for the open microphone: its levelling, its meter, reading its level. */
  #releaseMicrophone(): void {
    this.#levelled?.level.close();
    this.#levelled = undefined;
    this.#microphone = undefined;
    this.#meter?.close();
    this.#meter = undefined;
    this.#sent.stop();
  }
}

/** Before the microphone opens: the session back to the browser's own choice, a call's. */
function startCallAudio(): void {
  setPageAudio("auto");
}

/**
 * Before the microphone opens, and once it closes: the session told it plays only, so iOS plays the
 * page as a film app's whatever its silent switch, and leaves the call it made of voice at once, the
 * film's sound back on the speaker, rather than some 20 s later (the owner's test, 2026-10-08;
 * unconfirmed on a phone, VQ26).
 */
function endCallAudio(): void {
  setPageAudio("playback");
}
