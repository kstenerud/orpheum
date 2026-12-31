// SPDX-License-Identifier: MPL-2.0

import {
  ladderAudioRenditionIndex,
  ownAudioTracksOf,
  switchOwnTrack,
  type PlayingSound,
} from "@orpheum/player";
import { sendInterest } from "@orpheum/sdk/playback-interest";
import { useState, type RefObject } from "react";

import { soundLevelOf, type SoundLevel } from "./level-gain.ts";
import { useServices } from "./services.ts";
import type { PlaybackDecision } from "./watching.ts";
import { startingAudioTrack, type AudioTrack } from "./audio-track.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

// A film's sounds as the Play page plays and switches them, beyond which of its ladder's sounds plays,
// the player's (its ladder-sound.ts): what levels each, the boost's centre, and another audio track
// chosen in a file played as it is (audio-switch-and-retiming-2026-11-01.md §1.2).

/**
 * The level of a sound on a film's ladder, as its tracks say it: its own track's levelling and the
 * gain its chunks carry (D226 §4; audio-switch-and-retiming-2026-11-01.md §1.2); undefined where the
 * tracks name no such sound.
 */
export function ladderSoundLevelOf(
  tracks: PlaybackDecision["tracks"] | undefined,
  sound: PlayingSound | undefined,
): SoundLevel | undefined {
  const index = sound === undefined ? undefined : ladderAudioRenditionIndex(tracks, sound);
  const named = index === undefined ? undefined : tracks?.sounds?.[index];
  return named === undefined
    ? undefined
    : { levelling: named.levelling, carriedGainDb: named.carriedGainDb };
}

/**
 * Whether the track the original plays has a centre for the dialogue boost to raise: more than two
 * channels, as the server's boosted mix needs (D222, D336 §2).
 */
export function hasACentre(decision: PlaybackDecision): boolean {
  const index = startingAudioTrack(decision)?.audioTrackIndex ?? 0;
  const sound = (decision.tracks.fileSounds ?? []).find((each) => each.audioTrackIndex === index);
  return sound !== undefined && sound.channelCount > 2;
}

/**
 * The level of a ladder's sound: the gain its chunks carry, levelled; or, for a sound that carries
 * none, the film's own levelling from the decision, so a person who plays without levelling, whose
 * sound is offered unlevelled, is told it plays as mixed and can turn levelling on (D226 §4).
 */
export function ladderSoundLevel(decision: PlaybackDecision, carriedGainDb: number): SoundLevel {
  return carriedGainDb === 0
    ? { levelling: decision.levelling, carriedGainDb: 0 }
    : { levelling: { isMeasured: true, gainDb: carriedGainDb }, carriedGainDb };
}

/**
 * The audio track a file played as it is plays now, by its place, as its element says where it lists
 * its file's own tracks, as Safari's does: the one enabled, which an own track chosen
 * (useOwnTrackChoice) switched to and told the server, so a stall's lower quality starts with it;
 * undefined where the element lists none or plays none (D521 §2).
 */
export function ownTrackPlaying(video: HTMLMediaElement | null): number | undefined {
  const tracks = video === null ? undefined : ownAudioTracksOf(video);
  for (let place = 0; place < (tracks?.length ?? 0); place += 1) {
    if (tracks?.[place]?.enabled === true) {
      return place;
    }
  }
  return undefined;
}

/**
 * Whether this browser's video lists a file's own audio tracks, as Safari's does, so another switches
 * in place (own-tracks.ts). A page drawn with no document, as a test draws it to markup, is taken not
 * to.
 */
export function useHasOwnAudioTracks(): boolean {
  const [hasOwn] = useState(
    () =>
      typeof document !== "undefined" &&
      ownAudioTracksOf(document.createElement("video")) !== undefined,
  );
  return hasOwn;
}

/**
 * Another audio track chosen in a file played as it is (DirectUnder): switched in place where the
 * element lists its file's tracks, as Safari's does, levelled by its own and said to the server as the
 * sound playing, whose stall's offer then starts it; else askAgain, the film moving onto its ladder
 * once, as Chrome and Firefox do (the owner's answers of 2026-10-31). A Watch Together guest says it by
 * ways.headers, their membership's. Returns the level of the sound playing and the handler for a
 * choice.
 */
export function useOwnTrackChoice(
  decision: PlaybackDecision,
  videoRef: RefObject<VideoElement | null>,
  ways: {
    readonly askAgain: () => void;
    readonly headers?: Readonly<Record<string, string>>;
  },
): { readonly level: SoundLevel; readonly onAudioChosen: (track: AudioTrack) => void } {
  const { api } = useServices();
  const [playingTrack, setPlayingTrack] = useState<number | undefined>(undefined);
  const sounds = decision.tracks.sounds ?? [];
  const playing = sounds.find((sound) => sound.audioTrackIndex === playingTrack);
  const onAudioChosen = (track: AudioTrack): void => {
    const video = videoRef.current;
    const chosen = sounds.find((sound) => sound.audioTrackIndex === track.audioTrackIndex);
    if (
      video === null ||
      chosen === undefined ||
      !switchOwnTrack(ownAudioTracksOf(video), track.audioTrackIndex)
    ) {
      ways.askAgain();
      return;
    }
    setPlayingTrack(track.audioTrackIndex);
    const said = {
      soundStream: chosen.stream,
      positionMs: Math.round(video.currentTime * 1000),
      isPaused: video.paused,
    };
    sendInterest(api, { mediaToken: decision.mediaToken, headers: ways.headers }, said);
  };
  const level =
    playing === undefined
      ? soundLevelOf(decision)
      : { levelling: playing.levelling, carriedGainDb: playing.carriedGainDb };
  return { level, onAudioChosen };
}
