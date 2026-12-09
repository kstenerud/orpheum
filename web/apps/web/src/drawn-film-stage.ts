// SPDX-License-Identifier: MPL-2.0

import { useSyncExternalStore } from "react";

/**
 * The film's stage the page draws, found once it is drawn, for a note to stand on: the Play page
 * draws one; where none is drawn yet, null, and the note stands in its own place.
 */
export function useDrawnFilmStage(): HTMLElement | null {
  return useSyncExternalStore(watchThePage, drawnStage);
}

/**
 * The film's stage video is drawn inside, found whenever the page's elements change; null where it
 * has none yet. A video kept across films is made outside the page and moved into each film's stage
 * (film-stage-video.ts), the same video throughout, so where it stands is not read as its page
 * draws, which a drawing kept for the same video would not read again (D650 §3).
 */
export function useFilmsStageAround(video: HTMLVideoElement | null): HTMLElement | null {
  return useSyncExternalStore(watchThePage, () => {
    const stage = video?.closest(".film-player__stage");
    return stage instanceof HTMLElement ? stage : null;
  });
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
