// SPDX-License-Identifier: MPL-2.0

/**
 * The media session's play and pause as a player's page answers them, and the last of them as its
 * reports read it (event-context.ts, play-video-events.ts): apart from them, so the page's commands
 * (the web's player-commands.ts), which every page's bar of what plays reaches, reach it through
 * `@orpheum/player/without-hls` without hls.js (R41).
 */

import type { PlayEventContext } from "./report.ts";
import type { MediaElement, VideoElement } from "@orpheum/sdk/media-element";

/** A media-session action the page answered. */
export type MediaSessionAction = NonNullable<PlayEventContext["mediaSessionAction"]>;

/** How recent an action must be to be the cause of the pause or play that follows it. */
export const mediaSessionActionLastsMs = 1000;

/** The media session a page answers actions on, as far as it is used. */
export interface ActionSession {
  setActionHandler(action: MediaSessionAction, handler: (() => void) | null): void;
}

/**
 * Answers media's play and pause actions on session as the browser would by itself, playing or
 * pausing it, and remembers the last, so a pause a media key or the desktop's controls made says so;
 * returns the action of the last mediaSessionActionLastsMs, and the stopping.
 */
export function watchMediaSession(
  session: ActionSession | undefined,
  media: Pick<MediaElement, "play" | "pause">,
  nowMs: () => number,
): { readonly lastAction: () => MediaSessionAction | undefined; readonly stop: () => void } {
  let last: { readonly action: MediaSessionAction; readonly actedMonoMs: number } | undefined;
  const answer = (action: MediaSessionAction): void => {
    last = { action, actedMonoMs: nowMs() };
    if (action === "play") {
      media.play().catch(() => undefined);
    } else {
      media.pause();
    }
  };
  try {
    session?.setActionHandler("play", () => {
      answer("play");
    });
    session?.setActionHandler("pause", () => {
      answer("pause");
    });
  } catch {
    // A browser that offers no such action keeps its own answer, and says none.
  }
  return {
    lastAction: () =>
      last === undefined || nowMs() - last.actedMonoMs > mediaSessionActionLastsMs
        ? undefined
        : last.action,
    stop: () => {
      try {
        session?.setActionHandler("play", null);
        session?.setActionHandler("pause", null);
      } catch {
        // As above.
      }
    },
  };
}

/** Each shown video's reading of the media session's last action, as its player's commands keep it. */
const mediaActionsOf = new WeakMap<VideoElement, () => MediaSessionAction | undefined>();

/** The media session's last action as video's player's commands read it, where they keep one. */
export function lastMediaActionOf(video: VideoElement): MediaSessionAction | undefined {
  return mediaActionsOf.get(video)?.();
}

/**
 * Has the reports of video read the media session's last action by lastAction, until the returned
 * stopping: the page's commands hear the actions (the web's hearMediaPlayPause in
 * input-commands.ts), so nothing here registers them again.
 */
export function keepMediaActionsOf(
  video: VideoElement,
  lastAction: () => MediaSessionAction | undefined,
): () => void {
  mediaActionsOf.set(video, lastAction);
  return () => {
    if (mediaActionsOf.get(video) === lastAction) {
      mediaActionsOf.delete(video);
    }
  };
}
