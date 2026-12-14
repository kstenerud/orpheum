// SPDX-License-Identifier: MPL-2.0

import { useSyncExternalStore } from "react";

/**
 * A phone's width, the media query of app-shell.css's own breakpoint (its `max-width: 599px` rules):
 * the shell's narrow banner, and a drop-down that opens as a pop-up over its button rather than at it
 * (drop-down.tsx). A justified constant, the stylesheets' breakpoint, which a stylesheet cannot share.
 */
const phoneWidthQuery = "(max-width: 599px)";

/** Whether the page is as narrow as a phone's now; false where the page cannot ask. */
export function isPhoneWidth(): boolean {
  return (
    typeof globalThis.matchMedia === "function" && globalThis.matchMedia(phoneWidthQuery).matches
  );
}

/** Hears the page's width cross a phone's, where the page can ask; nothing to hear where it cannot. */
function onPhoneWidthChange(changed: () => void): () => void {
  if (typeof globalThis.matchMedia !== "function") {
    return () => undefined;
  }
  const query = globalThis.matchMedia(phoneWidthQuery);
  query.addEventListener("change", changed);
  return () => {
    query.removeEventListener("change", changed);
  };
}

/**
 * Whether the page is as narrow as a phone's (isPhoneWidth), drawn again as its width crosses that:
 * a window dragged narrow, a phone turned on its side. What chooses the navigation's form (D722 §1).
 */
export function usePhoneWidth(): boolean {
  // Drawn to a string, as a test draws a page, it answers as it does in a window.
  return useSyncExternalStore(onPhoneWidthChange, isPhoneWidth, isPhoneWidth);
}

/**
 * A window too short to be anything but a phone on its side: under 500 px tall, where a tablet on
 * its side has 600 at least. A justified constant, the lead's (D722 §9's "phone, upright and on its
 * side").
 */
const shortWindowQuery = "(max-height: 499px)";

/** Whether the window is as short as a phone's on its side now; false where the page cannot ask. */
function isShortWindow(): boolean {
  return (
    typeof globalThis.matchMedia === "function" && globalThis.matchMedia(shortWindowQuery).matches
  );
}

/** Hears the window's height cross a phone's on its side, where the page can ask. */
function onShortWindowChange(changed: () => void): () => void {
  if (typeof globalThis.matchMedia !== "function") {
    return () => undefined;
  }
  const query = globalThis.matchMedia(shortWindowQuery);
  query.addEventListener("change", changed);
  return () => {
    query.removeEventListener("change", changed);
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
