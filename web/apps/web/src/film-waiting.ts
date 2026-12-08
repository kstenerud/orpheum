// SPDX-License-Identifier: MPL-2.0

/**
 * Whether a film meant to play waits for data long enough that its spinner shows (film-waits.tsx
 * draws it): read again at each of the video's events that can change it.
 */

import { isMeantToPlay, startGateWaitChangedEvent } from "@orpheum/sdk";
import { useEffect, useState, type RefObject } from "react";

/**
 * How long a film meant to play waits for data before its spinner shows, in ms, so a quick start or
 * seek shows none. The lead's proposal, awaiting the owner (2026-11-15): half a second, a quarter of
 * the 2 s a page's part waits before its loading note (partNoteAfterMs in part-load.ts), since a film
 * waiting is watched for its picture, where a page's part waiting is read past.
 */
export const spinnerAfterMs = 500;

/** HTMLMediaElement.HAVE_FUTURE_DATA, which a plain page may not define: it can play on. */
const haveFutureData = 3;

/**
 * Whether video is meant to play but waits for data: its start gate holds its play, at its start or
 * after a seek to where too little is loaded, or it plays with too little loaded to go on, a stall.
 * A film paused as asked, ended or failed waits for nothing.
 */
function isWaitingForData(video: HTMLVideoElement): boolean {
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
export function useIsWaitingShown(videoRef: RefObject<HTMLVideoElement | null>): boolean {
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
