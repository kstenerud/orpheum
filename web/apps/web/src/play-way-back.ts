// SPDX-License-Identifier: MPL-2.0

/**
 * What the Play page hands the bar for its way back (P1–P3; the brief's step 3): the film it plays,
 * its parent page, where ‹ goes up to, and the video, whose times the bar's second line follows. The
 * bar stands outside the page, in the shell, so the page puts them here as it plays and takes them
 * away as it goes; one Play page is open at a time.
 */

import { useEffect, useSyncExternalStore } from "react";

import { parentOf, type Crumb, type Upward } from "./upward.ts";

/** The Play page's way back, as the bar draws it. */
export interface PlayWayBack {
  readonly fileId: number;
  readonly parent: Crumb | undefined;
  readonly video: HTMLVideoElement | undefined;
}

let current: PlayWayBack | undefined;
const listeners = new Set<() => void>();

function set(next: PlayWayBack | undefined): void {
  current = next;
  for (const listener of listeners) {
    listener();
  }
}

/** Hands the bar the Play page's way back while the page plays fileId (PlayerView). */
export function useWayBackForTheBar(
  fileId: number,
  upward: Upward,
  video: HTMLVideoElement | undefined,
): void {
  const parent = parentOf(upward);
  useEffect(() => {
    const mine: PlayWayBack = { fileId, parent, video };
    set(mine);
    return () => {
      if (current === mine) {
        set(undefined);
      }
    };
  }, [fileId, parent, video]);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The Play page's way back where a Play page playing fileId is open; undefined where none is. */
export function usePlayWayBack(fileId: number | undefined): PlayWayBack | undefined {
  const held = useSyncExternalStore(
    subscribe,
    () => current,
    () => undefined,
  );
  return held !== undefined && held.fileId === fileId ? held : undefined;
}
