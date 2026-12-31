// SPDX-License-Identifier: MPL-2.0

import type { PlaybackReport } from "@orpheum/sdk/together";
import { PlaybackTold } from "@orpheum/sdk/together-leader";
import { playerSwitchedQualityEvent } from "@orpheum/sdk/together-player-events";
import { useEffect, useMemo, useState, type RefObject } from "react";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * How the film plays on this device, as a receiver tells its remote (PlaybackTold, D371 §4): the
 * delivery it was given, and the quality and link of the last quality its player said it began
 * (playerSwitchedQualityEvent) on the video in videoRef, which must be drawn as this is. Undefined
 * where no delivery is given.
 */
export function usePlaybackHere(
  videoRef: RefObject<VideoElement | null>,
  delivery: PlaybackReport["delivery"] | undefined,
): PlaybackReport | undefined {
  const [heard, setHeard] = useState<PlaybackReport | undefined>(undefined);
  useEffect(() => {
    const video = videoRef.current;
    if (video === null || delivery === undefined) {
      return undefined;
    }
    const told = new PlaybackTold(delivery);
    const heardQuality = (event: Event): void => {
      if (told.heard(event)) {
        setHeard(told.report());
      }
    };
    video.addEventListener(playerSwitchedQualityEvent, heardQuality);
    return () => {
      video.removeEventListener(playerSwitchedQualityEvent, heardQuality);
    };
  }, [videoRef, delivery]);
  // Kept between renders, for what the page memoizes with it. A quality heard while the film was
  // given another way is that way's, not this one's.
  return useMemo(() => {
    if (delivery === undefined) {
      return undefined;
    }
    return heard?.delivery === delivery ? heard : { delivery };
  }, [delivery, heard]);
}
