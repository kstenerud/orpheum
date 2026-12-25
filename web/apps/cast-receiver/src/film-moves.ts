// SPDX-License-Identifier: MPL-2.0

import { moveCast, type CastMove } from "@orpheum/sdk/cast-moves";
import type { Api } from "@orpheum/sdk/client";
import { failureText } from "@orpheum/sdk/problem";

import type { FilmWays } from "./up-next.ts";

/**
 * The moves the Cast platform's ⏮ and ⏭ make on the film playing now (D858): each undefined where the
 * cast cannot move that way, its button greyed.
 */
export interface FilmMoves {
  readonly next?: (() => void) | undefined;
  readonly previous?: (() => void) | undefined;
}

/**
 * The moves of the cast castNow says, each way ways says it can go: the cast moved on or back at the
 * core (the SDK's moveCast), which hands its receiver the episode, as the sender's remote moves it.
 * A move made with no cast taken does nothing; one the core refuses is noted.
 */
export function filmMovesOf(
  ways: FilmWays,
  castNow: () => number | undefined,
  parts: { readonly api: Api; readonly note: (line: string) => void },
): FilmMoves {
  const moved = (move: CastMove) => (): void => {
    const castId = castNow();
    if (castId === undefined) {
      return;
    }
    parts.note(`the Cast platform's ${move === "next" ? "⏭" : "⏮"}: moving the cast`);
    void moveCast(parts.api, castId, { move }).catch((cause: unknown) => {
      parts.note(`could not move the cast to the ${move} episode: ${failureText(cause)}`);
    });
  };
  return {
    next: ways.hasNext ? moved("next") : undefined,
    previous: ways.hasPrevious ? moved("previous") : undefined,
  };
}
