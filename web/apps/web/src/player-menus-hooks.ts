// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of player-menus.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import type { PlaybackReport } from "@orpheum/sdk/together";
import { use } from "react";
import { IsAdminContext } from "./is-admin.ts";
import type { Control } from "./control-set.ts";
import { soundRowsOf, type SoundMenuTiming } from "./sound-menu-model.ts";
import { PlayerTracksContext } from "./player-tracks-context.ts";

/**
 * What the page playing gives the overlay's menus beside the film's tracks (PlayerTracksContext):
 * the file, the device's sound timing it started with, how the film plays here (the Debug drawer's
 * How it plays, D444, R72), and what follows a subtitle fetched, the original chosen and the bare
 * player asked for (the last two where they are offered).
 */
export interface PlayerMenusWays {
  readonly fileId: number;
  /** The playback, by the number the core's log lines name it by, which a problem report carries. */
  readonly playbackId?: number | undefined;
  readonly soundOffsetMs: number;
  /** The file's own sound offset as the playback started (D537 §4); undefined where not given. */
  readonly fileSoundOffsetMs?: number | undefined;
  /** The film's own file's rate, kbit/s, which a data cap offers its original under (D491); 0 or absent where not known. */
  readonly fileBitRateKbps?: number | undefined;
  readonly playback?: PlaybackReport | undefined;
  /**
   * What follows a subtitle fetched; undefined where the page offers no Find subtitles: a Watch
   * Together guest by link, a fetch being kept as the person who fetched it.
   */
  readonly onSubtitleFetched: (() => void) | undefined;
  /**
   * Whether ⚙ offers Report a problem; undefined is yes. A Watch Together guest by link is offered
   * none, a report being kept as its person's and held to their hourly limit.
   */
  readonly isReportOffered?: boolean | undefined;
  /**
   * The headers Find subtitles asks by: a Watch Together guest's membership's, which reach the group's
   * film whatever the guest's own person reaches (D754 §6); undefined, the page's sign-in.
   */
  readonly headers?: Readonly<Record<string, string>> | undefined;
  readonly onOriginalChosen?: (() => void) | undefined;
  /**
   * The height of the rung the film plays while the original chosen waits on the ladder for the link
   * to carry it (the decision's isOriginalWaitingForTheLink): the Debug drawer then says so in place
   * of offering it (D501 §3). Undefined while it does not wait.
   */
  readonly originalWaitsAtHeight?: number | undefined;
  /**
   * Whether the film moved up to the original chosen once the link carried it: the Debug drawer then
   * says so (D501 §3).
   */
  readonly isOnTheOriginal?: boolean | undefined;
  readonly onBare?: (() => void) | undefined;
}

/** 🔊's Sound rows, where the overlay shows Sound and the film has tracks. */
export function useSoundRows(
  shown: readonly Control[],
  ways: PlayerMenusWays | undefined,
): ReturnType<typeof soundRowsOf> | undefined {
  const tracks = use(PlayerTracksContext);
  const isAdmin = use(IsAdminContext);
  return shown.includes("sound") && tracks !== undefined
    ? soundRowsOf(tracks, isAdmin, soundMenuTiming(ways))
    : undefined;
}

/**
 * 🔊's file timing: the page's, where it plays a film of its own, This file from its ways;
 * none for a Watch Together guest or on a cast's receiver.
 */
function soundMenuTiming(ways: PlayerMenusWays | undefined): SoundMenuTiming | undefined {
  if (ways?.fileSoundOffsetMs === undefined) {
    return undefined;
  }
  return {
    deviceInitialMs: ways.soundOffsetMs,
    file: { fileId: ways.fileId, initialMs: ways.fileSoundOffsetMs },
  };
}
