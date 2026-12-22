// SPDX-License-Identifier: MPL-2.0

import {
  useEndsTheCastSessionWithItsCast,
  useEndsTheConnectingOnceTaken,
  useRejoinsTheCastSessionOfItsCast,
} from "./google-cast.ts";
import {
  useClosesThePanelAsThePageMoves,
  useLoadsStartDialogsAhead,
} from "./session-panel-open.ts";
import { preloadStartDialogs } from "./start-dialog-code.tsx";

/**
 * What a cast needs of every page but one standing alone, the Play page and a guest's among them,
 * which have no navigation (app-shell.tsx's NavigationFrame), and nothing drawn: what a Google Cast device's
 * cast needs kept, the session's panel closed as the page moves, and the code of the dialogs a title's
 * starts open loaded ahead of a press. The status tray that kept them is gone (D722): its starts left for a
 * title's page and the player (D722 §6), what is on for the bar along the bottom (D722 §7,
 * now-playing.tsx), and the admin's warning for the navigation's Attention (D722 §8).
 */
export function CastsKeptOnEveryPage(): null {
  useEndsTheCastSessionWithItsCast(); // a Google Cast device's, its Cast menu closed once it took it
  useEndsTheConnectingOnceTaken(); // a Google Cast device's connect, its cast's page taking over
  useRejoinsTheCastSessionOfItsCast(); // Chrome's own Stop ends it again, the page loaded again or resumed
  useClosesThePanelAsThePageMoves();
  useLoadsStartDialogsAhead(preloadStartDialogs);
  return null;
}
