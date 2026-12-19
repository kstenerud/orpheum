// SPDX-License-Identifier: MPL-2.0

import { useIsFullScreen } from "./full-screen.ts";
import { useIsUpright } from "./input-mode.ts";
import { usePhoneWidth } from "./phone-width.ts";

/**
 * Whether the player's controls lie over the picture, the overlay (D555 §8): in full screen, on a
 * device on its side and on a computer; a device held upright, or a window as narrow as a phone's
 * whatever presses it (R42: one layout with a mouse or a finger), has them under the picture out
 * of full screen, never hidden (page-controls.tsx).
 */
export function useHasControlsOverThePicture(): boolean {
  const isFullScreen = useIsFullScreen();
  const isUprightNow = useIsUpright();
  const isPhoneWide = usePhoneWidth();
  return isFullScreen || !(isUprightNow || isPhoneWide);
}
