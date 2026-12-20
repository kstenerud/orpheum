// SPDX-License-Identifier: MPL-2.0

import { seekTo } from "@orpheum/player";
import type { PlaybackReport } from "@orpheum/sdk";
import { useState, type RefObject } from "react";

import type { OpenMenu } from "./player-menu-open.ts";
import { playbackNow, type ReportedPlayback } from "./reported-playback.ts";

// What the overlay's menus (player-menus.tsx) do to the video: Report a problem's openers, which read
// the player's state as they open, and ⁝'s Start over.

/** What Report a problem reads of the page's ways for the menus (PlayerMenusWays): the file and its playback. */
export interface ReportedWays {
  readonly fileId: number;
  readonly playbackId?: number | undefined;
  readonly playback?: PlaybackReport | undefined;
}

/**
 * Report a problem's opener (open), which takes the player's state as it is chosen, before the
 * person writes (D524 §2). None where the page plays no film of its own.
 */
export function useReportOpeners(
  ways: ReportedWays | undefined,
  videoRef: RefObject<HTMLVideoElement | null>,
  setOpen: (menu: OpenMenu) => void,
): {
  readonly open: (() => void) | undefined;
  readonly reported: ReportedPlayback | undefined;
} {
  const [reported, setReported] = useState<ReportedPlayback | undefined>(undefined);
  if (ways === undefined) {
    return { open: undefined, reported };
  }
  return {
    open: () => {
      setReported(playbackNow(ways, videoRef.current, ways.playback));
      setOpen("report");
    },
    reported,
  };
}

/** Plays the film from its start. */
export function startOver(videoRef: RefObject<HTMLVideoElement | null>): void {
  const video = videoRef.current;
  if (video !== null) {
    seekTo(video, 0);
  }
}
