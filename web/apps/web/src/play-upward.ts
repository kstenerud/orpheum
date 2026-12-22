// SPDX-License-Identifier: MPL-2.0

import { createContext, type Context } from "react";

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
