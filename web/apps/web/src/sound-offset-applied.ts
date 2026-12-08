// SPDX-License-Identifier: MPL-2.0

import { canMoveSoundEarlier, newAudioContext, soundOffset } from "@orpheum/player";
import { longestSoundOffsetMs } from "@orpheum/player/without-hls";
import { useEffect, type RefObject } from "react";

import { soundLatencyMemory } from "./sound-latency.ts";

/** The sound offset the video plays with (sound-delay.tsx, D537 §1), held to what the player can play. */

/** A sound offset held to the furthest the player moves the sound either way. */
export function heldToLongest(ms: number): number {
  return Math.min(Math.max(ms, -longestSoundOffsetMs), longestSoundOffsetMs);
}

/** Whether a sound wanted ms from its picture is earlier than the film can play it: its own file's. */
export function isEarlierRefusedFor(
  videoRef: RefObject<HTMLVideoElement | null>,
  ms: number,
): boolean {
  const video = videoRef.current;
  return ms < 0 && video !== null && !canMoveSoundEarlier(video);
}

/**
 * Plays the sound of the video in videoRef ms from its picture, the device's and the file's added
 * (D537 §1), held to the furthest the player plays either way: whichever control is drawn applies
 * the one sum, as each hears the same values.
 */
export function useSoundOffsetApplied(
  videoRef: RefObject<HTMLVideoElement | null>,
  ms: number,
): void {
  const heldMs = heldToLongest(ms);
  useEffect(() => {
    const video = videoRef.current;
    if (video !== null) {
      soundOffset(video, newAudioContext, soundLatencyMemory()).setMs(heldMs);
    }
  }, [heldMs, videoRef]);
}
