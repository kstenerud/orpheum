// SPDX-License-Identifier: MPL-2.0

import { runtimeProperty } from "./runtime-global.ts";

/**
 * How a call's sound plays where it is received: through Web Audio, running, at the person's gain;
 * or through its audio element, Web Audio being suspended, interrupted (iOS, as the microphone
 * opens; WebKit 273511), closed, or absent ("element").
 */
export type VoicePlayback =
  | "webAudio"
  | "elementSuspended"
  | "elementInterrupted"
  | "elementClosed"
  | "element"
  /** Its element refused to play for want of a tap, Web Audio not running: no one hears it. */
  | "elementBlocked"
  /**
   * Web Audio runs, but its element refused to play for want of a tap: Chrome feeds a remote stream
   * to Web Audio only while an element plays it, so no one hears it there (the owner's test,
   * 2026-12-15, where this read "webAudio").
   */
  | "webAudioElementBlocked";

/**
 * How a voice plays as playback says, its element refused to play or not: refused, no one hears it,
 * Web Audio running or not, as Chrome feeds Web Audio a remote stream only while an element plays it.
 */
export function refusedPlaybackOf(playback: VoicePlayback, isRefused: boolean): VoicePlayback {
  if (!isRefused) {
    return playback;
  }
  return playback === "webAudio" ? "webAudioElementBlocked" : "elementBlocked";
}

/**
 * A voice call as its receiver measured it since it began (D262 §1): how far its sound came (the
 * round trip), how long the jitter buffer held it and aimed to on average, the share of samples
 * concealed apart from silence, what a listener hears go missing, packets never received, packets
 * that came too late to play and packets FEC recovered, and its path: "direct", or the relay's
 * "udp", "tcp" or "tls" (D262 §4). And how loud, on average from 0 to 1, what it received and what
 * its microphone sent were, and how the sound plays: a call that carries packets of silence, or
 * sound nobody plays, says so (the owner's test, 2026-10-08, where an iPhone and an Android phone
 * connected and neither heard the other). And playedLevel, the loudest its Web Audio played of the
 * voice since it last said, after the person's volume for it: Chrome's received level reads 0 while
 * the voice's element is muted, as it is while Web Audio plays it, so a call whose sound arrived and
 * was not heard said nothing of whether anything was played (production, 2026-11-30). It is 0 while
 * the element plays the voice.
 */
export interface VoiceCallStats {
  readonly roundTripMs: number;
  readonly jitterBufferMs: number;
  readonly jitterBufferTargetMs: number;
  readonly concealedShare: number;
  readonly packetsLost: number;
  /** Packets received, beside packetsLost the share lost (together-link.ts). */
  readonly packetsReceived: number;
  /**
   * The share of its own voice's packets the partner last reported lost, 0 to 1 (RTCP's fraction
   * lost): its link's sending side, which what it receives does not show.
   */
  readonly sentLossShare: number;
  readonly packetsLate: number;
  readonly fecPackets: number;
  readonly path: "direct" | "udp" | "tcp" | "tls";
  readonly receivedLevel: number;
  readonly sentLevel: number;
  /** The bitrate its own voice is encoded at now, in kbit/s, where the browser says (Chrome); 0 where not. */
  readonly sentKbps: number;
  readonly playback: VoicePlayback;
  readonly playedLevel: number;
  /**
   * Whether the voice's audio element is paused, absent where the call has no element yet; and whether
   * the page has ever had a tap or a key (navigator.userActivation.hasBeenActive), absent where the
   * browser does not say. A guest on Firefox for Android heard no voice after Join, its element not
   * refused, with nothing to say whether it played or whether the page had a tap (the owner,
   * 2026-12-20).
   */
  readonly isElementPaused?: boolean;
  readonly hasPageBeenActive?: boolean;
}

/** How a call's voice plays now, which its statistics' reports do not say (voiceCallStatsOf). */
export interface VoicePlayedNow {
  readonly playback: VoicePlayback;
  /** The loudest Web Audio played of it since last asked. */
  readonly playedLevel: number;
  /** Whether its audio element is paused; undefined where it has none yet. */
  readonly isElementPaused: boolean | undefined;
}

