// SPDX-License-Identifier: MPL-2.0

/**
 * Whether a film meant to play waits for data long enough that its spinner shows (film-waits.tsx
 * draws it): read again at each of the video's events that can change it.
 */

import { isMeantToPlay } from "@orpheum/sdk/playback-interest";
import { startGateWaitChangedEvent } from "@orpheum/sdk/start-gate";
import { useEffect, useState, type RefObject } from "react";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * How long a film meant to play waits for data before its spinner shows, in ms, so a quick start or
 * seek shows none. One second (the owner, 2026-12-12: "We shouldn't show the spinner until it's
 * taken more than a second to start. Otherwise it looks like noise as it appears for 100ms and
 * disappears again", and of the half second it was: "even 500ms is too quick").
 */
export const spinnerAfterMs = 1000;

/** HTMLMediaElement.HAVE_FUTURE_DATA, which a plain page may not define: it can play on. */
const haveFutureData = 3;

/**
 * Whether video is meant to play but waits for data: its start gate holds its play, at its start or
 * after a seek to where too little is loaded, or it plays with too little loaded to go on, a stall.
 * A film paused as asked, ended or failed waits for nothing.
 */
function isWaitingForData(video: VideoElement): boolean {
  if (video.error !== null || video.ended) {
    return false;
  }
  return isMeantToPlay(video) || (!video.paused && video.readyState < haveFutureData);
}

/** The video's events at which whether it waits for data is read again. */
const waitEvents = [
  startGateWaitChangedEvent,
  "loadstart",
  "play",
  "pause",
  "waiting",
  "playing",
  "canplay",
  "canplaythrough",
  "seeking",
  "seeked",
  "emptied",
  "ended",
  "error",
];

/**
 * Whether the spinner over the video in videoRef shows: once it has waited for data
 * (isWaitingForData) for spinnerAfterMs, until it no longer does.
 */
export function useIsWaitingShown(videoRef: RefObject<VideoElement | null>): boolean {
  const [isShown, setIsShown] = useState(false);
  useEffect(() => {
    const video = videoRef.current;
    if (video === null) {
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = (): void => {
      if (!isWaitingForData(video)) {
        clearTimeout(timer);
        timer = undefined;
        setIsShown(false);
        return;
      }
      timer ??= setTimeout(() => {
        setIsShown(isWaitingForData(video));
      }, spinnerAfterMs);
    };
    for (const event of waitEvents) {
      video.addEventListener(event, read);
    }
    read();
    return () => {
      clearTimeout(timer);
      for (const event of waitEvents) {
        video.removeEventListener(event, read);
      }
    };
  }, [videoRef]);
  return isShown;
}
