// SPDX-License-Identifier: MPL-2.0

import { createContext, type Context } from "react";

import type { WayBackFilm } from "./player-back.tsx";
import type { GuestLeaving } from "./together-leave.tsx";

import type { Upward } from "./upward.ts";

/**
 * A Play page's upward, for the player's full-screen overlay, which shows its Up and what plays
 * (player-overlay.tsx); undefined where the page plays no film of its own, a cast's receiver.
 */
export const PlayUpwardContext: Context<Upward | undefined> = createContext<Upward | undefined>(
  undefined,
);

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
