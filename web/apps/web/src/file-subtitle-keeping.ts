// SPDX-License-Identifier: MPL-2.0

/**
 * Keeping a person's subtitles in one file (PUT /files/{id}/preferences, written by
 * file-preferences.ts's putFilePreferences): the track chosen and the offset, so the file plays with
 * them again, and the style, which is the file's film's or series' (D658 §1).
 */

import type { SubtitleStyle } from "@orpheum/player";
import type { Api } from "@orpheum/sdk";

import { putFilePreferences } from "./file-preferences.ts";
import { useServices } from "./services.ts";

/** Names a track across both kinds: a stream of the file's ("s12"), or one fetched for it ("f3"). */
export type TrackKey = string;

/** Keeps a file's subtitle offset for the person, so the next playback starts with it. */
export async function keepOffset(
  api: Api,
  fileId: number,
  subtitleOffsetMs: number,
): Promise<void> {
  await putFilePreferences(api, fileId, { subtitleOffsetMs });
}

/**
 * Keeps a subtitle choice in a file: a track, or off when chosen is undefined. The file plays with it
 * again, and its language, or off, is the person's last choice in the file's work, which the work's
 * unwatched files start with (D230). It keeps no style: that is the work's (keepSubtitleStyle).
 */
export async function keepSubtitleChoice(
  api: Api,
  fileId: number,
  chosen: TrackKey | undefined,
): Promise<void> {
  const id = chosen === undefined ? 0 : Number(chosen.slice(1));
  let subtitle: { isOff: true } | { streamId: number } | { fetchedSubtitleId: number } = {
    isOff: true,
  };
  if (chosen?.startsWith("s") === true) {
    subtitle = { streamId: id };
  } else if (chosen?.startsWith("f") === true) {
    subtitle = { fetchedSubtitleId: id };
  }
  await putFilePreferences(api, fileId, { subtitleChoice: subtitle });
}

/**
 * Keeps a subtitle style chosen in a file for the file's film, or for its whole series (D658 §1):
 * every file of it is drawn in it for the person, on every device.
 */
export async function keepSubtitleStyle(
  api: Api,
  fileId: number,
  style: SubtitleStyle,
): Promise<void> {
  await putFilePreferences(api, fileId, { subtitleStyle: style });
}

/** What keeps one file's subtitle choices for the person. */
export interface FileSubtitleKeeping {
  readonly keepOffset: (subtitleOffsetMs: number) => Promise<void>;
  readonly keepChoice: (chosen: TrackKey | undefined) => Promise<void>;
  readonly keepStyle: (style: SubtitleStyle) => Promise<void>;
}

/** Keeps the subtitle choices of the file fileId through this page's API (keepOffset, keepSubtitleChoice, keepSubtitleStyle). */
export function useFileSubtitleKeeping(fileId: number): FileSubtitleKeeping {
  const { api } = useServices();
  return {
    keepOffset: (subtitleOffsetMs) => keepOffset(api, fileId, subtitleOffsetMs),
    keepChoice: (chosen) => keepSubtitleChoice(api, fileId, chosen),
    keepStyle: (style) => keepSubtitleStyle(api, fileId, style),
  };
}
