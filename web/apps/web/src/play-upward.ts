// SPDX-License-Identifier: MPL-2.0

import { createContext, type Context } from "react";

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
 * A guest's leaving, where the Play page plays their group's film: full screen's ‹ asks P18's question
 * before it, as the bar's does (P17, D787 §7); undefined for anyone else.
 */
export const PlayLeavingContext: Context<GuestLeaving | undefined> = createContext<
  GuestLeaving | undefined
>(undefined);
