// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import { useServices } from "./services.ts";
import type { Setting } from "./setting-values.ts";

/**
 * Leads an address naming a setting the short page does not show, /settings?setting=logLevel, to
 * Advanced settings at it, in the address's place (D836 §2): an arrival there skips the warning
 * (ruling K55). A key or a name no setting has stays on the short page, whose keys are its own.
 */
export function useArrivalOnAdvanced(
  arrival: string | undefined,
  settings: readonly Setting[],
  onShortPage: ReadonlySet<string>,
): void {
  const { navigation } = useServices();
  const isElsewhere =
    arrival !== undefined &&
    !onShortPage.has(arrival) &&
    settings.some((setting) => setting.key === arrival);
  useEffect(() => {
    if (isElsewhere) {
      navigation.replace({ screen: "settings", page: "advanced", setting: arrival });
    }
  }, [navigation, isElsewhere, arrival]);
}
