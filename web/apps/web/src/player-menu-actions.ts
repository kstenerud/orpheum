// SPDX-License-Identifier: MPL-2.0

import { seekTo } from "@orpheum/player";
import type { PlaybackReport } from "@orpheum/sdk";
import { useState, type RefObject } from "react";

import type { OpenMenu } from "./player-menu-open.ts";
import {
  playbackNow,
  type ReportedPlayback,
  type SuggestedSoundOffset,
} from "./reported-playback.ts";

// What the overlay's menus (player-menus.tsx) do to the video: Report a problem's openers, which read
// the player's state as they open, and ⁝'s Start over.

/** What Report a problem reads of the page's ways for the menus (PlayerMenusWays): the file and its playback. */
export interface ReportedWays {
  readonly fileId: number;
  readonly playbackId?: number | undefined;
  readonly playback?: PlaybackReport | undefined;
}

/**
 * Report a problem's openers: ⁝'s (open), and the Sound menu's Tell the admin (tellTheAdmin), which
 * suggests the file's sound offset (D537 §5); each takes the player's state as it is chosen, before
 * the person writes (D524 §2). None where the page plays no film of its own.
 */
export function useReportOpeners(
  ways: ReportedWays | undefined,
  videoRef: RefObject<HTMLVideoElement | null>,
  setOpen: (menu: OpenMenu) => void,
): {
  readonly reportProblem: {
    readonly open: (() => void) | undefined;
    readonly reported: ReportedPlayback | undefined;
    readonly suggested: SuggestedSoundOffset | undefined;
  };
  readonly tellTheAdmin: ((suggested: SuggestedSoundOffset) => void) | undefined;
} {
  const [reported, setReported] = useState<ReportedPlayback | undefined>(undefined);
  const [suggested, setSuggested] = useState<SuggestedSoundOffset | undefined>(undefined);
  if (ways === undefined) {
    return { reportProblem: { open: undefined, reported, suggested }, tellTheAdmin: undefined };
  }
  const opened = (soundOffset: SuggestedSoundOffset | undefined): void => {
    setReported(playbackNow(ways, videoRef.current, ways.playback));
    setSuggested(soundOffset);
    setOpen("report");
  };
  return {
    reportProblem: {
      open: () => {
        opened(undefined);
      },
      reported,
      suggested,
    },
    tellTheAdmin: opened,
  };
}

/** Plays the film from its start. */
export function startOver(videoRef: RefObject<HTMLVideoElement | null>): void {
  const video = videoRef.current;
  if (video !== null) {
    seekTo(video, 0);
  }
}
