// SPDX-License-Identifier: MPL-2.0

/**
 * A castee playback's tracks, as the core sends its cast's session once for each playback (the
 * server's internal/core/together PlaybackTracks, D905 §1): the file's audio tracks its ladder has a
 * rendition of to switch to, and its subtitles that have a key, each as facts, never a label, which
 * each remote makes in its viewer's language. The core cuts each list and text to its bound
 * (internal/core/together/testdata/text-bounds.json) and never drops one.
 */

import { array, boolean, number, object, optional, string, type GenericSchema } from "valibot";

import { soundTrackSchema, type SoundTrack } from "./playback-sound.ts";

/** One subtitle track a castee's playback has, as its facts: keyed by subtitleTrackKey. */
export interface CasteeSubtitle {
  readonly streamId?: number | undefined;
  readonly fetchedSubtitleId?: number | undefined;
  /** BCP 47; empty where nothing names one. */
  readonly language: string;
  /** The track's container title, or the release a fetched one was made for. */
  readonly title?: string | undefined;
  readonly isForced: boolean;
  readonly isHearingImpaired: boolean;
}

/** A castee playback's tracks, playbackId the playback its reports name. */
export interface PlaybackTracks {
  readonly playbackId: number;
  readonly audioTracks: readonly SoundTrack[];
  readonly subtitles: readonly CasteeSubtitle[];
}

/** A subtitle as the server's SubtitleTrack sends it: each field omitted where empty (omitempty). */
const casteeSubtitleSchema: GenericSchema<unknown, CasteeSubtitle> = object({
  streamId: optional(number()),
  fetchedSubtitleId: optional(number()),
  language: optional(string(), ""),
  title: optional(string()),
  isForced: optional(boolean(), false),
  isHearingImpaired: optional(boolean(), false),
});

/** A tracks message's tracks, as the server's PlaybackTracks sends them: an empty list omitted. */
export const playbackTracksSchema: GenericSchema<unknown, PlaybackTracks> = object({
  playbackId: number(),
  audioTracks: optional(array(soundTrackSchema), () => []),
  subtitles: optional(array(casteeSubtitleSchema), () => []),
});
