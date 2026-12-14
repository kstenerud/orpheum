// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef, type RefObject } from "react";

// The page's banner's height (app-shell.tsx), kept in the page's --banner-height.

/**
 * Keeps the banner's height, which its content sets (one row at every width), in
 * the page's --banner-height, for what stands under the sticky banner to size itself by: the
 * alphabet rail runs from under it to the window's bottom (the owner, 2026-10-25). Returns the
 * banner's ref.
 */
export function useBannerHeight(): RefObject<HTMLElement | null> {
  const bannerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const banner = bannerRef.current;
    if (banner === null || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const root = document.documentElement;
    let keptPx = -1;
    // Written only as the height changes: each write restyles the whole page, slow on a Fire TV.
    const keep = (heightPx: number): void => {
      const roundedPx = Math.round(heightPx);
      if (roundedPx !== keptPx) {
        keptPx = roundedPx;
        root.style.setProperty("--banner-height", `${String(roundedPx)}px`);
      }
    };
    keep(banner.offsetHeight);
    // The observer's own measure, which forces no layout as offsetHeight would.
    const watching = new ResizeObserver((entries) => {
      const box = entries.at(-1)?.borderBoxSize.at(0);
      if (box !== undefined) {
        keep(box.blockSize);
      }
    });
    watching.observe(banner);
    return () => {
      watching.disconnect();
    };
  }, []);
  return bannerRef;
}

/**
 * Says the page has no banner, where the navigation is a rail at its side (D722 §1): what sizes
 * itself by --banner-height then stands at the window's top, not under a banner's fallback height.
 */
export function useNoBannerHeight(): void {
  useEffect(() => {
    document.documentElement.style.setProperty("--banner-height", "0px");
  }, []);
}
