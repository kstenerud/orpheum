// SPDX-License-Identifier: MPL-2.0

/**
 * Keeping a person's subtitles in one file (PUT /files/{id}/preferences): the track chosen and its
 * style, and the offset, so the file plays with them again.
 */

import type { SubtitleStyle } from "@orpheum/player";
import type { Api } from "@orpheum/sdk";

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";

/** Names a track across both kinds: a stream of the file's ("s12"), or one fetched for it ("f3"). */
export type TrackKey = string;

/** A track chosen and the style it is drawn in (D616). */
export interface StyledTrack {
  readonly key: TrackKey;
  readonly style: SubtitleStyle;
}

/** Keeps a file's subtitle offset for the person, so the next playback starts with it. */
export async function keepOffset(
  api: Api,
  fileId: number,
  subtitleOffsetMs: number,
): Promise<void> {
  throwIfRefused(
    await api.PUT("/files/{id}/preferences", {
      params: { path: { id: fileId } },
      body: { subtitleOffsetMs },
    }),
  );
}

/**
 * Keeps a subtitle choice in a file: a track, Automatic, or one drawn in a style, or off when
 * chosen is undefined. The file plays with it again, and its language, or off, is the person's last
 * choice in the file's work, which the work's unwatched files start with (D230), in the same style
 * (D616 §2).
 */
export async function keepSubtitleChoice(
  api: Api,
  fileId: number,
  chosen: TrackKey | StyledTrack | undefined,
): Promise<void> {
  const { key, style } =
    typeof chosen === "object" ? chosen : { key: chosen, style: "automatic" as const };
  const id = key === undefined ? 0 : Number(key.slice(1));
  // Automatic is a choice naming no style, as one made before there were styles.
  const styled = style === "automatic" ? {} : { style };
  let subtitle:
    | { isOff: true }
    | { streamId: number; style?: SubtitleStyle }
    | { fetchedSubtitleId: number; style?: SubtitleStyle } = {
    isOff: true,
  };
  if (key?.startsWith("s") === true) {
    subtitle = { streamId: id, ...styled };
  } else if (key?.startsWith("f") === true) {
    subtitle = { fetchedSubtitleId: id, ...styled };
  }
  throwIfRefused(
    await api.PUT("/files/{id}/preferences", {
      params: { path: { id: fileId } },
      body: { subtitleChoice: subtitle },
    }),
  );
}

/** What keeps one file's subtitle choices for the person. */
export interface FileSubtitleKeeping {
  readonly keepOffset: (subtitleOffsetMs: number) => Promise<void>;
  readonly keepChoice: (chosen: TrackKey | StyledTrack | undefined) => Promise<void>;
}

/** Keeps the subtitle choices of the file fileId through this page's API (keepOffset, keepSubtitleChoice). */
export function useFileSubtitleKeeping(fileId: number): FileSubtitleKeeping {
  const { api } = useServices();
  return {
    keepOffset: (subtitleOffsetMs) => keepOffset(api, fileId, subtitleOffsetMs),
    keepChoice: (chosen) => keepSubtitleChoice(api, fileId, chosen),
  };
}
