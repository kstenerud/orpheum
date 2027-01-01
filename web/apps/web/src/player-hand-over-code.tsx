// SPDX-License-Identifier: MPL-2.0

import { Suspense, type ComponentProps, type JSX, type ReactNode } from "react";

import type { HandOverCard as HandOverCardComponent } from "./player-hand-over-card.tsx";
import { lazyScreen, type LazyScreenOf } from "./screen-load.tsx";

/** The hand-over's card, its code loaded after the player's: the page stays under its ceiling. */
const LoadedHandOverCard: LazyScreenOf<typeof HandOverCardComponent> = lazyScreen(
  "player-hand-over",
  async () => ({ default: (await import("./player-hand-over-card.tsx")).HandOverCard }),
);

/**
 * The hand-over's card (player-hand-over-card.tsx) in a chunk of its own, the one way the player
 * draws it (PlayerHandOver, player-hand-over.tsx, which decides when it shows). While its code loads,
 * whileLoading is in its place, so the pad is never gone for it.
 */
export function HandOverCard(
  props: ComponentProps<typeof HandOverCardComponent> & { readonly whileLoading: ReactNode },
): JSX.Element {
  const { whileLoading, ...card } = props;
  return (
    <Suspense fallback={whileLoading}>
      <LoadedHandOverCard {...card} />
    </Suspense>
  );
}
