// SPDX-License-Identifier: MPL-2.0

import {
  chooseSoundInPlace,
  ladderAudioRenditionIndex,
  ladderStartingAudio,
  meterBufferGrowth,
  shapeChunkLoads,
  type ChunkedPlayback,
  type LinkMeter,
  type PlaybackFailed,
  type PlayingSound,
  type SoundAskedBy,
  type SoundChoiceCause,
} from "@orpheum/player";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";

import type { FilmParts } from "./film-parts.ts";
import { useChunkedPlayback } from "./ladder-playback.ts";
import { ladderSoundLevelOf } from "./ladder-sound.ts";
import type { SoundLevel } from "./level-gain.ts";
import type { LadderOffer } from "./moving-down.ts";
import { useServices } from "./services.ts";
import { monotonicMs } from "./use-together.ts";
import type { PlaybackDecision } from "./watching.ts";

// What the film player (film-player.tsx) runs for a film as it plays: a film on its ladder's
// playback with the sound it plays, what its stage reads of it, the tab's link shaping its chunk
// loads; and a film played as it is, its link measured from its buffer.

/**
 * A chunked playback (useChunkedPlayback) with the sound it plays, among its tracks' sounds: the one
 * it starts with, the boosted mix as the person left the boost, and another chosen by playSound, the
 * boost turned on or off or another track, heard once its chunk at the playhead has loaded, which a
 * playback started again, as for another place, starts with too; and the level of the sound heard,
 * which changes as the new one is heard, so the old never plays at the new one's gain.
 */
export function useLadderPlayback(
  videoRef: RefObject<HTMLVideoElement | null>,
  starting: {
    readonly offer: LadderOffer;
    readonly positionMs: number;
    readonly tracks: PlaybackDecision["tracks"] | undefined;
    readonly sound: PlayingSound | undefined;
    /** The track it plays where it names no sound of its tracks (ChunkedFilm's playedTrack). */
    readonly playedTrack: number | undefined;
    readonly shouldStartByRememberedLink: boolean;
    readonly mediaToken: string | undefined;
  },
  onFailed: PlaybackFailed,
): ReturnType<typeof useChunkedPlayback> & {
  readonly sound: PlayingSound | undefined;
  readonly heardLevel: SoundLevel | undefined;
  readonly playSound: (
    sound: PlayingSound,
    cause: SoundChoiceCause,
    askedBy?: SoundAskedBy,
  ) => boolean;
} {
  const { offer, positionMs, tracks, shouldStartByRememberedLink, mediaToken } = starting;
  useShapedByTheTabsLink();
  const [sound, setSound] = useState(starting.sound);
  const [heard, setHeard] = useState(starting.sound);
  const startAudioRef = useRef(ladderStartingAudio(tracks, starting.sound));
  // AirPlay plays the track the page plays as its grant is asked for (D521 §2): a lower quality a
  // stalled player moved to names none of its tracks, and plays the one its original played.
  const playingTrack = sound?.audioTrackIndex ?? starting.playedTrack;
  const chunked = useChunkedPlayback(
    videoRef,
    { offer, positionMs, startAudioRef, shouldStartByRememberedLink, mediaToken, playingTrack },
    onFailed,
  );
  const { playbackRef } = chunked;
  const playSound = useCallback(
    (chosen: PlayingSound, cause: SoundChoiceCause, askedBy?: SoundAskedBy): boolean => {
      const index = ladderAudioRenditionIndex(tracks, chosen);
      const isInPlace = chooseSoundInPlace(playbackRef.current, index, {
        cause,
        askedBy,
        heard: () => {
          setHeard(chosen);
        },
      });
      // The next of its playbacks starts with it, switched in place or not, as the boost did.
      if (index !== undefined) {
        setSound(chosen);
        startAudioRef.current = index;
      }
      return isInPlace;
    },
    [tracks, playbackRef],
  );
  const heardLevel = useMemo(() => ladderSoundLevelOf(tracks, heard), [tracks, heard]);
  return { ...chunked, sound, heardLevel, playSound };
}

/**
 * What a film on its ladder reads of its playback in playbackRef as it plays, for the stage: whether
 * its buffer is full, whether it loads its lowest quality and at what rate, and a watch of a wait for data; nothing
 * before its player is made.
 */
export function usePlaybackReads(
  playbackRef: RefObject<ChunkedPlayback | undefined>,
): Pick<
  NonNullable<FilmParts["ladder"]>,
  "isAheadFull" | "isAtLowestRung" | "loadingKbps" | "watchLinkWait"
> {
  return useMemo(
    () => ({
      isAheadFull: () => playbackRef.current?.isAheadFull() === true,
      isAtLowestRung: () => playbackRef.current?.isAtLowestRung() === true,
      loadingKbps: () => {
        const bitsPerSecond = playbackRef.current?.settledAtBitsPerSecond();
        return bitsPerSecond === undefined ? undefined : Math.round(bitsPerSecond / 1000);
      },
      watchLinkWait: () => playbackRef.current?.watchLinkWait(),
    }),
    [playbackRef],
  );
}

/**
 * Reads the link's speed as the film's playback on its ladder in playbackRef measures it (D247 §1):
 * undefined before its player is made, or until it can say.
 */
export function ladderLinkKbpsOf(
  playbackRef: RefObject<ChunkedPlayback | undefined>,
): () => number | undefined {
  return () => playbackRef.current?.estimateKbps();
}

/**
 * Measures the link of a video playing a file of fileBitRateKbps as it is, from how fast its buffer
 * grows (D247 §1); none for a file whose bit rate is not known.
 */
export function useBufferMeter(
  videoRef: RefObject<HTMLVideoElement | null>,
  fileBitRateKbps: number,
): () => number | undefined {
  const meterRef = useRef<LinkMeter | undefined>(undefined);
  useEffect(() => {
    const video = videoRef.current;
    if (video === null || fileBitRateKbps <= 0) {
      return undefined;
    }
    const meter = meterBufferGrowth(video, { fileBitRateKbps, monotonicMs });
    meterRef.current = meter;
    return () => {
      meter.stop();
      meterRef.current = undefined;
    };
  }, [videoRef, fileBitRateKbps]);
  return () => meterRef.current?.estimateKbps();
}

/**
 * Has the tab's chunk loads shaped by its debug link, its cap and its drop (D380), where the page
 * has one: handed to the player here, with the player, so the home page loads no player for it.
 */
function useShapedByTheTabsLink(): void {
  const { linkDebug } = useServices();
  useEffect(() => {
    shapeChunkLoads(linkDebug);
  }, [linkDebug]);
}
