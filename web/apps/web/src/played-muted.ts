// SPDX-License-Identifier: MPL-2.0

import { playedMutedEvent } from "@orpheum/sdk/together-sound";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { VideoElement } from "@orpheum/sdk/media-element";

// Whether the browser plays a film's video muted, having refused its sound (playedMutedEvent): what
// the host's Sound on pill shows by (together-host.tsx).

/** Whether the browser plays video muted, having refused its sound (playedMutedEvent). */
export function useMutedByTheBrowser(video: VideoElement | null): {
  readonly isMuted: boolean;
  /** isMuted as a press's listener reads it, between renders. */
  readonly isMutedRef: RefObject<boolean>;
  readonly setIsMuted: (isMuted: boolean) => void;
} {
  const [isShownMuted, setIsShownMuted] = useState(false);
  const isMutedRef = useRef(false);
  const setIsMuted = useCallback((isNow: boolean) => {
    isMutedRef.current = isNow;
    setIsShownMuted(isNow);
  }, []);
  useEffect(() => {
    if (video === null) {
      return undefined;
    }
    const onPlayedMuted = (): void => {
      setIsMuted(true);
    };
    video.addEventListener(playedMutedEvent, onPlayedMuted);
    return () => {
      video.removeEventListener(playedMutedEvent, onPlayedMuted);
    };
  }, [video, setIsMuted]);
  return { isMuted: isShownMuted, isMutedRef, setIsMuted };
}
