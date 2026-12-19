// SPDX-License-Identifier: MPL-2.0

/**
 * A Play page's film sent on to the cast's receiver (play-or-send-on.tsx's PlayOrSendOn, D364 §3), the
 * page then its remote, and where the film plays meanwhile.
 */

import { useEffect, useRef } from "react";

import { useOpenedAs } from "./around-file.ts";
import { useCastRequests } from "./cast-requests.ts";
import { useLatest } from "./latest.ts";
import type { PlayStart } from "./router.ts";
import { useWatching } from "./watching.ts";

/**
 * Sends the film on to the receiver of the cast send.castId, from its start, once it is given, telling
 * onSent, the page then its remote; a send that fails plays it here (onFailed). The film's warm-up,
 * preload and playback here are let go of while the page is a remote (isRemote; watching.ts's
 * sentAway).
 */
export function useSendsOn(
  send: { readonly castId: number | undefined; readonly isRemote: boolean },
  film: { readonly fileId: number; readonly start: PlayStart },
  ways: { readonly onSent: (castId: number) => void; readonly onFailed: () => void },
): void {
  const { playIn } = useCastRequests();
  const watching = useWatching();
  const { castId, isRemote } = send;
  const { fileId, start } = film;
  const itemId = useOpenedAs(); // the title it plays as (B0 question 20)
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
        waysRef.current.onFailed();
      },
    );
  }, [playIn, castId, fileId, itemId, start, waysRef]);
  useEffect(() => {
    if (isRemote) {
      watching.sentAway(fileId);
    }
  }, [watching, isRemote, fileId]);
}
