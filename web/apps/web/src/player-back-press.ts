// SPDX-License-Identifier: MPL-2.0

/*
 * What the player's ← does when pressed (R41, D753 §2), for BackArrow (player-back.tsx) to draw: the
 * player is left for the page above, as the browser's own Back does (D367), a film playing alone here
 * stopped with it, its place kept for Resume. It opens no picture-in-picture, in any browser, until
 * that is redesigned (D773 §1).
 */

import type { MouseEvent } from "react";

import { useBackTarget } from "./input-told.ts";
import type { Route } from "./router.ts";
import { useServices } from "./services.ts";
import type { Crumb } from "./upward.ts";

/**
 * The ←'s target, parent's page (home where none is known), and its press: a plain click leaves the
 * player; a click with a modifier is left to the browser, the link opening where it asks.
 */
export function useBackPress(parent: Crumb | undefined): {
  readonly to: Route;
  readonly press: (event: MouseEvent<HTMLAnchorElement>) => void;
} {
  const { navigation } = useServices();
  const to: Route = parent?.to ?? { screen: "home" };
  useBackTarget(to);
  const press = (event: MouseEvent<HTMLAnchorElement>): void => {
    const isPlain =
      event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (!isPlain) {
      return;
    }
    event.preventDefault();
    navigation.up(to, parent?.isIt ?? ((route) => route.screen === "home"));
  };
  return { to, press };
}