/** Whether the page has ever had a tap or a key, undefined where the browser does not say. */
export function hasPageBeenActive(): boolean | undefined {
  const activation = runtimeProperty("navigator", "userActivation");
  if (typeof activation !== "object" || activation === null) {
    return undefined;
  }
  const hasBeenActive: unknown = Reflect.get(activation, "hasBeenActive");
  return typeof hasBeenActive === "boolean" ? hasBeenActive : undefined;
}

/** How often a voice call's statistics go to the core's log, and how soon after it connects first. */
export const voiceStatsEveryMs = 10_000;
export const voiceFirstStatsAfterMs = 2000;

/** A report's number field, or 0 where it has none. */
function numberIn(report: Record<string, unknown> | undefined, key: string): number {
  const value = report?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** The average level, 0 to 1, of the sound a report measured: the root of its mean energy. */
function levelIn(report: Record<string, unknown> | undefined): number {
  const seconds = numberIn(report, "totalSamplesDuration");
  const level = seconds > 0 ? Math.sqrt(numberIn(report, "totalAudioEnergy") / seconds) : 0;
  return Math.round(level * 1000) / 1000;
}

/**
 * A call's statistics from its RTCPeerConnection's reports: its audio's received stream and the
 * remote side's report on what it sent, the microphone's source, and the local candidate of the
 * pair it chose; and how its sound plays now (played) and whether its page has had a tap, which the
 * reports do not say.
 */
export function voiceCallStatsOf(
  reports: readonly Record<string, unknown>[],
  played: VoicePlayedNow,
): VoiceCallStats {
  const audio = (type: string): Record<string, unknown> | undefined =>
    reports.find((report) => report["type"] === type && report["kind"] === "audio");
  const inbound = audio("inbound-rtp");
  const emitted = numberIn(inbound, "jitterBufferEmittedCount");
  const received = numberIn(inbound, "totalSamplesReceived");
  const audible =
    numberIn(inbound, "concealedSamples") - numberIn(inbound, "silentConcealedSamples");
  const pair = reports.find(
    (report) =>
      report["type"] === "candidate-pair" &&
      report["nominated"] === true &&
      report["state"] === "succeeded",
  );
  const local = reports.find((report) => report["id"] === pair?.["localCandidateId"]);
  const hasBeenActive = hasPageBeenActive();
  return {
    roundTripMs: Math.round(numberIn(audio("remote-inbound-rtp"), "roundTripTime") * 1000),
    jitterBufferMs:
      emitted > 0 ? Math.round((numberIn(inbound, "jitterBufferDelay") / emitted) * 1000) : 0,
    jitterBufferTargetMs:
      emitted > 0 ? Math.round((numberIn(inbound, "jitterBufferTargetDelay") / emitted) * 1000) : 0,
    concealedShare: received > 0 ? Math.max(0, audible) / received : 0,
    packetsLost: numberIn(inbound, "packetsLost"),
    packetsReceived: numberIn(inbound, "packetsReceived"),
    sentLossShare: numberIn(audio("remote-inbound-rtp"), "fractionLost"),
    packetsLate: numberIn(inbound, "packetsDiscarded"),
    fecPackets: numberIn(inbound, "fecPacketsReceived"),
    path: local?.["candidateType"] === "relay" ? relayPathOf(local["relayProtocol"]) : "direct",
    receivedLevel: levelIn(inbound),
    sentLevel: levelIn(audio("media-source")),
    sentKbps: Math.round(numberIn(audio("outbound-rtp"), "targetBitrate") / 1000),
    playback: played.playback,
    playedLevel: Math.round(played.playedLevel * 1000) / 1000,
    ...(played.isElementPaused === undefined ? {} : { isElementPaused: played.isElementPaused }),
    ...(hasBeenActive === undefined ? {} : { hasPageBeenActive: hasBeenActive }),
  };
}

/** The relay's protocol, as a path; one the browser does not name is "udp", ICE's first. */
function relayPathOf(protocol: unknown): VoiceCallStats["path"] {
  return protocol === "tcp" || protocol === "tls" ? protocol : "udp";
}
