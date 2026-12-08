// SPDX-License-Identifier: MPL-2.0

/**
 * A film warmed up as a page shows what plays it (Watching.warmUp, Watching.warmUpNext): a title's
 * page its first file (D258 §1), and the Up next offer the next episode. A press that plays a film
 * warms it up too, before its page shows (warm-on-press.ts).
 */

import { useEffect, useMemo } from "react";

import { useServices } from "./services.tsx";
import { watchingOf } from "./watching.ts";

/**
 * Warms up fileId, the first file a title's page plays, while the page shows it (D258 §1); its
 * preload is made only where the page's media do not go over WebRTC (D260 §3's revision of
 * 2026-10-28). Its answer readies the start; the page waits on nothing of it (D477 §3). It is asked
 * as itemId, the title the page shows, which the file plays as (B0 question 20).
 */
export function useWarmsUp(fileId: number | undefined, itemId: number): void {
  const { api, playableFormats, pathMoves } = useServices();
  useEffect(() => {
    if (fileId !== undefined) {
      const isOverWebrtc = (): boolean => pathMoves?.isOverWebrtc() === true;
      watchingOf(api).warmUp(fileId, playableFormats(), { isOverWebrtc, itemId });
    }
  }, [api, playableFormats, pathMoves, fileId, itemId]);
}

/**
 * What warms up fileId, the next episode, as the Up next offer shows: its decision alone, nothing
 * preloaded beside the film playing, which keeps its playbacks to its end (Watching.warmUpNext).
 * Nothing where it plays on a cast's receiver, not here (isHere false), whose cast moves on to it
 * instead.
 */
export function useWarmsUpNext(
  next: { readonly fileId: number; readonly itemId: number } | undefined,
  isHere: boolean,
): (() => void) | undefined {
  const { api, playableFormats } = useServices();
  const fileId = next?.fileId;
  const itemId = next?.itemId;
  return useMemo(() => {
    if (fileId === undefined || !isHere) {
      return undefined;
    }
    return () => {
      watchingOf(api).warmUpNext(fileId, playableFormats(), itemId);
    };
  }, [api, playableFormats, fileId, itemId, isHere]);
}
