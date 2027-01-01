// SPDX-License-Identifier: MPL-2.0

/**
 * The open Play page's film for This device's row in Local devices (local-devices-here.ts): its way
 * back, whatever the server says of the film (usePageWayBack, P1–P3), and the video's place as it
 * plays. The film this device last played is shown nowhere: not on the bar (D913 §1), not on the row
 * (D915).
 */

import { useEffect, useState } from "react";

import { useOpenPlayWayBack, type PlayWayBack } from "./play-way-back.ts";
import { useTitleReadIfAny, type TitleDetail } from "./title-read.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** The open Play page's way back, as Local devices draws it, with the title it plays as where read. */
export interface ShownPageWayBack {
  readonly wayBack: PlayWayBack;
  /** The title as the server last answered, playable or not; undefined while unread or unreadable. */
  readonly title: TitleDetail | undefined;
}

/**
 * The open Play page's way back, where isWanted: drawn whatever the server says of the film or the
 * bar's film, so no state of the player is left without one (D787 §12, "Who has no ‹ in the bar").
 * The owner, 2026-12-24: a server restarting under a playing film said its node was away, the bar
 * dropped the film (D787 §1) and took the page's one way back with it. The title's poster and name
 * are drawn once it is read, and come back with the read that answers after a failed one.
 */
export function usePageWayBack(isWanted: boolean): ShownPageWayBack | undefined {
  const open = useOpenPlayWayBack();
  const wayBack = isWanted ? open : undefined;
  const title = useTitleReadIfAny(wayBack?.itemId);
  if (wayBack === undefined) {
    return undefined;
  }
  const isRead = title.state === "loaded" && title.value?.id === wayBack.itemId;
  return { wayBack, title: isRead ? title.value : undefined };
}

/** The video's place and length, live: following its play and a seek at once (P5). */
export function useVideoTimes(video: VideoElement | undefined): {
  readonly positionMs: number;
  readonly durationMs: number;
} {
  const [times, setTimes] = useState({ positionMs: 0, durationMs: 0 });
  useEffect(() => {
    if (video === undefined) {
      return undefined;
    }
    const follow = (): void => {
      const durationMs = Number.isFinite(video.duration) ? video.duration * 1000 : 0;
      setTimes({ positionMs: video.currentTime * 1000, durationMs });
    };
    follow();
    const events = ["timeupdate", "seeking", "durationchange", "loadedmetadata"] as const;
    for (const event of events) {
      video.addEventListener(event, follow);
    }
    return () => {
      for (const event of events) {
        video.removeEventListener(event, follow);
      }
    };
  }, [video]);
  return times;
}
