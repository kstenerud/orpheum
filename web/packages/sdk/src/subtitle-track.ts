// SPDX-License-Identifier: MPL-2.0

import type { components } from "./gen/api.ts";

/** A language's name in the viewer's language, or the tag itself when the browser has none. */
export function languageName(tag: string, viewerLanguage: string): string {
  try {
    return new Intl.DisplayNames([viewerLanguage], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/**
 * A subtitle track's key across both kinds: a stream of the file's ("s12"), or one fetched for it
 * ("f3"); none for a track with neither. The player's menu, a cast's remote and a Chromecast's panel
 * all key tracks by it, so a choice made on one names the same track on another.
 */
export function subtitleTrackKey(track: {
  readonly streamId?: number | undefined;
  readonly fetchedSubtitleId?: number | undefined;
}): string | undefined {
  if (track.fetchedSubtitleId !== undefined && track.fetchedSubtitleId !== 0) {
    return `f${String(track.fetchedSubtitleId)}`;
  }
  if (track.streamId !== undefined && track.streamId !== 0) {
    return `s${String(track.streamId)}`;
  }
  return undefined;
}

/**
 * The subtitle track a playback starts showing (playback-assembled-once.md, phase 4): the person's
 * choice for the file, where it names one of the tracks offered; else none. Every view starts from
 * it, the Play page's subtitles, a cast's remote and a Chromecast's panel alike, each drawing the
 * track its own way.
 */
export function startingSubtitleKey(
  preferences: components["schemas"]["PlaybackPreferencesBody"] | undefined,
  tracks: readonly components["schemas"]["SubtitleTrackBody"][],
): string | undefined {
  const choice = preferences?.subtitleChoice;
  const chosen = choice === undefined ? undefined : subtitleTrackKey(choice);
  return tracks.some((track) => subtitleTrackKey(track) === chosen) ? chosen : undefined;
}

/**
 * The words a subtitle track's name is said in: the web app's catalogue's, or, on a device with no
 * catalogue, englishSubtitleTrackWords.
 */
export interface SubtitleTrackWords {
  readonly unknownLanguage: string;
  readonly forced: string;
  readonly hearingImpaired: string;
  readonly fetched: string;
}

/**
 * The English a subtitle track is named in where there is no catalogue (a Chromecast's tracks on its
 * remote): the web app's English catalogue's words (play.subtitles.*), which its tests check against
 * these (playback-assembled-once.md §5 Q2).
 */
export const englishSubtitleTrackWords: SubtitleTrackWords = {
  unknownLanguage: "Unknown language",
  forced: "forced",
  hearingImpaired: "for the deaf and hard of hearing",
  fetched: "downloaded, unverified",
};

/**
 * The facts a subtitle track's name is made of: a page's track (SubtitleTrackBody), or a castee's as
 * the core sends it, its title as the containerTitle (D905 §2).
 */
export interface LabelledSubtitle {
  readonly language: string;
  readonly containerTitle?: string | undefined;
  readonly releaseName?: string | undefined;
  readonly isForced: boolean;
  readonly isHearingImpaired: boolean;
  readonly fetchedSubtitleId?: number | undefined;
}

/**
 * A subtitle track's name in a menu: its language, its container's title or the release a fetched
 * one was made for, whether it is forced or for the deaf, and for one fetched on request, that it is
 * unverified (D224).
 */
export function subtitleTrackLabel(
  track: LabelledSubtitle,
  viewerLanguage: string,
  words: SubtitleTrackWords,
): string {
  const parts = [
    track.language === "" ? words.unknownLanguage : languageName(track.language, viewerLanguage),
  ];
  const title = track.containerTitle ?? track.releaseName;
  if (title !== undefined && title !== "") {
    parts.push(title);
  }
  if (track.isForced) {
    parts.push(words.forced);
  }
  if (track.isHearingImpaired) {
    parts.push(words.hearingImpaired);
  }
  if (track.fetchedSubtitleId !== undefined && track.fetchedSubtitleId !== 0) {
    parts.push(words.fetched);
  }
  return parts.join(" · ");
}
