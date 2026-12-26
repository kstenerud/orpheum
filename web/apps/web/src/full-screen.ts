// SPDX-License-Identifier: MPL-2.0

import { useCallback, useSyncExternalStore, type RefObject } from "react";

import {
  followFillsWindow,
  isAStageFillingTheWindow,
  isTheWindowTheScreen,
  toggleFullScreen,
} from "./film-fullscreen.ts";

/**
 * Whether the film shows full screen, followed for a view to draw (FullScreenButton, the player's
 * overlay), and the full screen button's press: the browser's full screen, or a player's stage
 * filling the window where the browser refused it (film-fullscreen.ts).
 */

/** Follows the browser's full screen and a stage's filling the window; returns the stopping. */
function followFullScreen(changed: () => void): () => void {
  document.addEventListener("fullscreenchange", changed);
  const stopFollowingFill = followFillsWindow(changed);
  return () => {
    document.removeEventListener("fullscreenchange", changed);
    stopFollowingFill();
  };
}

/** Whether the browser has put something on the page full screen. */
function isBrowserFullScreen(): boolean {
  return document.fullscreenElement instanceof Element;
}

/** Whether the film shows full screen: the browser's, or a stage filling the window it refused. */
function isShownFullScreen(): boolean {
  return isBrowserFullScreen() || isAStageFillingTheWindow(document);
}

/** A page drawn with no document, as a test draws it to markup, is not full screen. */
function isNotFullScreen(): boolean {
  return false;
}

/**
 * Whether the film shows full screen now: the browser's full screen, or a player's stage filling the
 * window where the browser refused it (fillTheScreen), which looks the same (plans/player-overlay.md
 * §2.1, D407).
 */
export function useIsFullScreen(): boolean {
  return useSyncExternalStore(followFullScreen, isShownFullScreen, isNotFullScreen);
}

/**
 * Whether the browser's full screen is on now, which the button's press leaves; a stage filling the
 * window is not, as its press asks for full screen (toggleFullScreen).
 */
export function useIsBrowserFullScreen(): boolean {
  return useSyncExternalStore(followFullScreen, isBrowserFullScreen, isNotFullScreen);
}

/**
 * Whether the full screen button's press leaves: the browser's full screen, or, in a window that
 * already fills the screen, a stage filling it, whose press goes back to the page's layout (D862 §2).
 */
function isPressLeaving(): boolean {
  return isBrowserFullScreen() || (isAStageFillingTheWindow(document) && isTheWindowTheScreen());
}

/** Whether the full screen button's press leaves now (isPressLeaving), for the button to say so. */
export function useIsFullScreenButtonLeaving(): boolean {
  return useSyncExternalStore(followFullScreen, isPressLeaving, isNotFullScreen);
}

/**
 * The full screen button's press: puts the player's stage full screen, or leaves full screen
 * (toggleFullScreen). The stage is the one inStageRef holds or is in; with none given, the one the
 * button buttonRef holds is in.
 */
export function useFullScreenToggle(
  inStageRef: RefObject<HTMLElement | null> | undefined,
  buttonRef: RefObject<HTMLElement | null>,
): () => void {
  return useCallback(() => {
    const inStage = inStageRef?.current ?? buttonRef.current;
    toggleFullScreen(inStage?.closest(".film-player__stage"), document);
  }, [inStageRef, buttonRef]);
}
