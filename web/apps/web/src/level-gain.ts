// SPDX-License-Identifier: MPL-2.0

import { gainAfterVolume, newAudioContext, ownFileGainAfterVolume } from "@orpheum/player";
import { isWebAudioLate } from "@orpheum/player/without-hls";
import type { components } from "@orpheum/sdk/gen/api";
import { useEffect, useState, type RefObject } from "react";

import { useFileWaits } from "./file-waits.ts";
import { useIsVolumeSettable } from "./film-volume.ts";
import { useIsGuest } from "./play-guest.ts";
import { soundLatencyMemory } from "./sound-latency.ts";

/**
 * Levelling's gain (D226) as the player applies it: a playback's sound level, taken up once measured
 * as it plays, the gain added after the volume, and the raise left to the ladder on a device whose
 * Web Audio is late (D436). Levelling is always on, no person's switch (D754 §2).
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
 * The gain the player adds after the volume: the levelling, where the sound is measured, less what
 * the sound already carries (D226 §4).
 */
export function addedGainDb(level: SoundLevel): number {
  const wantedDb = level.levelling.isMeasured ? level.levelling.gainDb : 0;
  return wantedDb - level.carriedGainDb;
}

/**
 * The level of a sound not measured when its playback started, taken from its file's levellings once
 * the server has measured its track: a film measured as it plays is levelled at once, not when it is
 * played again (D226 §6; the plan's item 8 of 2026-11-02, VQ50). A sound measured already, or
 * carrying a gain of its own, stands as it is.
 */
export function measuredLevel(
  level: SoundLevel,
  levellings: readonly Levelling[] | undefined,
  audioTrackIndex: number | undefined,
): SoundLevel {
  if (level.levelling.isMeasured || level.carriedGainDb !== 0 || audioTrackIndex === undefined) {
    return level;
  }
  const taken = levellings?.[audioTrackIndex];
  return taken?.isMeasured === true ? { levelling: taken, carriedGainDb: 0 } : level;
}

/**
 * The sound playing, level, as its file's waits say it once measured (measuredLevel): the waits are
 * asked for while the sound is not measured and the page may set the volume, and no longer once it
 * is.
 */
export function useMeasuredLevel(
  fileId: number,
  level: SoundLevel,
  audioTrackIndex: number | undefined,
): SoundLevel {
  const canApplyGain = useIsVolumeSettable();
  const [levellings, setLevellings] = useState<readonly Levelling[] | undefined>(undefined);
  const taken = measuredLevel(level, levellings, audioTrackIndex);
  // A guest is refused its file's waits (D469 §4, D471): it plays the level it was given.
  const isGuest = useIsGuest();
  const isWanted = canApplyGain && !taken.levelling.isMeasured && !isGuest;
  const waits = useFileWaits(fileId, isWanted);
  const said = waits?.levellings ?? undefined;
  if (said !== undefined && said !== levellings) {
    // Taken up as it is drawn, React's way of keeping what a render learned (react.dev, "Adjusting
    // some state when a prop changes"); the waits keep that answer once no longer asked for.
    setLevellings(said);
  }
  return taken;
}

/**
 * Applies levelling's gain after the volume, where the page may set the volume, drawn or not
 * (D226 §4). A film playing its own file on a device whose Web Audio is late takes none (D436).
 */
export function useLevelGain(
  level: SoundLevel,
  played: { readonly videoRef: RefObject<HTMLVideoElement | null>; readonly isOwnFile?: boolean },
): void {
  const addedDb = addedGainDb(level);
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
 * Asks for the film again, once, through askAgain, where levelling raises the sound playing, and this device's sound through Web Audio is too late to raise it by
 * (isWebAudioLate): the ladder's sound, which the server makes with the gain, carries the raise, as
 * the dialogue boost's move does (D436, D336 §3). A film the server answers with its own file again,
 * having no ladder to give, is not asked for again. A device never measured levels through Web Audio
 * and learns, and is not moved during the film it learns in.
 */
export function useRaiseLeftToTheLadder(
  fileId: number,
  level: SoundLevel,
  askAgain: (() => void) | undefined,
): void {
  const isWanted = addedGainDb(level) > 0 && isWebAudioLate(soundLatencyMemory());
  useEffect(() => {
    if (!isWanted || askAgain === undefined || raisesAsked.has(fileId)) {
      return;
    }
    raisesAsked.add(fileId);
    askAgain();
  }, [isWanted, fileId, askAgain]);
}
