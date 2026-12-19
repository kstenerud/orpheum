// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import { firstAdminPage, firstOwnPage } from "./navigation-places.ts";
import type { Route } from "./router.ts";
import { useServices } from "./services.ts";

/** What stands at a frame's own address, Admin's or Manage's (D722 §9, D725 §1). */
export interface FrameAtItsAddress {
  /** Whether the frame draws its list alone there: a phone's, upright or on its side. */
  readonly isListDrawnAlone: boolean;
  /** Whether its list is a note with no page to open: an admin's away from home (D297 §6). */
  readonly isListANote: boolean;
}

/**
 * The page a frame's own address opens in its place, by one rule for Admin's and Manage's in every
 * form: the frame's first page, unless the frame draws its list there alone, or its list is a note
 * with no page to open. Where Admin's frame is not drawn, for someone with no Admin, its first page
 * is opened all the same, and the server answers it. Any other screen opens none.
 */
export function firstPageOf(screen: Route["screen"], frame: FrameAtItsAddress): Route | undefined {
  if (frame.isListDrawnAlone || frame.isListANote) {
    return undefined;
  }
  if (screen === "admin") {
    return firstAdminPage;
  }
  return screen === "manage" ? firstOwnPage : undefined;
}

/**
 * A frame's own address, where firstPageOf gives a first page: it takes the address's place in the
 * history, never a new entry, so Back does not return to an address that would only send the
 * person on again.
 */
export function useOpensFirstPage(first: Route | undefined): void {
  const { navigation } = useServices();
  useEffect(() => {
    if (first !== undefined) {
      navigation.replace(first);
    }
  }, [first, navigation]);
}
