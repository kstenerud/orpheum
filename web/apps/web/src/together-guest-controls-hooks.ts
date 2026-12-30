// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of together-guest-controls.tsx, kept apart from its view so that another view layer can take them (D895). */

import { type Context, createContext, use } from "react";
import type { SequenceMoves } from "./player-control.ts";
import type { UpNext } from "./around-file.ts";
import { CommandRightsContext } from "./video-target.ts";
import { usePlayerCommands } from "./player-commands.ts";
import { useMovesCommands } from "./up-next-hooks.ts";

/** What a guest may put on from their film: the episode before or after it, and Up next's. */
export interface GuestsMoves {
  readonly moves: SequenceMoves;
  readonly upNext: UpNext | undefined;
  /** Where the film's credits start, which Up next is offered from (D139). */
  readonly creditsStartMs: number | undefined;
}

export const GuestMovesContext: Context<GuestsMoves | undefined> = createContext<
  GuestsMoves | undefined
>(undefined);

/** The guest's ⏮ and ⏭, none where its link puts on nothing (GuestsCommands). */
export function useGuestsMoves(): SequenceMoves | undefined {
  return use(GuestMovesContext)?.moves;
}

/** A guest's moves where its link puts on no episode before or after: none. */
const noMoves: SequenceMoves = {};

/**
 * The guest's keys, the Play page's own (usePlayerCommands, useMovesCommands), each doing what its
 * button does for the guest (D557 §6): play and pause, and the steps, only where the link gives them,
 * as only then are their buttons drawn; ⏮ and ⏭ where it puts on the episode before or after; the
 * volume, mute and full screen always, as the guest's 🔊 and full screen are always drawn.
 */
export function useGuestsKeys(video: HTMLVideoElement, moves: SequenceMoves | undefined): void {
  const rights = use(CommandRightsContext);
  const tracks = useMovesCommands(moves ?? noMoves);
  usePlayerCommands(video, tracks, rights);
}
