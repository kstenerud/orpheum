// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of kept-page.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useState } from "react";
import type { Route } from "./router.ts";

/**
 * The screens kept under Play. A series' page is not: it opens on the season of the episode last
 * reached, which it reads as it opens (D367 §9), and an episode played from it may have moved that
 * on. Nor is any screen of an account, of Watch Together or of a cast, which keep their own
 * connections and steps.
 */
const keptScreens: ReadonlySet<Route["screen"]> = new Set<Route["screen"]>([
  "home",
  "title",
  "browse",
  "person",
]);

/** A route told apart from another by what it says, not by which object says it. */
export function keyOf(route: Route | undefined): string {
  return route === undefined ? "" : JSON.stringify(route);
}

/**
 * The page under route: the route itself where it is not Play, and under Play the last page shown
 * before it that is kept (keptScreens), or none where Play was opened on or came from a page not
 * kept.
 */
export function useKeptPage(route: Route): Route | undefined {
  const [kept, setKept] = useState<Route | undefined>(undefined);
  if (route.screen === "play") {
    return kept;
  }
  const now = keptScreens.has(route.screen) ? route : undefined;
  if (keyOf(now) !== keyOf(kept)) {
    // Kept from this render to the next: React's way to keep what an earlier render showed.
    setKept(now);
  }
  return route;
}
