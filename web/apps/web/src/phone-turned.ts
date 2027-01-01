// SPDX-License-Identifier: MPL-2.0

/** A phone's player as the phone is turned (R58): full screen left as it turns upright. */

import { useEffect, useRef } from "react";

import { leaveFullScreenAsked } from "./film-fullscreen.ts";
import { useLayout } from "./layout-decision.ts";

/**
 * Leaves the browser's full screen as the device turns upright (R58), at the turn alone: one put
 * full screen while upright, by its button, stays. isPlayingHere: the player is this device's own,
 * not a cast's receiver, which keeps its screen as it has it.
 */
export function useUprightLeavesFullScreen(isPlayingHere: boolean): void {
  const { isUpright } = useLayout();
  const wasUprightRef = useRef(isUpright);
  useEffect(() => {
    const hasTurnedUpright = isUpright && !wasUprightRef.current;
    wasUprightRef.current = isUpright;
    if (isPlayingHere && hasTurnedUpright && document.fullscreenElement instanceof Element) {
      leaveFullScreenAsked(document);
    }
  }, [isUpright, isPlayingHere]);
}
