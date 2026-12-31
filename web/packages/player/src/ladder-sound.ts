// SPDX-License-Identifier: MPL-2.0

import type { PlaybackDecision } from "@orpheum/sdk/playback-request";

import type { ChunkedPlayback } from "./chunked.ts";
import type { SoundAskedBy, SoundChoiceCause } from "./hls.ts";

// Which of a film's ladder sounds a player plays, as every view plays and switches them, the web's
// pages and the cast receiver alike (playback-assembled-once.md phase 4): each audio rendition of its
// ladder by its place, the one it starts on, and the one way a sound changes as the film plays, the
// dialogue boost turned on or off or another audio track chosen, switched in place
// (audio-switch-and-retiming-2026-11-01.md §1.2).

/** The sound a film plays on its ladder: its audio track, by its place, and whether it is boosted. */
export interface PlayingSound {
  readonly audioTrackIndex: number;
  readonly isBoosted: boolean;
}

/** A film's tracks as its decision names them; an older core's may name none. */
export type DecidedTracks = PlaybackDecision["tracks"] | undefined;

/** What of a chunked playback switches its sound in place. */
export type SwitchesSound = Pick<ChunkedPlayback, "setAudioRendition" | "canSwitchSoundInPlace">;

/**
 * The audio rendition of a film's ladder that plays sound: its place among the ladder's sounds, which
 * its tracks list in its master playlist's order, each track's standard mix then its boosted one,
 * both made by renditions.AudioRenditionsOf; undefined where the ladder has no such mix, or the
 * tracks are the file's own.
 */
export function ladderAudioRenditionIndex(
  tracks: DecidedTracks,
  sound: PlayingSound,
): number | undefined {
  const index = (tracks?.sounds ?? []).findIndex(
    (each) =>
      !each.isOriginal &&
      each.audioTrackIndex === sound.audioTrackIndex &&
      each.isBoosted === sound.isBoosted,
  );
  return index < 0 ? undefined : index;
}

/**
 * Chooses sound in place in playback for cause, and tells heard once it is heard: false, choosing
 * nothing, where the ladder names no such sound (index undefined) or playback cannot switch in place
 * (the element's own HLS; canSwitchSoundInPlace, by engine).
 */
export function chooseSoundInPlace(
  playback: SwitchesSound | undefined,
  index: number | undefined,
  choice: {
    readonly cause: SoundChoiceCause;
    readonly heard: () => void;
    /** Who asked for it, for its note (D903 §3). */
    readonly askedBy?: SoundAskedBy | undefined;
  },
): boolean {
  if (playback === undefined || index === undefined || !playback.canSwitchSoundInPlace) {
    return false;
  }
  playback.setAudioRendition(index, choice.cause, {
    onHeard: choice.heard,
    askedBy: choice.askedBy,
  });
  return true;
}

/**
 * Why the ladder's sound changes as it plays, for its player's note, where the boost is turned on or
 * off; another track chosen is "trackChosen" (playTrackChosen).
 */
export function soundChoiceCause(chosen: PlayingSound): SoundChoiceCause {
  return chosen.isBoosted ? "boostOn" : "boostOff";
}

/**
 * The audio rendition a film's ladder starts with, for its sound: the track's boosted mix when the
 * boost is on and the ladder has it; else undefined, its master playlist's default, the track's
 * standard mix (chunks.MasterPlaylist).
 */
export function ladderStartingAudio(
  tracks: DecidedTracks,
  sound: PlayingSound | undefined,
): number | undefined {
  return sound?.isBoosted === true ? ladderAudioRenditionIndex(tracks, sound) : undefined;
}

/**
 * Plays an audio track chosen on a film's ladder in place, the way the boost is switched: its boosted
 * mix where the person left the boost on and the track has one, else its standard mix. Where the
 * player cannot switch in place, the element's own HLS or a ladder a stalled player moved to, whose
 * sounds no decision named, askAgain is called: the Play page asks for the film again from where it
 * stands (audio-switch-and-retiming-2026-11-01.md §1.2, §1.5 Q3); a guest and a receiver play on.
 */
export function playTrackChosen(
  chosen: {
    readonly audioTrackIndex: number;
    readonly isBoostOn: boolean;
    readonly tracks: DecidedTracks;
    /** Who asked for it, for the player's note (D903 §3). */
    readonly askedBy?: SoundAskedBy | undefined;
  },
  ways: {
    readonly playSound:
      | ((sound: PlayingSound, cause: SoundChoiceCause, askedBy?: SoundAskedBy) => boolean)
      | undefined;
    readonly askAgain: () => void;
  },
): void {
  const { audioTrackIndex, isBoostOn, tracks, askedBy } = chosen;
  const isBoosted =
    isBoostOn &&
    ladderAudioRenditionIndex(tracks, { audioTrackIndex, isBoosted: true }) !== undefined;
  if (ways.playSound?.({ audioTrackIndex, isBoosted }, "trackChosen", askedBy) !== true) {
    ways.askAgain();
  }
}
