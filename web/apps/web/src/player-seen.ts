// SPDX-License-Identifier: MPL-2.0

/**
 * Whether anything of the player shows to its person: the tab, or the film shown where the page is
 * not, in picture-in-picture, on an AirPlay receiver or in an iPhone's full-screen player
 * (controlsBeyondThePageOf). A person who sees the film can still decide what plays next, so what
 * waits for a person not there waits only when none of it shows (D341 §3, amended 2026-12-07).
 */

import { useCallback, useSyncExternalStore, type RefObject } from "react";

import { controlsBeyondThePageOf } from "./handheld.ts";
import { useShownWithin } from "./page-interest.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** The video's events at which it comes to show beyond the page, or stops. */
const beyondThePageEvents = [
  "enterpictureinpicture",
  "leavepictureinpicture",
  "webkitpresentationmodechanged",
  "webkitcurrentplaybacktargetiswirelesschanged",
  "webkitbeginfullscreen",
  "webkitendfullscreen",
];

/**
 * Whether the tab shows, or the video in videoRef shows beyond the page: read again at each of its
 * events and as the tab's visibility changes.
 */
export function usePlayerSeen(videoRef: RefObject<VideoElement | null>): boolean {
  const isTabShown = useShownWithin(0);
  const subscribe = useCallback(
    (onChange: () => void) => {
      const video = videoRef.current;
      for (const name of beyondThePageEvents) {
        video?.addEventListener(name, onChange);
      }
      document.addEventListener("visibilitychange", onChange);
      return () => {
        for (const name of beyondThePageEvents) {
          video?.removeEventListener(name, onChange);
        }
        document.removeEventListener("visibilitychange", onChange);
      };
    },
    [videoRef],
  );
  const isShownBeyond = useSyncExternalStore(subscribe, () => {
    const video = videoRef.current;
    return video !== null && controlsBeyondThePageOf(video)();
  });
  return isTabShown || isShownBeyond;
}
