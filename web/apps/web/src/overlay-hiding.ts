// SPDX-License-Identifier: MPL-2.0

import { useEffect, useLayoutEffect, useRef } from "react";

import { focusAPlace, focusWithTheBrowsersRing } from "./focus-navigation.ts";
import { offerOf, type OverlayRefs } from "./overlay-presses.ts";
import { hideAfter, type OverlayState } from "./player-overlay-state.ts";

// The player's overlay (player-overlay.tsx PlayerOverlay) hiding its time after the last press, and
// focus moving out of what of it hides.

/**
 * How often the overlay looks whether its time is up, in ms: a quarter of the scrub bar's 1.5 s, so it
 * goes near its time. A justified constant.
 */
const hidingCheckMs = 250;

/**
 * Hides the overlay its time after the last press (hideAfter) while the film plays, never while it is paused (R54),
 * a seek landing counting as one, so the
 * scrub bar stays its time after the film shows the new place; as it hides, focus in the overlay
 * moves to the offer in its convenience area, or else the video, so no hidden control holds it
 * (useFocusLeavesWhatHides). A menu open holds it (D407 §6), and so does the scrub bar held down
 * (hideAfter). A seek lands whether the film is held or not: the start gate pauses a playing film at
 * a seek to where too little is loaded and plays it on once enough is (start-gate.ts in the SDK), and
 * a landing heard only while the time ran left the overlay to hide as the picture came back. Returns
 * what notes a press, which renews the time.
 */
export function useOverlayHiding({
  state,
  setState,
  isMenuOpen,
  isScrubHeld,
  isPaused,
  overlayRef,
  videoRef,
  pictureRef,
  convenienceRef,
}: Pick<OverlayRefs, "overlayRef" | "videoRef" | "pictureRef" | "convenienceRef"> & {
  readonly state: OverlayState;
  readonly setState: (state: OverlayState) => void;
  readonly isMenuOpen: boolean;
  readonly isScrubHeld: boolean;
  readonly isPaused: boolean;
}): () => void {
  const lastPressAtRef = useRef(0);
  const afterMs = hideAfter(state, { isMenuOpen, isScrubHeld, isPaused });
  // A menu closing, the scrub bar's lift and a play count as a press: the overlay's time starts again from it.
  const isHeld = isMenuOpen || isScrubHeld || isPaused;
  useEffect(() => {
    if (!isHeld) {
      lastPressAtRef.current = performance.now();
    }
  }, [isHeld]);
  useEffect(() => {
    const video = videoRef.current;
    const landed = (): void => {
      lastPressAtRef.current = performance.now();
    };
    video?.addEventListener("seeked", landed);
    return () => {
      video?.removeEventListener("seeked", landed);
    };
  }, [videoRef]);
  useEffect(() => {
    if (afterMs === undefined) {
      return undefined;
    }
    const timer = setInterval(() => {
      if (performance.now() - lastPressAtRef.current >= afterMs) {
        setState({ ...state, shown: "hidden" });
      }
    }, hidingCheckMs);
    return () => {
      clearInterval(timer);
    };
  }, [afterMs, state, setState]);
  useFocusLeavesWhatHides(state, { overlayRef, pictureRef, convenienceRef });
  return () => {
    lastPressAtRef.current = performance.now();
  };
}

/**
 * Moves focus out of what of the overlay hides as all of it but the scrub bar and the convenience
 * area hides, before the browser drops it to the page's body with the hidden control (Firefox did,
 * before an effect ran): to the offer there while one is on, so OK presses it (D407 §3), else to the
 * video. Focus already on the offer stays.
 */
function useFocusLeavesWhatHides(
  state: OverlayState,
  refs: Pick<OverlayRefs, "overlayRef" | "pictureRef" | "convenienceRef">,
): void {
  const { overlayRef, pictureRef, convenienceRef } = refs;
  useLayoutEffect(() => {
    const picture = pictureRef.current;
    const focused = document.activeElement;
    const isOnOffer = convenienceRef.current?.contains(focused) === true;
    if (state.shown === "full" || picture === null || isOnOffer) {
      return;
    }
    if (focused === document.body || overlayRef.current?.contains(focused) === true) {
      const offer = offerOf(convenienceRef.current);
      if (offer === null) {
        focusAPlace(picture);
      } else {
        focusWithTheBrowsersRing(offer);
      }
    }
  }, [state.shown, overlayRef, pictureRef, convenienceRef]);
}
