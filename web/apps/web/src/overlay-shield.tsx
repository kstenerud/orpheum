// SPDX-License-Identifier: MPL-2.0

/** The shield over the player's overlay just shown, which takes every touch for a moment (VQ347). */

import type { JSX } from "react";

import { overlayShieldClass, useShieldUp } from "./overlay-shield-hold.ts";

/**
 * A transparent element over the whole overlay, in front of every control, while the overlay has
 * just shown (the owner, 2026-11-15: "put a second overlay on front that swallows all taps, then
 * remove it"): from the frame isShown turns true for overlayHeldForMs, a touch comes down on it and
 * on no control, so no control's listener, nor a native range's own slider, sees it, cancelable or
 * not (idiosyncrasies.md). A touch that came down on it keeps it until the touch lifts and its click
 * comes, so a drag begun in the hold moves nothing to its end. It takes no focus and is hidden from
 * a screen reader: a key's or a remote's press goes to the focused control, never held.
 */
export function OverlayShield(props: { readonly isShown: boolean }): JSX.Element | null {
  const { isUp, shieldRef } = useShieldUp(props.isShown);
  return isUp ? <div ref={shieldRef} className={overlayShieldClass} aria-hidden="true" /> : null;
}

/** The shield's hold and class, for the files that took them from here (overlay-shield-hold.ts). */
export { overlayHeldForMs, overlayShieldClass } from "./overlay-shield-hold.ts";
