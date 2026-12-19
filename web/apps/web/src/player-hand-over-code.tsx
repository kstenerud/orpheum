// SPDX-License-Identifier: MPL-2.0

import { Suspense, type ComponentProps, type JSX } from "react";

import type { PlayerHandOver as PlayerHandOverComponent } from "./player-hand-over.tsx";
import { lazyScreen, type LazyScreenOf } from "./screen-load.tsx";

/** The hand-over's card, its code loaded after the player's: the page stays under its ceiling. */
const LoadedHandOver: LazyScreenOf<typeof PlayerHandOverComponent> = lazyScreen(
  "player-hand-over",
  async () => ({ default: (await import("./player-hand-over.tsx")).PlayerHandOver }),
);

/**
 * The hand-over's card (player-hand-over.tsx) in a chunk of its own, the one way the player draws
 * it: over the film (play.tsx) and in the phone's player's pad's place (phone-player.tsx). While its
 * code loads, otherwise is in its place, so the pad is never gone for it.
 */
export function PlayerHandOver(props: ComponentProps<typeof PlayerHandOverComponent>): JSX.Element {
  return (
    <Suspense fallback={props.otherwise ?? null}>
      <LoadedHandOver {...props} />
    </Suspense>
  );
}
