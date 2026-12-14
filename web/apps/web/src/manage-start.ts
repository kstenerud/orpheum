// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import { firstManagePage } from "./navigation-places.ts";
import { useServices } from "./services.ts";

/**
 * Manage's own address in a window with room for its list beside a page (D722 §9): while isWanted,
 * the first page of the list takes the address's place in the history, never a new entry, so Back
 * does not return to an address that would only send the person on again.
 */
export function useOpensFirstManagePage(isWanted: boolean): void {
  const { navigation } = useServices();
  useEffect(() => {
    if (isWanted) {
      navigation.replace(firstManagePage);
    }
  }, [isWanted, navigation]);
}
