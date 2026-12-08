// SPDX-License-Identifier: MPL-2.0

/**
 * A Play page's film sent on to the cast's receiver (play-or-send-on.tsx's PlayOrSendOn, D364 §3), the
 * page then its remote, and where the film plays meanwhile.
 */

import { useEffect, useRef } from "react";

import { useOpenedAs } from "./around-file.ts";
import { useCastRequests } from "./cast-requests.ts";
import { useLatest } from "./latest.ts";
import type { PlayedHereFrom } from "./play-opened.ts";
import { startPositionMsOf, type PlayStart } from "./router.ts";
import { useWatching } from "./watching.ts";

/** Where a Play page's film plays: here; sent on to cast castId's receiver; its remote; unknown. */
export type PlaysWhere =
  | { readonly kind: "here"; readonly from: PlayedHereFrom; readonly leftCastId?: number }
  | { readonly kind: "sending"; readonly castId: number }
  | { readonly kind: "remote"; readonly castId: number }
  | { readonly kind: "unknown" };

/**
 * Sends the film on to the cast's receiver, from its start, once where says it is sent, telling onSent, the
 * page then its remote; a send that fails plays it here (onFailed). The film's warm-up, preload and
 * playback here are let go of while the page is a remote (watching.ts's sentAway).
 */
export function useSendsOn(
  where: PlaysWhere,
  film: { readonly fileId: number; readonly start: PlayStart },
  ways: {
    readonly onSent: (castId: number) => void;
    readonly onFailed: (atMs: number | undefined) => void;
  },
): void {
  const { playIn } = useCastRequests();
  const watching = useWatching();
  const { fileId, start } = film;
  const itemId = useOpenedAs(); // the title it plays as (B0 question 20)
  const castId = where.kind === "sending" ? where.castId : undefined;
  const sentRef = useRef<number | undefined>(undefined);
  const waysRef = useLatest(ways);
  useEffect(() => {
    if (castId === undefined || sentRef.current === castId) {
      return;
    }
    sentRef.current = castId;
    playIn(castId, { fileId, itemId, start }).then(
      () => {
        waysRef.current.onSent(castId);
      },
      () => {
        waysRef.current.onFailed(startPositionMsOf(start));
      },
    );
  }, [playIn, castId, fileId, itemId, start, waysRef]);
  const isRemote = where.kind === "remote";
  useEffect(() => {
    if (isRemote) {
      watching.sentAway(fileId);
    }
  }, [watching, isRemote, fileId]);
}
