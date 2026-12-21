// SPDX-License-Identifier: MPL-2.0

import { createContext, type Context } from "react";

/**
 * Whether the shell draws the bar of what plays under the screen (app-shell.tsx NavigationFrame): Talk is
 * the bar's while it is drawn, out of full screen, and the player's menus draw it only where the bar
 * is not, in full screen, on a television's Play page and on a guest by link's page. Both drew it
 * on a phone held upright in a session, one over the other (the owner, 2026-12-21).
 */
export const NowPlayingBarDrawnContext: Context<boolean> = createContext<boolean>(false);
