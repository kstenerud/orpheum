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
 * boost, undefined where the film has no boosted mix to switch to (D222, D336); the audio track playing, among the file's own (D230 §5); how far the device moves its sound from
 * its picture, later when positive, undefined where its page offers no such move (the owner,
 * 2026-11-06: "Put a control in watch together and cast"); the levels of the sounds it mixes
 * (channels), none where its page does not say them; and the range its device plays sound at (D336 §2,
 * §5; D598 §3), undefined where its page offers none.
 */
export interface PlaybackSound {
  readonly isBoostOn?: boolean | undefined;
  readonly audioStreamId?: number | undefined;
  readonly soundOffsetMs?: number | undefined;
  readonly channels?: readonly SoundChannel[] | undefined;
  readonly soundRangeMode?: PlayerSoundRangeMode | undefined;
}

/**
 * The range a device plays sound at (D336 §2, §5): the film's own, light compression or night
 * mode, as the core's preferences name them.
 */
export type PlayerSoundRangeMode = "full" | "light" | "night";

const playerSoundRangeModes: readonly PlayerSoundRangeMode[] = ["full", "light", "night"];

/** A range as a page's own store says it, or undefined where it names none a device plays at. */
export function playerSoundRangeModeIn(value: unknown): PlayerSoundRangeMode | undefined {
  return playerSoundRangeModes.find((range) => range === value);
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
 * A track as the server's SoundTrack sends it, among a playback's tracks (playback-tracks.ts):
 * language, containerTitle and kind omitted where empty (omitempty), an empty kind being plain.
 */
export const soundTrackSchema: GenericSchema<unknown, SoundTrack> = object({
  streamId: number(),
  language: optional(string(), ""),
  containerTitle: optional(string()),
  kind: optional(picklist(["plain", "commentary", "described"]), "plain"),
});

/**
 * A roster device's sound, as the server's PlaybackSound sends it: isBoostOn a pointer, absent for no
 * boost to switch, and soundOffsetMs one, absent for no move offered; audioStreamId,
 * channels and soundRangeMode omitted where zero or empty (omitempty).
 */
export const playbackSoundSchema: GenericSchema<unknown, PlaybackSound> = object({
  isBoostOn: optional(boolean()),
  audioStreamId: optional(number()),
  soundOffsetMs: optional(number()),
  channels: optional(array(object(soundChannelFields))),
  soundRangeMode: optional(picklist(playerSoundRangeModes)),
});

/**
 * A sound message's choice, as the server's SoundChoice relays it, a schema for each kind: isOn and
 * ms omitted where false and zero (omitempty), read as those. A kind or a value the server refuses to
 * relay is refused here too: a track with no stream, a range no device plays at.
 */
export const soundChoiceSchema: GenericSchema<unknown, SoundChoice> = variant("kind", [
  object({ kind: literal("boost"), isOn: optional(boolean(), false) }),
  object({ kind: literal("audioTrack"), streamId: pipe(number(), minValue(1)) }),
  object({ kind: literal("soundOffset"), ms: optional(number(), 0) }),
  object({ kind: literal("soundRangeMode"), mode: picklist(playerSoundRangeModes) }),
  object({ kind: literal("channel"), ...soundChannelFields }),
]);

/** One choice of how a film sounds, made on a remote for its person's player to carry out. */
export type SoundChoice =
  | { readonly kind: "boost"; readonly isOn: boolean }
  | { readonly kind: "audioTrack"; readonly streamId: number }
  | { readonly kind: "soundOffset"; readonly ms: number }
  /** The range the device plays sound at, kept as its own; its film is asked for again (D598 §3). */
  | { readonly kind: "soundRangeMode"; readonly mode: PlayerSoundRangeMode }
  | ({ readonly kind: "channel" } & SoundChannel);

/**
 * A sound as a player sends it: the server takes isBoostOn's absence for no boost to switch, and
 * omits false and zero.
 */
export function wireSound(sound: PlaybackSound): PlaybackSound {
  return {
    ...(sound.isBoostOn === undefined ? {} : { isBoostOn: sound.isBoostOn }),
    ...(sound.audioStreamId === undefined ? {} : { audioStreamId: sound.audioStreamId }),
    ...(sound.soundOffsetMs === undefined ? {} : { soundOffsetMs: sound.soundOffsetMs }),
    ...(sound.channels === undefined || sound.channels.length === 0
      ? {}
      : { channels: sound.channels }),
    ...(sound.soundRangeMode === undefined ? {} : { soundRangeMode: sound.soundRangeMode }),
  };
}
