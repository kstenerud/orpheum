// SPDX-License-Identifier: MPL-2.0

/**
 * How a player's film sounds, as it tells its session, and a remote's choice of it (the server's
 * internal/core/together PlaybackSound and SoundChoice): a cast's remote shows the receiver's
 * dialogue boost, levelling and audio track and changes them, the receiver carrying each choice out
 * as its own press. A Fire TV's own controls are hidden while it is controlled, so its sound could
 * only be changed after taking control back (the owner, VQ116's run).
 */

import {
  array,
  boolean,
  literal,
  maxValue,
  minValue,
  number,
  object,
  optional,
  picklist,
  pipe,
  string,
  variant,
  type GenericSchema,
} from "valibot";

import { firstCharacters } from "./characters.ts";

/**
 * The most a sound sent says, as the server takes it (internal/core/together's soundTracksMost and
 * the rest, internal/core/together/testdata/text-bounds.json): a film's tracks, and a track's
 * language and title in characters. A playback past one is dropped whole, its remote shown no
 * choices, so wireSound keeps the first tracks and cuts a file's long title to the bound.
 */
export const soundTracksMost = 64;
export const soundLanguageMost = 35;
export const soundTrackTitleMost = 40;

/** One of a file's own audio tracks, as a remote names it. */
export interface SoundTrack {
  readonly streamId: number;
  /** BCP 47; empty where nothing names one. */
  readonly language: string;
  readonly containerTitle?: string | undefined;
  readonly kind: "plain" | "commentary" | "described";
}

/**
 * One sound a player mixes, as a cast's remote shows and sets it (D440 §2, §5): its level, apart from
 * the TV's own volume, and whether it is muted. The film's alone so far, its level the film's volume
 * from 0 to 1 as the player's own slider sets it; a session's voices are to follow as channels of
 * their own.
 */
export interface SoundChannel {
  readonly channel: "film";
  readonly level: number;
  readonly isMuted: boolean;
}

/**
 * How a player's film sounds and what of it its person may choose, as its page offers: the dialogue
 * boost, undefined where the film has no boosted mix to switch to (D222, D336); levelling (D226);
 * the audio track playing, among the file's own (D230 §5); how far the device moves its sound from
 * its picture, later when positive, undefined where its page offers no such move (the owner,
 * 2026-11-06: "Put a control in watch together and cast"); the levels of the sounds it mixes
 * (channels), none where its page does not say them; and the range its device plays sound at (D336 §2,
 * §5; D598 §3), undefined where its page offers none.
 */
export interface PlaybackSound {
  readonly isBoostOn?: boolean | undefined;
  readonly isLevellingOn: boolean;
  readonly audioStreamId?: number | undefined;
  readonly audioTracks: readonly SoundTrack[];
  readonly soundOffsetMs?: number | undefined;
  readonly channels?: readonly SoundChannel[] | undefined;
  readonly soundRange?: PlayerSoundRange | undefined;
}

/**
 * The range a device plays sound at (D336 §2, §5): the film's own, light compression or night
 * mode, as the core's preferences name them.
 */
export type PlayerSoundRange = "full" | "light" | "night";

const playerSoundRanges: readonly PlayerSoundRange[] = ["full", "light", "night"];

/** A range as a page's own store says it, or undefined where it names none a device plays at. */
export function playerSoundRangeIn(value: unknown): PlayerSoundRange | undefined {
  return playerSoundRanges.find((range) => range === value);
}

/**
 * A channel as a roster or a choice says it, as the server's SoundChannel sends it: level and isMuted
 * omitted where zero and false (omitempty), read as those. A level past 0 to 1, which the server
 * refuses to relay, is refused here too.
 */
const soundChannelFields = {
  channel: literal("film"),
  level: optional(pipe(number(), minValue(0), maxValue(1)), 0),
  isMuted: optional(boolean(), false),
};

