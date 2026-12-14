// SPDX-License-Identifier: MPL-2.0

import { createContext, type Context } from "react";

/**
 * Whether the page the player is drawn in has a top bar over it, which holds Cast's and Watch
 * Together's signs while the film shows in the page: so the overlay draws its own only in full
 * screen, which hides the bar (player-overlay.tsx). The shell says false where its navigation is
 * the rail, which a Play page does not draw (app-shell.tsx, D722 §12): the overlay's signs are
 * then the only ones, in the page as in full screen. True, the default, where nothing says: the
 * banner's pages, and a guest's by link, whose bar is its own.
 */
export const PageHasTopBarContext: Context<boolean> = createContext(true);
