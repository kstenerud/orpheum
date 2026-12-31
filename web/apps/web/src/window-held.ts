// SPDX-License-Identifier: MPL-2.0

import { useLayoutEffect, useState, type RefObject } from "react";

import {
  followFillsWindow,
  isAStageFillingTheWindow,
  keepFillingTheWindow,
} from "./film-fullscreen.ts";
import { useLatest } from "./latest.ts";
import { playbackStartSlowAfterMs } from "./play-start-timing.ts";

// The window kept covered as one Play page moves on to another's file (play-window-held.tsx
// WindowHeldForTheFilm): whether a film filled it as the page opened, and the stand-in stage that
// fills it until the new page's own does.

/**
 * Whether a film filled the window as the Play page opened: the page before it was a Play page too,
 * which Next, Previous and Up next draw again for the other file. Read as the page is first drawn,
 * while the page it replaces is still on screen, and kept.
 */
export function useIsOpenedOverAFilm(): boolean {
  const [isOver] = useState(() => isAStageFillingTheWindow(document));
  return isOver;
}

/**
 * Has the stand-in stage in standInRef fill the window, from the frame it is drawn, until another
 * stage fills the window, or for playbackStartSlowAfterMs at most: then onTaken. Lets the window go
 * as the stand-in goes. The stand-in hides the whole page, its ← and the bar with it, so a playback
 * that does not answer would otherwise leave the person no way out (the owner's Chrome, 2026-12-31);
 * an ordinary start's stage comes well before the bound, no banner shown.
 */
export function useStandsInUntilAStageFillsTheWindow(
  standInRef: RefObject<HTMLDivElement | null>,
  onTaken: () => void,
): void {
  const onTakenRef = useLatest(onTaken);
  useLayoutEffect(() => {
    const standIn = standInRef.current;
    if (standIn === null) {
      return undefined;
    }
    const letGo = keepFillingTheWindow(standIn);
    const stopFollowing = followFillsWindow(() => {
      if (isAStageFillingTheWindow(document, standIn)) {
        onTakenRef.current();
      }
    });
    const late = setTimeout(() => {
      onTakenRef.current();
    }, playbackStartSlowAfterMs);
    return () => {
      clearTimeout(late);
      stopFollowing();
      letGo();
    };
  }, [standInRef, onTakenRef]);
}
