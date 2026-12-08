// SPDX-License-Identifier: MPL-2.0

/**
 * A cast's receiver's screen: its film's stage filling the window while it receives (cast-receiver.tsx),
 * and the ready page's ⤢ between its videos (cast-ready.tsx).
 */

import { useEffect } from "react";

import {
  askPageFullScreen,
  fillsWindowClass,
  leaveFullScreenAsked,
  setFillsWindow,
} from "./film-fullscreen.ts";

/** Has the video's stage fill the window while it receives, by layout, as no press asked (§4). */
export function useFillsTheWindow(video: HTMLVideoElement | null): void {
  useEffect(() => {
    const stage = video?.closest(".film-player__stage");
    if (!(stage instanceof HTMLElement) || stage.classList.contains(fillsWindowClass)) {
      return undefined;
    }
    setFillsWindow(stage, true);
    return () => {
      setFillsWindow(stage, false);
    };
  }, [video]);
}

/**
 * The ready page's ⤢ pressed: in full screen it leaves, as the page's own asking; out of it, it puts
 * the page back, which the next video's player keeps (askPageFullScreen, D364 §3, §5).
 */
export function toggleReadyFullScreen(isFullScreen: boolean): void {
  if (isFullScreen) {
    leaveFullScreenAsked(document);
  } else {
    void askPageFullScreen(document);
  }
}
