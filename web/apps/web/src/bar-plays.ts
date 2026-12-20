// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import type { PlayerSource } from "./playback-target.ts";

/**
 * The film the now-playing bar plays, and its source, while the bar shows it: kept for a page's ▶ of
 * the same film, which plays it as it opens its player or remote (resumeTheBarsFilm). Kept by the
 * tab, in memory, while the bar lives.
 */
interface BarPlays {
  readonly fileId: number;
  readonly source: PlayerSource;
}

let barPlays: BarPlays | undefined;

/** Notes, while the calling bar shows fileId played by source, what it plays; as it goes, nothing. */
export function useNotesTheBarPlays(fileId: number, source: PlayerSource): void {
  useEffect(() => {
    if (fileId === 0) {
      return undefined;
    }
    const noted: BarPlays = { fileId, source };
    barPlays = noted;
    return () => {
      if (barPlays === noted) {
        barPlays = undefined;
      }
    };
  }, [fileId, source]);
}

/**
 * Plays fileId where the bar shows it paused, as the bar's ▶ would and where its person may: a ▶ is
 * pressed to play, the film already on included (the owner, 2026-12-20: "anyone pressing a ▶ button
 * would expect it to start playing immediately"). Nothing where the bar plays another film or none,
 * or plays this one already.
 */
export function resumeTheBarsFilm(fileId: number): void {
  if (barPlays?.fileId !== fileId) {
    return;
  }
  const { source } = barPlays;
  if (source.isPaused && source.canPlayPause !== false) {
    source.playOrPause();
  }
}
