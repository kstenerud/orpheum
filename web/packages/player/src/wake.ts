// SPDX-License-Identifier: MPL-2.0

import type { MediaElement } from "@orpheum/sdk/media-element";

/**
 * Keeps the screen awake while a film plays (D287): a phone left alone locked its screen mid-film,
 * and iOS paused the video as it did (the owner's tests, 2026-10-12). By the Screen Wake Lock API,
 * held while the video plays on a shown page, let go when it pauses or ends; the browser lets it go
 * itself when the page is hidden, and it is asked for again when the page is shown.
 */

/** A held wake lock: whether the browser has let it go, and letting it go. */
export type ScreenLock = Pick<WakeLockSentinel, "released" | "release" | "addEventListener">;

/** What gives screen locks: a browser's navigator.wakeLock. */
export interface ScreenLocks {
  request(type: "screen"): Promise<ScreenLock>;
}

/** The page a video is on: a browser's document. */
export type AwakePage = Pick<
  Document,
  "visibilityState" | "addEventListener" | "removeEventListener"
>;

/** The video kept awake for: whether it plays, and its events. */
export type AwakeMedia = Pick<
  MediaElement,
  "paused" | "ended" | "addEventListener" | "removeEventListener"
>;

/** The page's events that mark a person acting on it, after which a refused request may be granted. */
const activationEvents = ["pointerdown", "keydown"] as const;

/** The video's events after which whether it plays may have changed. */
const playEvents = ["play", "playing", "pause", "ended", "emptied"] as const;

/** Each target and event that may change whether a lock is wanted or can be had. */
function eventsOf(
  media: AwakeMedia,
  page: AwakePage,
): [Pick<Document, "addEventListener" | "removeEventListener">, string][] {
  return [
    ...playEvents.map((event): [AwakeMedia, string] => [media, event]),
    ...["visibilitychange", ...activationEvents].map((event): [AwakePage, string] => [page, event]),
  ];
}

/**
 * Holds a screen lock while media plays on page, asking locks for one; returns the stopping, which
 * lets it go. Without locks, as in a browser without the API or a page not served over HTTPS, it
 * does nothing. A refused request (low-power mode, or Firefox's NotAllowedError for a page without a
 * user activation or focus) is asked again at the next change of play or visibility and at the
 * next click or key press; a lock the browser lets go of by itself is asked for again at once.
 */
export function keepScreenAwake(
  media: AwakeMedia,
  page: AwakePage,
  locks: ScreenLocks | undefined,
): () => void {
  if (locks === undefined) {
    return () => undefined;
  }
  let held: ScreenLock | undefined;
  let isAsking = false;
  let isStopped = false;
  const wants = (): boolean =>
    !isStopped && !media.paused && !media.ended && page.visibilityState === "visible";
  const letGo = (): void => {
    const lock = held;
    held = undefined;
    if (lock !== undefined && !lock.released) {
      lock.release().catch(() => undefined);
    }
  };
  const look = (): void => {
    if (held?.released === true) {
      held = undefined; // let go by the browser as the page was hidden
    }
    if (!wants()) {
      letGo();
      return;
    }
    if (held !== undefined || isAsking) {
      return;
    }
    isAsking = true;
    locks.request("screen").then(
      (lock) => {
        isAsking = false;
        held = lock;
        lock.addEventListener("release", look);
        if (!wants()) {
          letGo();
        }
      },
      () => {
        isAsking = false;
      },
    );
  };
  const watched = eventsOf(media, page);
  for (const [target, event] of watched) {
    target.addEventListener(event, look);
  }
  look();
  return () => {
    isStopped = true;
    for (const [target, event] of watched) {
      target.removeEventListener(event, look);
    }
    letGo();
  };
}
