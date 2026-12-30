// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of dead-end.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useState } from "react";
import { useServices } from "./services.ts";

/**
 * A page's dead end: the one way every page with nowhere else to go leaves, Decline on a link's join
 * and a guest by link's OK as their session ends among them (D807 §3). It goes to the site the core's
 * start named (Services.deadEndSite), and only there; where none was named, a build that suggests
 * none or a loader before it (§4), it goes nowhere, and the page shows that it can be closed.
 */
export interface DeadEnd {
  /** Whether the page reached its dead end with no site to go to, and shows PageCanClose. */
  readonly isReached: boolean;
  /** Leaves for the dead ends' site, or where none was named, reaches the dead end here. */
  readonly go: () => void;
}

/** The page's dead end: where it goes, and whether it has reached it here. */
export function useDeadEnd(): DeadEnd {
  const { navigation, deadEndSite } = useServices();
  const [isReached, setIsReached] = useState(false);
  return {
    isReached,
    go: () => {
      if (deadEndSite === undefined || deadEndSite === "") {
        setIsReached(true);
      } else {
        navigation.leave(deadEndSite);
      }
    },
  };
}
