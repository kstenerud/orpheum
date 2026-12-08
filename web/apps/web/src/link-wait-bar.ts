// SPDX-License-Identifier: MPL-2.0

import type { LinkWait, LinkWaitWatch } from "@orpheum/player";
import { useEffect, useRef, useState } from "react";

// The bar under the spinner over a film that waits (film-waits.tsx FilmWaitsSpinner): how much of
// the wait's chunks has come over the link, read as they come while the spinner shows.

/**
 * How long a wait has been the link's, in ms, before the spinner's bar shows how much of its chunks
 * has come over the link (the owner, 2026-11-17): a wait that long is the link's holding the film up,
 * not the server's (D506 §4).
 */
export const linkWaitBarAfterMs = 3000;

/** How often the spinner reads its wait's chunks, in ms, for its bar to move as they come. */
const linkWaitReadEveryMs = 250;

/** The bar's least and most filled, so it never looks empty nor done while it waits (the owner, 2026-11-17). */
const leastShare = 0.1;
const mostShare = 0.9;

/**
 * How much of the bar under the spinner is filled for wait, between a tenth and nine tenths of it:
 * the bytes of its chunks come against those needed, the least while no head has said a length, the
 * most once all of it has come; undefined, no bar, where wait says nothing (the server making a chunk
 * of it, a player that loads no chunks of its own), or before it has been the link's for
 * linkWaitBarAfterMs. A bar shown already, isBarShown, stays without waiting again: once shown, it
 * shows until the film has enough to play, hidden only while the server makes a chunk (D506 §1, §4).
 */
export function linkWaitShare(wait: LinkWait | undefined, isBarShown = false): number | undefined {
  if (wait === undefined || (!isBarShown && wait.linksForMs < linkWaitBarAfterMs)) {
    return undefined;
  }
  if (wait.neededBytes === 0) {
    return leastShare;
  }
  return Math.min(mostShare, Math.max(leastShare, wait.arrivedBytes / wait.neededBytes));
}

/**
 * How much of the spinner's bar is filled (linkWaitShare) while isShown, read every
 * linkWaitReadEveryMs from a watch watchLinkWait begins as the spinner shows, or once it can (its
 * player made), stopped as the spinner hides; undefined while it is hidden.
 */
export function useLinkWaitShare(
  isShown: boolean,
  watchLinkWait: (() => LinkWaitWatch | undefined) | undefined,
): number | undefined {
  const [share, setShare] = useState<number | undefined>(undefined);
  const watchLinkWaitRef = useRef(watchLinkWait);
  useEffect(() => {
    watchLinkWaitRef.current = watchLinkWait;
  }, [watchLinkWait]);
  useEffect(() => {
    if (!isShown) {
      return undefined;
    }
    let watch = watchLinkWaitRef.current?.();
    let isBarShown = false;
    const read = (): void => {
      watch ??= watchLinkWaitRef.current?.();
      const next = linkWaitShare(watch?.read(), isBarShown);
      isBarShown = next !== undefined;
      setShare(next);
    };
    const timer = setInterval(read, linkWaitReadEveryMs);
    return () => {
      clearInterval(timer);
      watch?.stop();
      setShare(undefined);
    };
  }, [isShown]);
  return share;
}
