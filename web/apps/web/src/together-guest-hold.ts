// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import type { Route } from "./router.ts";
import { useRoute, useServices } from "./services.ts";

/** The pages a guest in a session may be on: the Play page of the group's film, and their own. */
function isTheGuestsPage(route: Route): boolean {
  return route.screen === "play" || route.screen === "together";
}

/**
 * A guest's hold on their pages (P16, D787 §7): any other page of the app goes to their own,
 * /together, which moves to the group's film. Says whether the page now routed is one of theirs, the
 * view drawing nothing of any other meanwhile.
 */
export function useHeldToTheGuestsPage(): { readonly route: Route; readonly isTheirs: boolean } {
  const { navigation } = useServices();
  const route = useRoute();
  const isTheirs = isTheGuestsPage(route);
  useEffect(() => {
    if (!isTheirs) {
      navigation.replace({ screen: "together" });
    }
  }, [isTheirs, navigation]);
  return { route, isTheirs };
}
