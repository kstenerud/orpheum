// SPDX-License-Identifier: MPL-2.0

import { createContext, type Context, type ReactNode } from "react";

import type { GuestLeaving } from "./together-leaving.ts";

import type { Upward } from "./upward.ts";

/** The film the way back names (P1, P9): its poster and its two lines. */
export interface WayBackFilm {
  readonly posterSha256: string | undefined;
  /** The still its "No poster" card shows where it has no poster (stillOf). */
  readonly stillSha256?: string | undefined;
  /** The first line: the film's or the episode's name, as the bar names it. */
  readonly title: string;
  /**
   * The second line: in the bar its times (TimesLine); in full screen wayBackLine's. None: the title
   * alone, centred on the poster's height (P9).
   */
  readonly line?: ReactNode;
}

/**
 * A Play page's upward, for the player's full-screen overlay, which shows its Up and what plays
 * (player-overlay.tsx); undefined where the page plays no film of its own, a cast's receiver.
 */
export const PlayUpwardContext: Context<Upward | undefined> = createContext<Upward | undefined>(
  undefined,
);

/**
 * A Watch Together guest's upward where no film names it, as their waiting stage and their cast's
 * remote have it: no page above theirs, so their ‹ asks, then leaves the session (P17, D800).
 */
export const guestsUpward: Upward = { crumbs: [], here: "" };

/**
 * The title a Play page plays, whose poster and two lines full screen's way back draws (P9); undefined
 * where the page plays no film of its own or its playback names none.
 */
export const PlayItemContext: Context<number | undefined> = createContext<number | undefined>(
  undefined,
);

/**
 * A guest's leaving, where the Play page plays their group's film: full screen's × (D800) asks P18's
 * question before it, as the bar's does (P17, D787 §7); undefined for anyone else.
 */
export const PlayLeavingContext: Context<GuestLeaving | undefined> = createContext<
  GuestLeaving | undefined
>(undefined);

/**
 * The film full screen's way back names where the page knows it by its session, not by a title it
 * reads (P9): a Watch Together guest's, as the session names it to every member, a guest by link who
 * reads no title among them too (D762, D787 §9); undefined elsewhere, where PlayItemContext's title
 * names it.
 */
export const PlayWayBackFilmContext: Context<WayBackFilm | undefined> = createContext<
  WayBackFilm | undefined
>(undefined);
