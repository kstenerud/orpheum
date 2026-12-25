// SPDX-License-Identifier: MPL-2.0

import { useSyncExternalStore } from "react";

import { caretOf } from "./focus-own-arrows.ts";
import { matchesMedia, useIsTouchPointer, useIsUpright, watchQuery } from "./input-mode.ts";

/**
 * A phone's width, under 600 pixels: what makes a device's form a phone's (device-on-root.ts, which
 * writes it on the root for the stylesheets), and a drop-down open as a pop-up over its button
 * rather than at it (drop-down.tsx). A justified constant, and the one place the width is written.
 */
const phoneWidthQuery = "(max-width: 599px)";

/** Whether the page is as narrow as a phone's now; false where the page cannot ask. */
export function isPhoneWidth(): boolean {
  return matchesMedia(phoneWidthQuery);
}

/** Hears the page's width cross a phone's, where the page can ask; nothing to hear where it cannot. */
export function watchPhoneWidth(changed: () => void): () => void {
  return watchQuery(phoneWidthQuery, changed);
}

/** Whether the page is as narrow as a phone's (isPhoneWidth), drawn again as its width crosses that. */
export function usePhoneWidth(): boolean {
  // Drawn to a string, as a test draws a page, it answers as it does in a window.
  return useSyncExternalStore(watchPhoneWidth, isPhoneWidth, isPhoneWidth);
}

/**
 * A window too short to be anything but a phone on its side: under 500 px tall, where a tablet on
 * its side has 600 at least. A justified constant, the lead's (D722 §9's "phone, upright and on its
 * side").
 */
const shortWindowQuery = "(max-height: 499px)";

/** The window's shortness as last read with no text field focused, which a keyboard leaves alone. */
let wasShortWithoutKeyboard: boolean | undefined;

/**
 * Whether the window is as short as a phone's on its side now; false where the page cannot ask. Not
 * while a text field has focus: its keyboard shrinks the window (D566), and a television's, TV Bro's
 * on the owner's TCL, took a 540-pixel window under 500, so the frame laid its pages out again as a
 * phone's, the field went with them and its keyboard closed, and Advanced settings asked again
 * (the owner, 2026-12-25). The reading from before the field took focus holds until it leaves.
 */
function isShortWindow(): boolean {
  const focused = document.activeElement;
  const isTyping = focused !== null && caretOf(focused) !== undefined;
  if (!isTyping || wasShortWithoutKeyboard === undefined) {
    wasShortWithoutKeyboard = matchesMedia(shortWindowQuery);
  }
  return wasShortWithoutKeyboard;
}

/**
 * Hears the window's height cross a phone's on its side, where the page can ask, and focus leave a
 * field, where a height that changed under its keyboard is read again.
 */
function onShortWindowChange(changed: () => void): () => void {
  const stopWatching = watchQuery(shortWindowQuery, changed);
  document.addEventListener("focusout", changed);
  return () => {
    stopWatching();
    document.removeEventListener("focusout", changed);
  };
}

/**
 * Whether the window is a phone's, upright or on its side: as narrow as one (usePhoneWidth) or as
 * short as one on its side, drawn again as it crosses either. What shows Manage's list alone (D722
 * §9), where a phone on its side has the rail and yet no room for a list beside a page.
 */
export function usePhoneWindow(): boolean {
  const isNarrow = usePhoneWidth();
  const isShort = useSyncExternalStore(onShortWindowChange, isShortWindow, isShortWindow);
  return isNarrow || isShort;
}

/**
 * Whether this is a phone on its side: pressed by a finger, not held upright, and its window as
 * short as a phone's on its side, so not a tablet's. Where its player is full screen (R58).
 */
export function usePhoneOnItsSide(): boolean {
  const isTouch = useIsTouchPointer();
  const isUpright = useIsUpright();
  const isShort = useSyncExternalStore(onShortWindowChange, isShortWindow, isShortWindow);
  return isTouch && !isUpright && isShort;
}
