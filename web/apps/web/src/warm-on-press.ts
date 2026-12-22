// SPDX-License-Identifier: MPL-2.0

/**
 * A film warmed up as the person presses what plays it, the way a title's page warms its own as it
 * shows (film-warm-up.ts's useWarmsUp, Watching.warmUp): Continue Watching's tiles and a series' next
 * episode sent POST /playback only once the route had changed, the Play page's code had loaded and
 * it had drawn (the web client's architecture audit of 2026-11-10, Playback 1). On the press, never
 * on focus (D258 §2): a remote's walk across a row would otherwise decide every film it passes.
 */

import type { MouseEvent } from "react";

import { routeOfHref, startPositionMsOf, type Route } from "./router.ts";
import { useServices } from "./services.ts";

/**
 * A click handler for an element's capture phase: a plain press (one a link follows in this tab,
 * as Link does) of a link under it to a film's Play page warms that film up, from where that Play
 * starts (where it resumes, or Next up's from its beginning: D743 §4), before the link follows, where isWarmed says so of its file. The film's code is imported as it is
 * pressed, so a page that holds such links loads no player before it draws.
 */
export function useWarmsUpOnPress(
  isWarmed: (fileId: number) => boolean,
): (event: MouseEvent<HTMLElement>) => void {
  const { api, playableFormats, pathMoves } = useServices();
  return (event) => {
    const played = playedOnPress(event);
    if (played === undefined || !isWarmed(played.fileId)) {
      return;
    }
    const { fileId, itemId, startPositionMs } = played;
    // The press's time, for the warm-up to stand aside where the Play page the press opened asked
    // first, its code loaded before this one's (Watching.warmUp).
    const pressedMonoMs = performance.now();
    void import("./watching.ts").then(({ watchingOf }) => {
      const isOverWebrtc = (): boolean => pathMoves?.isOverWebrtc() === true;
      watchingOf(api).warmUp(fileId, playableFormats(), {
        isOverWebrtc,
        itemId,
        pressedMonoMs,
        startPositionMs,
      });
    });
  };
}

/**
 * The file a press plays, the title it plays as and where it starts (undefined: where it resumes),
 * when it is a plain press of a link to Play from where it resumes or from its beginning.
 */
function playedOnPress(event: MouseEvent<HTMLElement>):
  | {
      readonly fileId: number;
      readonly itemId: number | undefined;
      readonly startPositionMs: number | undefined;
    }
  | undefined {
  const route = routeOnPress(event);
  return route?.screen === "play" && route.start.kind !== "at"
    ? {
        fileId: route.fileId,
        itemId: route.itemId,
        startPositionMs: startPositionMsOf(route.start),
      }
    : undefined;
}

/** Where a press leads, when it is a plain press (one a link follows in this tab) of a link. */
export function routeOnPress(event: MouseEvent<HTMLElement>): Route | undefined {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  const href = link?.getAttribute("href") ?? null;
  return isPlainPress(event) && href !== null ? routeOfHref(href) : undefined;
}

/** Whether a press is one a link follows in this tab, as Link does: the main button, no key held. */
function isPlainPress(event: MouseEvent<HTMLElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}
