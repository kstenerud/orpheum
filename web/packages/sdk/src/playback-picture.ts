// SPDX-License-Identifier: MPL-2.0

/**
 * What a player shows of its film that its person may choose, as it tells its session, and a
 * remote's choice of it (the server's internal/core/together PlaybackPicture and PictureChoice): a
 * cast's remote shows the receiver's subtitles and its offer of the film's own file, and changes
 * them, the receiver carrying each choice out as its own press (D440 §5), as it does the sound's
 * (playback-sound.ts).
 */

import {
  array,
  boolean,
  literal,
  nonEmpty,
  number,
  object,
  optional,
  pipe,
  string,
  transform,
  variant,
  type GenericSchema,
} from "valibot";

import { charactersIn, firstCharacters } from "./characters.ts";

/**
 * The most a picture sent says, as the server takes it (internal/core/together's pictureSubtitlesMost
 * and the rest, internal/core/together/testdata/text-bounds.json): a film's subtitle tracks, and a
 * track's key and name in characters. A playback past one is dropped whole, its remote shown no
 * choices, so wirePicture keeps the first tracks and cuts a long name to the bound; a track whose
 * key is past it, which no choice could name again, is left out.
 */
export const pictureSubtitlesMost = 64;
export const subtitleKeyMost = 40;
export const subtitleLabelMost = 40;

/** One subtitle track a player offers, as its page keys and names it, in its person's language. */
export interface SubtitleOption {
  readonly key: string;
  readonly label: string;
}

/**
 * What a player shows that its person may choose, as its page offers: the subtitle track showing,
 * by its page's key, undefined for none, among the tracks offered; how far its subtitles are moved
 * from the film, later when positive, as its subtitle timing stands, undefined for in step; and
 * whether its page offers the film's own file in place of its ladder (D418 §4), the one quality a
 * person chooses.
 */
export interface PlaybackPicture {
  readonly subtitleKey?: string | undefined;
  readonly subtitleOffsetMs?: number | undefined;
  readonly subtitles: readonly SubtitleOption[];
  readonly canPlayOriginal: boolean;
}

/**
 * One choice of what a film shows, made on a remote for its person's player to carry out: a subtitle
 * track, or none; the subtitles' timing, ms from the film, later when positive, as the player's own
 * timing sets it; the original; and word that a subtitle was fetched for the film (Find subtitles,
 * D224), which its player reads its tracks again to offer.
 */
export type PictureChoice =
  | { readonly kind: "subtitles"; readonly key: string | undefined }
  | { readonly kind: "subtitleOffset"; readonly ms: number }
  | { readonly kind: "original" }
  | { readonly kind: "subtitleFetched" };

/**
 * A roster device's picture, as the server's PlaybackPicture sends it: subtitleKey, subtitleOffsetMs,
 * subtitles and canPlayOriginal omitted where empty, zero and false (omitempty), the key and offset
 * read as none and in step. A track with an empty key, which the server refuses, is refused here too.
 */
export const playbackPictureSchema: GenericSchema<unknown, PlaybackPicture> = object({
  subtitleKey: optional(string()),
  subtitleOffsetMs: optional(number()),
  subtitles: optional(
    array(object({ key: pipe(string(), nonEmpty()), label: string() })),
    () => [],
  ),
  canPlayOriginal: optional(boolean(), false),
});

/**
 * A picture message's choice, as the server's PictureChoice relays it, a schema for each kind: the
 * subtitles' key omitted for subtitles off and the offset's ms for in step (omitempty).
 */
export const pictureChoiceSchema: GenericSchema<unknown, PictureChoice> = pipe(
  variant("kind", [
    object({ kind: literal("subtitles"), key: optional(pipe(string(), nonEmpty())) }),
    object({ kind: literal("subtitleOffset"), ms: optional(number(), 0) }),
    object({ kind: literal("original") }),
    object({ kind: literal("subtitleFetched") }),
  ]),
  transform((choice): PictureChoice =>
    choice.kind === "subtitles" ? { kind: "subtitles", key: choice.key } : choice,
  ),
);

/** Whether a subtitle key is one the server takes, within subtitleKeyMost characters. */
function isKeyWithin(key: string): boolean {
  return charactersIn(key) <= subtitleKeyMost;
}

/**
 * A picture as a player sends it, within the server's bounds (pictureSubtitlesMost): the server takes
 * an absent key for none, and omits false.
 */
export function wirePicture(picture: PlaybackPicture): PlaybackPicture {
  const key = picture.subtitleKey;
  return {
    ...(key === undefined || !isKeyWithin(key) ? {} : { subtitleKey: key }),
    ...(picture.subtitleOffsetMs === undefined || picture.subtitleOffsetMs === 0
      ? {}
      : { subtitleOffsetMs: picture.subtitleOffsetMs }),
    subtitles: picture.subtitles
      .filter((each) => isKeyWithin(each.key))
      .slice(0, pictureSubtitlesMost)
      .map((each) => ({ key: each.key, label: firstCharacters(each.label, subtitleLabelMost) })),
    canPlayOriginal: picture.canPlayOriginal,
  };
}

/** A choice as a remote sends it: no key for subtitles off, no ms for subtitles in step. */
export function wirePictureChoice(choice: PictureChoice): Readonly<Record<string, unknown>> {
  switch (choice.kind) {
    case "subtitles":
      return choice.key === undefined
        ? { kind: choice.kind }
        : { kind: choice.kind, key: choice.key };
    case "subtitleOffset":
      return choice.ms === 0 ? { kind: choice.kind } : { kind: choice.kind, ms: choice.ms };
    case "original":
    case "subtitleFetched":
      return { kind: choice.kind };
  }
}
