// SPDX-License-Identifier: MPL-2.0

import { useSyncExternalStore } from "react";

/**
 * The film's stage the page draws, found once it is drawn, for a note to stand on: the Play page
 * draws one; where none is drawn yet, null, and the note stands in its own place.
 */
export function useDrawnFilmStage(): HTMLElement | null {
  return useSyncExternalStore(watchThePage, drawnStage);
}

/** The film's stage video is drawn inside; undefined where it has none yet. */
export function filmsStageAround(video: HTMLVideoElement | null): HTMLElement | undefined {
  const stage = video?.closest(".film-player__stage");
  return stage instanceof HTMLElement ? stage : undefined;
}

/** The film's stage the page draws, or null while it draws none. */
function drawnStage(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".film-player__stage");
}

/** Calls changed whenever the page's elements change, so a stage drawn later is found. */
function watchThePage(changed: () => void): () => void {
  const watcher = new MutationObserver(changed);
  watcher.observe(document.body, { childList: true, subtree: true });
  return () => {
    watcher.disconnect();
  };
}
