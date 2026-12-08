// SPDX-License-Identifier: MPL-2.0

import { gainAfterVolume, newAudioContext, ownFileGainAfterVolume } from "@orpheum/player";
import { canSetVolume, isWebAudioLate } from "@orpheum/player/without-hls";
import type { components } from "@orpheum/sdk";
import { useEffect, type RefObject } from "react";

import { soundLatencyMemory } from "./sound-latency.ts";

/**
 * Levelling's gain (D226) as the player applies it: a playback's sound level, the gain added after
 * the volume, and the raise left to the ladder on a device whose Web Audio is late (D436). The
 * switch and its notes are levelling.tsx's.
 */

/** What brings a sound to the level, as the server measured it (D226). */
export type Levelling = components["schemas"]["LevellingBody"];

/** A playback's sound: what levels it, and what its copy already carries. */
export interface SoundLevel {
  readonly levelling: Levelling;
  /** Already in the sound, put in when its chunks were made; 0 for the original. */
  readonly carriedGainDb: number;
}

/** The sound of the original as it plays: what levels it, and nothing it carries already. */
export function soundLevelOf(
  decision: Pick<components["schemas"]["StartPlaybackOutputBody"], "levelling">,
): SoundLevel {
  return { levelling: decision.levelling, carriedGainDb: 0 };
}

/**
 * The gain the player adds after the volume: the levelling when it is on, less what the sound
 * already carries, so turning it off takes a copy's gain back out (D226 §4).
 */
export function addedGainDb(level: SoundLevel, isOn: boolean): number {
  const wantedDb = isOn && level.levelling.isMeasured ? level.levelling.gainDb : 0;
  return wantedDb - level.carriedGainDb;
}

/**
 * Whether this page may set a media element's volume: the platform's answer, so a fresh element
 * gives it. A page rendered with no document, on a server, has no element to level.
 */
export function pageCanSetVolume(): boolean {
  return typeof document === "undefined" || canSetVolume(document.createElement("video"));
}

/**
 * Applies levelling's gain after the volume, where the page may set the volume, as the switch, isOn,
 * stands: whoever holds the switch, drawn or not (D226 §4). A film playing its own file on a device
 * whose Web Audio is late takes none (D436).
 */
export function useLevelGain(
  level: SoundLevel,
  isOn: boolean,
  played: { readonly videoRef: RefObject<HTMLVideoElement | null>; readonly isOwnFile?: boolean },
): void {
  const addedDb = addedGainDb(level, isOn);
  const { videoRef, isOwnFile = false } = played;
  useEffect(() => {
    const video = videoRef.current;
    if (video !== null) {
      const gainOf = isOwnFile ? ownFileGainAfterVolume : gainAfterVolume;
      gainOf(video, newAudioContext, soundLatencyMemory()).setDb(addedDb);
    }
  }, [addedDb, videoRef, isOwnFile]);
}

/** The files this page has asked to raise on their ladders, each once (useRaiseLeftToTheLadder). */
const raisesAsked = new Set<number>();

/**
 * Asks for the film again, once, through askAgain, where levelling, on as the server keeps it, raises
 * the sound playing, and this device's sound through Web Audio is too late to raise it by
 * (isWebAudioLate): the ladder's sound, which the server makes with the gain, carries the raise, as
 * the dialogue boost's move does (D436, D336 §3). A film the server answers with its own file again,
 * having no ladder to give, is not asked for again. A device never measured levels through Web Audio
 * and learns, and is not moved during the film it learns in.
 */
export function useRaiseLeftToTheLadder(
  fileId: number,
  level: SoundLevel,
  asked: { readonly isLevellingKept: boolean; readonly askAgain: (() => void) | undefined },
): void {
  const { isLevellingKept, askAgain } = asked;
  const isWanted =
    isLevellingKept && addedGainDb(level, true) > 0 && isWebAudioLate(soundLatencyMemory());
  useEffect(() => {
    if (!isWanted || askAgain === undefined || raisesAsked.has(fileId)) {
      return;
    }
    raisesAsked.add(fileId);
    askAgain();
  }, [isWanted, fileId, askAgain]);
}
