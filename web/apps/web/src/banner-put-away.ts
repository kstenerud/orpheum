// SPDX-License-Identifier: MPL-2.0

import { useCallback, type RefObject } from "react";

import { focusTargetsIn } from "./focus-engine.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

/**
 * A banner put away (banner.tsx Banner) moves focus to the first thing after it in the page, never
 * to nothing: the press that puts away the banner bannerRef holds.
 */
export function useFocusPastBanner(bannerRef: RefObject<HTMLElement | null>): () => void {
  return useCallback(() => {
    focusPastBanner(bannerRef.current);
  }, [bannerRef]);
}

/** Moves focus to the first thing after banner in the page, as it is put away. */
function focusPastBanner(banner: HTMLElement | null): void {
  if (banner === null) {
    return;
  }
  const after = focusTargetsIn(document).find(
    (target) =>
      !banner.contains(target) &&
      (banner.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
  );
  focusWithTheBrowsersRing(after);
}
