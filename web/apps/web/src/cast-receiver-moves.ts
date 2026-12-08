// SPDX-License-Identifier: MPL-2.0

/**
 * The cast this device receives taken as it is handed, moved on, moved back or set to play nothing,
 * on the server (cast.ts): the take (live.tsx, D468 §1), the player's next and previous on a
 * receiver (up-next.tsx, D471 §1), and its film's end with nothing after it (cast-receiver.tsx,
 * D364 §5).
 */

import { useCallback, useMemo } from "react";

import type { Api } from "@orpheum/sdk";

import { acceptCast, moveCastBack, moveCastOn, playNothingInCast, type Cast } from "./cast.ts";
import { useServices } from "./services.tsx";

/** The cast a receiver plays, as its moves need it: its id, and what is told when receiving ends. */
export interface CastReceived {
  readonly cast: { readonly castId: number };
  /** Told that receiving is over and the device goes to its home page. */
  readonly onLeave: () => void;
}

/**
 * Moves the cast this device receives on to the next episode, which the server hands it again
 * (live.tsx plays it), its remote following (plans/up-next.md); where it cannot, waits ready for the
 * next video (readyForTheNext).
 */
export function moveOnOrReady(api: Api, receiving: CastReceived): void {
  moveCastOn(api, receiving.cast.castId).catch(() => {
    readyForTheNext(api, receiving);
  });
}

/**
 * Moves the cast this device receives back to the previous episode, which the server hands it again
 * (live.tsx plays it), its remote following (D471 §1); where it cannot, the cast goes on as it was.
 */
function moveBack(api: Api, receiving: CastReceived): void {
  moveCastBack(api, receiving.cast.castId).catch(() => undefined);
}

/**
 * Has the cast this device receives play nothing, at its film's end with nothing after it: the
 * server hands it again so, and the receiver waits full screen on its ready page for the next video
 * the person plays (D364 §5), the session going on. A cast that cannot is over, and the receiver goes
 * home (D384 §1).
 */
export function readyForTheNext(api: Api, receiving: CastReceived): void {
  playNothingInCast(api, receiving.cast.castId).catch(() => {
    receiving.onLeave();
  });
}

/** Takes, on its receiver, the cast castId as it is handed (acceptCast), through this page's API. */
export function useCastAccepting(): (castId: number) => Promise<Cast> {
  const { api } = useServices();
  return useCallback((castId) => acceptCast(api, castId), [api]);
}

/** A receiver's moves of its cast on and back, the client taken from the services. */
export interface CastMoves {
  readonly moveOnOrReady: (receiving: CastReceived) => void;
  readonly moveBack: (receiving: CastReceived) => void;
}

/** The moves of the cast this device receives, on and back (moveOnOrReady, moveBack). */
export function useCastMoves(): CastMoves {
  const { api } = useServices();
  return useMemo(
    () => ({
      moveOnOrReady: (receiving) => {
        moveOnOrReady(api, receiving);
      },
      moveBack: (receiving) => {
        moveBack(api, receiving);
      },
    }),
    [api],
  );
}
