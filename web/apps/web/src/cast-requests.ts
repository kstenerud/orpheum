// SPDX-License-Identifier: MPL-2.0

/**
 * The requests a cast's sender and remote press about the cast they hold (cast.ts): a film played in
 * it, the cast moved on to the next episode, and its end, asked once or once more where the first
 * try fails. One hook holds the server's client for them, so the views that press them hold none
 * (D647): the remote's ⏮ and ⏭, its Up next, the Play page sending its film on, the session sheet's Playing on giving
 * up on an unanswered receiver, and Watch Together's Stop casting.
 */

import { useMemo } from "react";

import {
  endCast,
  endCastRetrying,
  moveCastOn,
  playInCast,
  type Cast,
  type CastEnd,
  type CastEnded,
  type CastFilm,
} from "./cast.ts";
import { useServices } from "./services.ts";

/** A cast's requests, each saying the cast as the server answered it (cast.ts). */
export interface CastRequests {
  /** Plays film on the receiver of the cast castId (playInCast). */
  readonly playIn: (castId: number, film: CastFilm) => Promise<Cast>;
  /** Moves the cast castId on to the next episode (moveCastOn). */
  readonly moveOn: (castId: number) => Promise<Cast>;
  /** Ends the cast castId, saying why (endCast). */
  readonly end: (castId: number, reason: CastEnd) => Promise<CastEnded>;
  /** Ends the cast castId, tried once more where the first try fails (endCastRetrying). */
  readonly endRetrying: (castId: number, reason: CastEnd) => Promise<CastEnded | undefined>;
}

/** The cast requests, bound to the server's client: the same functions while the client is. */
export function useCastRequests(): CastRequests {
  const { api } = useServices();
  return useMemo(
    () => ({
      playIn: async (castId, film) => await playInCast(api, castId, film),
      moveOn: async (castId) => await moveCastOn(api, castId),
      end: async (castId, reason) => await endCast(api, castId, reason),
      endRetrying: async (castId, reason) => await endCastRetrying(api, castId, reason),
    }),
    [api],
  );
}
