// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import type { Route } from "./router.ts";
import { useServices } from "./services.ts";

/**
 * A frame's own address, Admin's in a window with room for its list beside a page (D722 §9) and
 * Manage's in every form (D725 §1): while a first page is given, it takes the address's place in
 * the history, never a new entry, so Back does not return to an address that would only send the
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
