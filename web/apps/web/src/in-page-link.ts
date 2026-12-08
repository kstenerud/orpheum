// SPDX-License-Identifier: MPL-2.0

import type { MouseEvent } from "react";

import { focusAPlace, focusWithNoRing } from "./focus-navigation.ts";

/**
 * A link to a place on the same page, followed by the page itself in place of the browser: the
 * address keeps no fragment, which the router would read, and focus moves as the page's other moves
 * of focus do.
 */

/**
 * Opens the fold of foldId in place of following the link to it (Settings' unread line), and puts
 * focus on its summary with no ring: the page moved focus there, not the person's key, as its other
 * moves of focus show none (the owner, 2026-12-07).
 */
export function openFoldInstead(event: MouseEvent<HTMLAnchorElement>, foldId: string): void {
  const fold = document.getElementById(foldId);
  if (!(fold instanceof HTMLDetailsElement)) {
    return;
  }
  event.preventDefault();
  fold.open = true;
  const summary = fold.querySelector("summary");
  if (summary !== null) {
    focusWithNoRing(summary);
  }
}

/**
 * Focuses the heading named, a place on the page (focusAPlace), in place of following the link to
 * it (the System page's contents).
 */
export function focusHeadingInstead(event: MouseEvent<HTMLAnchorElement>, headingId: string): void {
  const heading = document.getElementById(headingId);
  if (heading === null) {
    return;
  }
  event.preventDefault();
  focusAPlace(heading);
}
