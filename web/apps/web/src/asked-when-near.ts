// SPDX-License-Identifier: MPL-2.0

import { useCallback, useEffect, type RefObject } from "react";

// A list's end asking for more as it nears the view (EndOfList, and a grid's first placeholder in
// browse.tsx): the watcher of the page that tells it so.

/**
 * How far below the screen the end of a list asks for more: two screens, a held Down's second or so
 * on a TV, so the next page has come before focus reaches the last row. A best guess, measured by
 * nothing finer than the Fire TV's walk; a page is 60 posters, cheap to ask for early.
 */
const aheadOfView = "200%";

/**
 * Asks onNear while what target finds is aheadOfView below the screen, and again once a page has come while it
 * is still that near, never while more is loading: EndOfList's, and a grid's first placeholder's,
 * which stands where the list's end will be once the next page comes (the owner, 2026-11-11).
 */
export function useAskedWhenNear(
  target: () => Element | null,
  onNear: () => void,
  isLoadingMore: boolean,
): void {
  useEffect(() => {
    const near = target();
    if (near === null || isLoadingMore || typeof IntersectionObserver === "undefined") {
      return;
    }
    // A new watcher says at once whether the end is near: a page come while it stays near asks again.
    const watcher = nearViewWatcher((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        onNear();
      }
    }, near.ownerDocument);
    watcher.observe(near);
    return () => {
      watcher.disconnect();
    };
  }, [target, onNear, isLoadingMore]);
}

/**
 * A watcher of what comes within aheadOfView below the view of document: the document its root, so
 * the margin counts in a frame too, where the implicit root, the top window's, would see the frame
 * clip it first (a test's page is a frame); the top window's where a browser takes no document for a
 * root (Chromium before 81).
 */
function nearViewWatcher(
  tell: IntersectionObserverCallback,
  document: Document,
): IntersectionObserver {
  const rootMargin = `0px 0px ${aheadOfView} 0px`;
  try {
    return new IntersectionObserver(tell, { root: document, rootMargin });
  } catch {
    return new IntersectionObserver(tell, { rootMargin });
  }
}

/** Asks onNear as the end of a list endRef holds nears the view, as useAskedWhenNear does (EndOfList). */
export function useEndAskedWhenNear(
  endRef: RefObject<Element | null>,
  onNear: () => void,
  isLoadingMore: boolean,
): void {
  const end = useCallback(() => endRef.current, [endRef]);
  useAskedWhenNear(end, onNear, isLoadingMore);
}
