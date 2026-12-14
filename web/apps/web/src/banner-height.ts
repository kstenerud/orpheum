// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

// The height of a bar over the page, kept in the page's --banner-height: none since D722's rail.

/**
 * Says the page has no banner, where the navigation is a rail at its side (D722 §1): what sizes
 * itself by --banner-height then stands at the window's top, not under a banner's fallback height.
 */
export function useNoBannerHeight(): void {
  useEffect(() => {
    document.documentElement.style.setProperty("--banner-height", "0px");
  }, []);
}
