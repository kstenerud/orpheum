// SPDX-License-Identifier: MPL-2.0

/**
 * The cast this device receives taken as it is handed, moved on, moved back or set to play nothing,
 * on the server (cast.ts): the take (live.tsx, D468 §1), the player's next and previous on a
 * receiver (up-next.tsx, D471 §1), and its film's end with nothing after it (cast-receiver.tsx,
 * D364 §5).
 */

import type { Api } from "@orpheum/sdk/client";
import type { CastToReceive } from "@orpheum/sdk/live-messages";
import { useCallback, useEffect, useMemo } from "react";

import { acceptCast, moveCastBack, moveCastOn, playNothingInCast, type Cast } from "./cast.ts";
import { useServices } from "./services.ts";
import type { CastAnswer } from "./cast-start-press.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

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
function readyForTheNext(api: Api, receiving: CastReceived): void {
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

/** What the Play page is given while this device receives a cast. */
export interface Receiving extends CastReceived {
  readonly cast: CastToReceive;
  /**
   * Told that receiving is over and the device goes to its home page: the cast ended, however it
   * ended, control taken back here among them (D384 §1, D385 §1).
   */
  readonly onLeave: () => void;
  /**
   * The press that started the cast, where this tab's page had not been pressed since it loaded and
   * waited for one (D468 §2, D358 §2); absent for a cast taken at once (D468 §1), as on a page
   * pressed before, or one replacing another this tab received.
   */
  readonly answer?: CastAnswer;
}

/**
 * At a film's end with no episode after it, the receiver waits ready for the next video (D364 §5);
 * with one, its Up next moves the cast on, or waits ready, as the person's autoplay says.
 */
export function useReadyAtTheEnd(at: {
  readonly receiving: Receiving;
  readonly video: VideoElement | null;
  readonly hasNext: boolean;
}): void {
  const { api } = useServices();
  const { receiving, video, hasNext } = at;
  useEffect(() => {
    if (hasNext) {
      return undefined;
    }
    const atTheEnd = (): void => {
      readyForTheNext(api, receiving);
    };
    video?.addEventListener("ended", atTheEnd);
    return () => {
      video?.removeEventListener("ended", atTheEnd);
    };
  }, [api, receiving, video, hasNext]);
}
