// SPDX-License-Identifier: MPL-2.0

import { useEffect, type RefObject } from "react";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

// An offer in the player overlay's convenience area (convenience-area.tsx): what the overlay tells
// it, and how it tells the overlay it shows and takes focus as it does.

/** What the overlay tells the offer it draws in its convenience area (D407 §3, §5). */
export interface OfferPlace {
  /** Whether all of the overlay shows, where its first Back hides it and leaves the offer be. */
  readonly isOverlayFull?: boolean | undefined;
  /** Told whether the offer shows, so the overlay shows it alone while hidden. */
  readonly onOffered?: ((isOffered: boolean) => void) | undefined;
}

/** Tells onOffered, where given, whether an offer shows, and that it does not once it goes. */
export function useTellsOffered(
  isShown: boolean,
  onOffered: ((isOffered: boolean) => void) | undefined,
): void {
  useEffect(() => {
    if (!isShown || onOffered === undefined) {
      return undefined;
    }
    onOffered(true);
    return () => {
      onOffered(false);
    };
  }, [isShown, onOffered]);
}

/**
 * Focuses an offer's button in buttonRef as it shows where nothing but the video or the page has
 * focus, so a remote's OK presses it, and wherever focus is where isTaken (Up next as the film ends);
 * never from another control, so a press already on its way goes where it was aimed.
 */
export function useFocusAsItShows(
  isShown: boolean,
  isTaken: boolean,
  buttonRef: RefObject<HTMLButtonElement | null>,
): void {
  useEffect(() => {
    const focused = document.activeElement;
    const isFree =
      focused === null || focused === document.body || focused instanceof HTMLVideoElement;
    if (isShown && (isTaken || isFree)) {
      focusWithTheBrowsersRing(buttonRef.current);
    }
  }, [isShown, isTaken, buttonRef]);
}
