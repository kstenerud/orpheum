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
