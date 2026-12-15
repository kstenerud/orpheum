// SPDX-License-Identifier: MPL-2.0

import { rungsOf } from "./rtc-ladder.ts";
import type { RelayCredentials } from "./rtc-relay-credentials.ts";
import type { IceServer } from "./rtc-types.ts";
import type { VoiceCallDiagnosis } from "./together-voice-diagnosis.ts";

/**
 * How long after its offer was accepted a call made without the relay may take to connect before it
 * is made again with the relay's servers beside its own: D559 §1's figure (D727 §2).
 */
export const voiceRelayAfterMs = 3_000;

/** A browser's family, as the account of a call that asked the relay names it (D727 §5). */
export type VoiceBrowser = "chrome" | "firefox" | "safari" | "other";

/** What a voice call asks the relay by, and what its account says of the page (D727 §2, §5). */
export interface VoiceRelay {
  /** The relay credentials the device holds for its household now, undefined where none. */
  readonly credentials: () => RelayCredentials | undefined;
  readonly browser: VoiceBrowser;
  /** The browser's navigator.connection, undefined where it has none. */
  readonly network: () => object | undefined;
}

/** NetworkInformation's type, as the account names it; "unknown" where the browser says none. */
export type VoiceNetworkType =
  "bluetooth" | "cellular" | "ethernet" | "mixed" | "none" | "other" | "unknown" | "wifi" | "wimax";

/** NetworkInformation's effectiveType, as the account names it; "unknown" where the browser says none. */
export type VoiceEffectiveType = "slow-2g" | "2g" | "3g" | "4g" | "unknown";

/** What one attempt of a call read of itself, and how long it had, in ms. */
export interface VoiceAttempt extends VoiceCallDiagnosis {
  readonly ms: number;
}

/**
 * The account of a call that asked the relay, sent once its attempt with the relay connected or
 * failed (D727 §5): kinds, states and counts alone, never an address, port or name.
 */
export interface VoiceRelayAccount {
  /** "late": its attempt without the relay had not connected in time; "remembered": the page had needed it for this partner. */
  readonly asked: "late" | "remembered";
  /** The rung asked: the relay's UDP address alone, or its every address (D561 §2). */
  readonly relay: "udp" | "every";
  readonly outcome: "connected" | "failed";
  /** The attempt without the relay as it was given up: "late"'s alone. */
  readonly withoutRelay?: VoiceAttempt | undefined;
  readonly withRelay: VoiceAttempt;
  /** The pair that carried the call, "relay→host udp", or "none". */
  readonly carriedBy: string;
  readonly browser: VoiceBrowser;
  readonly networkType: VoiceNetworkType;
  readonly effectiveType: VoiceEffectiveType;
}

let heldCredentials: RelayCredentials | undefined;

/** Holds the relay credentials the page reached its core by, for its voice calls (D727 §1). */
export function holdRelayCredentials(credentials: RelayCredentials | undefined): void {
  heldCredentials = credentials;
}

/** The relay credentials the page holds, undefined where it reached its core without the discovery. */
export function heldRelayCredentials(): RelayCredentials | undefined {
  return heldCredentials;
}

/**
 * The need (rungsOf's) of the rung a call asking the relay at least atLeast asks: the relay's UDP
 * address first, its every address after (D727 §3); undefined where credentials name no relay, or
 * none above atLeast's, so the call is made as it was.
 */
export function relayNeedOf(
  credentials: RelayCredentials | undefined,
  atLeast: number,
): number | undefined {
  if (credentials === undefined) {
    return undefined;
  }
  return rungsOf(credentials.config).find((rung) => rung.need >= Math.max(1, atLeast))?.need;
}

/** The relay's servers of the rung of need, by credentials fresh for the attempt (D564 §3). */
export async function relayServersOf(
  credentials: RelayCredentials,
  need: number,
): Promise<readonly IceServer[]> {
  const config = await credentials.fresh();
  const rung = rungsOf(config).find((each) => each.need === need);
  return rung === undefined || need === 0 ? [] : (rung.configOf(config).iceServers ?? []);
}

/** How the account names the rung of need. */
export function relayWordOf(need: number): VoiceRelayAccount["relay"] {
  return need === 1 ? "udp" : "every";
}

/** An attempt's reading: its diagnosis's four kinds and counts, nothing else of it, and its ms. */
export function attemptOf(diagnosis: VoiceCallDiagnosis, ms: number): VoiceAttempt {
  return {
    ms: Math.max(0, Math.round(ms)),
    iceState: diagnosis.iceState,
    ownCandidates: diagnosis.ownCandidates,
    partnerCandidates: diagnosis.partnerCandidates,
    candidatePairs: diagnosis.candidatePairs,
  };
}

const networkTypes: readonly VoiceNetworkType[] = [
  "bluetooth",
  "cellular",
  "ethernet",
  "mixed",
  "none",
  "other",
  "wifi",
  "wimax",
];
const effectiveTypes: readonly VoiceEffectiveType[] = ["slow-2g", "2g", "3g", "4g"];

/** What connection (navigator.connection) says of the network, each word of its closed set. */
export function networkOf(connection: object | undefined): {
  readonly networkType: VoiceNetworkType;
  readonly effectiveType: VoiceEffectiveType;
} {
  const type: unknown = connection === undefined ? undefined : Reflect.get(connection, "type");
  const effective: unknown =
    connection === undefined ? undefined : Reflect.get(connection, "effectiveType");
  return {
    networkType: networkTypes.find((each) => each === type) ?? "unknown",
    effectiveType: effectiveTypes.find((each) => each === effective) ?? "unknown",
  };
}