/**
 * A track as a roster says it, as the server's SoundTrack sends it: language, containerTitle and kind
 * omitted where empty (omitempty), an empty kind being plain, as the server takes it.
 */
const soundTrackSchema: GenericSchema<unknown, SoundTrack> = object({
  streamId: number(),
  language: optional(string(), ""),
  containerTitle: optional(string()),
  kind: optional(picklist(["plain", "commentary", "described"]), "plain"),
});

/**
 * A roster device's sound, as the server's PlaybackSound sends it: isBoostOn a pointer, absent for no
 * boost to switch, and soundOffsetMs one, absent for no move offered; isLevellingOn, audioStreamId,
 * audioTracks, channels and soundRange omitted where false, zero or empty (omitempty).
 */
export const playbackSoundSchema: GenericSchema<unknown, PlaybackSound> = object({
  isBoostOn: optional(boolean()),
  isLevellingOn: optional(boolean(), false),
  audioStreamId: optional(number()),
  audioTracks: optional(array(soundTrackSchema), () => []),
  soundOffsetMs: optional(number()),
  channels: optional(array(object(soundChannelFields))),
  soundRange: optional(picklist(playerSoundRanges)),
});

/**
 * A sound message's choice, as the server's SoundChoice relays it, a schema for each kind: isOn and
 * ms omitted where false and zero (omitempty), read as those. A kind or a value the server refuses to
 * relay is refused here too: a track with no stream, a range no device plays at.
 */
export const soundChoiceSchema: GenericSchema<unknown, SoundChoice> = variant("kind", [
  object({ kind: literal("boost"), isOn: optional(boolean(), false) }),
  object({ kind: literal("levelling"), isOn: optional(boolean(), false) }),
  object({ kind: literal("audioTrack"), streamId: pipe(number(), minValue(1)) }),
  object({ kind: literal("soundOffset"), ms: optional(number(), 0) }),
  object({ kind: literal("soundRange"), range: picklist(playerSoundRanges) }),
  object({ kind: literal("channel"), ...soundChannelFields }),
]);

/** One choice of how a film sounds, made on a remote for its person's player to carry out. */
export type SoundChoice =
  | { readonly kind: "boost"; readonly isOn: boolean }
  | { readonly kind: "levelling"; readonly isOn: boolean }
  | { readonly kind: "audioTrack"; readonly streamId: number }
  | { readonly kind: "soundOffset"; readonly ms: number }
  /** The range the device plays sound at, kept as its own; its film is asked for again (D598 §3). */
  | { readonly kind: "soundRange"; readonly range: PlayerSoundRange }
  | ({ readonly kind: "channel" } & SoundChannel);

/** A track as a player sends it: its language and title cut to the server's bounds. */
function wireTrack(track: SoundTrack): SoundTrack {
  return {
    ...track,
    language: firstCharacters(track.language, soundLanguageMost),
    ...(track.containerTitle === undefined
      ? {}
      : { containerTitle: firstCharacters(track.containerTitle, soundTrackTitleMost) }),
  };
}

/**
 * A sound as a player sends it, within the server's bounds (soundTracksMost): the server takes isBoostOn's absence for no boost to switch, and
 * omits false and zero.
 */
export function wireSound(sound: PlaybackSound): PlaybackSound {
  return {
    ...(sound.isBoostOn === undefined ? {} : { isBoostOn: sound.isBoostOn }),
    isLevellingOn: sound.isLevellingOn,
    ...(sound.audioStreamId === undefined ? {} : { audioStreamId: sound.audioStreamId }),
    audioTracks: sound.audioTracks.slice(0, soundTracksMost).map(wireTrack),
    ...(sound.soundOffsetMs === undefined ? {} : { soundOffsetMs: sound.soundOffsetMs }),
    ...(sound.channels === undefined || sound.channels.length === 0
      ? {}
      : { channels: sound.channels }),
    ...(sound.soundRange === undefined ? {} : { soundRange: sound.soundRange }),
  };
}
