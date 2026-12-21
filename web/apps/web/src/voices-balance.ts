// SPDX-License-Identifier: MPL-2.0

import { partnerGainMost, type VoicesGain } from "@orpheum/sdk/together-voice-gain";

import { keptLevel, useKeptLevel } from "./kept-level.ts";

/** Where this browser keeps the voices' balance, 0 (the Film end) to 1 (the Voices end), as a number. */
export const voicesBalanceKey = "orpheum.sound.voicesBalance";

/** The balance's middle, where every voice plays as it arrives, levelled (D768 §2). */
const middle = 0.5;

/**
 * The Voices ↔ Film balance on this device (D768): one slider's place, from 0, the Film end, to 1,
 * the Voices end, kept in the browser as the film's volume is (D768 §3); its middle where none is
 * kept. It scales every other person's voice and never the film, so it does the same on an iPhone,
 * where a page cannot set the film's volume (D754 §1).
 */
const kept = keptLevel(voicesBalanceKey, middle);

/**
 * What every voice is scaled by at balance: silent at the Film end, as it arrives at the middle, and
 * partnerGainMost at the Voices end (D768 §2), in a straight line on each side of the middle.
 */
export function voicesGainAt(balance: number): number {
  if (balance <= middle) {
    return Math.max(0, balance / middle);
  }
  return 1 + ((Math.min(1, balance) - middle) / middle) * (partnerGainMost - 1);
}

/** Sets the voices' balance, kept within 0 and 1, and tells whoever follows it. */
export function setVoicesBalance(balance: number): void {
  kept.set(balance);
}

/** The voices' balance now. */
export function voicesBalance(): number {
  return kept.read();
}

/** Forgets the balance read, so the next read is the browser's again: a test's page loaded anew. */
export function forgetVoicesBalanceRead(): void {
  kept.forgetRead();
}

/** The voices' balance, re-rendering as it changes. */
export function useVoicesBalance(): number {
  return useKeptLevel(kept);
}

/** The scale every voice plays at, as the balance gives it, for the session's voice to follow. */
export const balancedVoicesGain: VoicesGain = {
  read: () => voicesGainAt(kept.read()),
  subscribe: kept.subscribe,
};
