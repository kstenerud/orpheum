// SPDX-License-Identifier: MPL-2.0

/**
 * The most the others' voices are made louder than they came: a microphone with no gain control
 * (no processing at all) came through too quiet beside the film even at 1 (the owner's
 * test, 2026-10-06).
 */
export const partnerGainMost = 4;

/**
 * The scale every other person's voice plays at on top of their own gain, the person's Voices ↔
 * Film balance kept on the device (D768 §2), and its changes.
 */
export interface VoicesGain {
  readonly read: () => number;
  /** Calls listener whenever the scale changes; returns the unsubscribing. */
  readonly subscribe: (listener: () => void) => () => void;
}

/** A person's own gain as set: from 0 to partnerGainMost (D281 §4). */
export function ownGainOf(gain: number): number {
  return Math.min(partnerGainMost, Math.max(0, gain));
}

/**
 * How loud a voice plays at its own gain, own, scaled by voicesGain, 1 where there is none, never
 * past partnerGainMost (D768 §2).
 */
export function playedGain(own: number, voicesGain: VoicesGain | undefined): number {
  return ownGainOf(own * (voicesGain?.read() ?? 1));
}

/** Calls listener as voicesGain changes, where there is one; returns the unsubscribing. */
export function followVoicesGain(
  voicesGain: VoicesGain | undefined,
  listener: () => void,
): () => void {
  return (
    voicesGain?.subscribe(listener) ??
    (() => {
      // Nothing was followed.
    })
  );
}
