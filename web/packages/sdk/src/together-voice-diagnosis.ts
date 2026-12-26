// SPDX-License-Identifier: MPL-2.0

import { firstCharacters } from "./characters.ts";
import { familyOf, iceServersText } from "./rtc-candidates.ts";
import type { IceServer } from "./rtc-types.ts";

/**
 * What a voice call that failed read of itself as it failed, for the core's log: its ICE and
 * gathering states and the ICE servers it was given, each side's candidates and the pairs it tried.
 * Kinds, states and counts alone: every word is one of a closed set, so no address, port, mDNS name
 * or server's host reaches it. Six calls that each went offered, answered and accepted failed at the
 * connect timer, and their notes said nothing of why (production, 2026-12-15).
 */
export interface VoiceCallDiagnosis {
  /** "ice checking, gathering complete; servers stun 2, stuns 0, turn 0, turns 0". */
  readonly iceState: string;
  /** This side's candidates: "2 host mDNS udp, 1 srflx IPv4 udp", or "none". */
  readonly ownCandidates: string;
  /** The other side's candidates as this one received them, alike. */
  readonly partnerCandidates: string;
  /** The pairs tried, each own→partner, with its state: "2 failed host→srflx udp, 1 waiting …". */
  readonly candidatePairs: string;
}

/**
 * A call's diagnosis with the pair that carries it: an account of a call that asked the relay says
 * which pair carried it, direct or relayed (D727 §5).
 */
export interface VoiceCallReading extends VoiceCallDiagnosis {
  /** The pair carrying the call, own→partner by type, with its protocol: "relay→host udp", or "none". */
  readonly carriedBy: string;
}

/** A diagnosis of a call that could not read itself: its account still goes (D727 §5). */
export const unreadCall: VoiceCallReading = {
  iceState: "unread",
  ownCandidates: "unread",
  partnerCandidates: "unread",
  candidatePairs: "unread",
  carriedBy: "none",
};

/** The most characters of each of a diagnosis's texts, as the core takes them (diagnosisTextMost). */
export const voiceCallDiagnosisTextMost = 300;

/** The most kinds of pair a diagnosis names; the rest are counted as "+N more". */
export const candidatePairKindsMost = 8;

/** What a call's peer connection says of its ICE as it fails (RTCPeerConnection's own fields). */
export interface CallIceStates {
  readonly iceConnectionState: string;
  readonly iceGatheringState: string;
}

/** value when it is one of words, else "other": a browser's word never carries anything else. */
function oneOf(value: unknown, words: readonly string[]): string {
  return typeof value === "string" && words.includes(value) ? value : "other";
}

const candidateTypes = ["host", "srflx", "prflx", "relay"] as const;
const protocols = ["udp", "tcp"] as const;
const pairStates = ["frozen", "waiting", "in-progress", "failed", "succeeded"] as const;
const iceConnectionStates = [
  "new",
  "checking",
  "connected",
  "completed",
  "disconnected",
  "failed",
  "closed",
] as const;
const gatheringStates = ["new", "gathering", "complete"] as const;

/** A candidate's statistics told by its type, family and protocol: "host mDNS udp"; never its address. */
function candidateKindOf(candidate: Record<string, unknown> | undefined): string {
  if (candidate === undefined) {
    return "unknown";
  }
  const address = candidate["address"] ?? candidate["ip"];
  const family = typeof address === "string" && address !== "" ? familyOf(address) : "hidden";
  return `${oneOf(candidate["candidateType"], candidateTypes)} ${family} ${oneOf(candidate["protocol"], protocols)}`;
}

/** The pair's type on each end and its protocol: "host→srflx udp". */
function pairEndsOf(
  pair: Record<string, unknown>,
  byId: ReadonlyMap<unknown, Record<string, unknown>>,
): string {
  const own = byId.get(pair["localCandidateId"]);
  const partner = byId.get(pair["remoteCandidateId"]);
  const typeOf = (candidate: Record<string, unknown> | undefined): string =>
    oneOf(candidate?.["candidateType"], candidateTypes);
  return `${typeOf(own)}→${typeOf(partner)} ${oneOf(own?.["protocol"], protocols)}`;
}

/** The pair's ends with its state: "failed host→srflx udp". */
function pairKindOf(
  pair: Record<string, unknown>,
  byId: ReadonlyMap<unknown, Record<string, unknown>>,
): string {
  return `${oneOf(pair["state"], pairStates)} ${pairEndsOf(pair, byId)}`;
}

/**
 * The pair carrying the call, by its ends (pairEndsOf), or "none": the one its transport selected
 * (Chrome, Safari), else the one marked selected (Firefox), else a nominated one that succeeded.
 */
function carryingPairOf(
  reports: readonly Record<string, unknown>[],
  byId: ReadonlyMap<unknown, Record<string, unknown>>,
): string {
  const transport = reports.find((report) => report["type"] === "transport");
  const pairs = reports.filter((report) => report["type"] === "candidate-pair");
  const carrying =
    byId.get(transport?.["selectedCandidatePairId"]) ??
    pairs.find((pair) => pair["selected"] === true) ??
    pairs.find((pair) => pair["nominated"] === true && pair["state"] === "succeeded");
  return carrying === undefined ? "none" : pairEndsOf(carrying, byId);
}

/** Each kind with its count, in the order first seen, at most most of them: "2 host IPv4 udp, …". */
function countsText(kinds: readonly string[], most = Number.POSITIVE_INFINITY): string {
  if (kinds.length === 0) {
    return "none";
  }
  const counts = new Map<string, number>();
  for (const kind of kinds) {
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const named = Array.from(counts).slice(0, most);
  const left = kinds.length - named.reduce((sum, [, count]) => sum + count, 0);
  const texts = named.map(([kind, count]) => `${String(count)} ${kind}`);
  return (left > 0 ? [...texts, `+${String(left)} more`] : texts).join(", ");
}

/**
 * What a call reads of itself (VoiceCallReading): from its peer connection's states, the
 * ICE servers it was given, and its statistics' candidate and candidate-pair reports, each text cut
 * to voiceCallDiagnosisTextMost.
 */
export function voiceCallDiagnosisOf(
  reports: readonly Record<string, unknown>[],
  states: CallIceStates,
  iceServers: readonly IceServer[],
): VoiceCallReading {
  const ofType = (type: string): Record<string, unknown>[] =>
    reports.filter((report) => report["type"] === type);
  const byId = new Map(reports.map((report) => [report["id"], report]));
  const ice = `ice ${oneOf(states.iceConnectionState, iceConnectionStates)}, gathering ${oneOf(states.iceGatheringState, gatheringStates)}`;
  const servers = iceServersText({ iceServers: [...iceServers] });
  return {
    iceState: firstCharacters(`${ice}; servers ${servers}`, voiceCallDiagnosisTextMost),
    ownCandidates: firstCharacters(
      countsText(ofType("local-candidate").map(candidateKindOf)),
      voiceCallDiagnosisTextMost,
    ),
    partnerCandidates: firstCharacters(
      countsText(ofType("remote-candidate").map(candidateKindOf)),
      voiceCallDiagnosisTextMost,
    ),
    candidatePairs: firstCharacters(
      countsText(
        ofType("candidate-pair").map((pair) => pairKindOf(pair, byId)),
        candidatePairKindsMost,
      ),
      voiceCallDiagnosisTextMost,
    ),
    carriedBy: carryingPairOf(reports, byId),
  };
}
