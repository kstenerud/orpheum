// SPDX-License-Identifier: MPL-2.0

import { useCallback, useRef, useState, type RefObject } from "react";

// The bare player's video (bare-player.tsx BarePlayer), held two ways for what reads it.

/** The bare player's video, and how its element hands it over. */
export interface BareVideo {
  /** The video as drawn, for what follows it as it comes and goes: its commands, its frame timing. */
  readonly video: HTMLVideoElement | null;
  /** The same video, for what reads it as it acts: the sound offset's control. */
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  /** The video element's ref, which holds it both ways. */
  readonly takeVideo: (element: HTMLVideoElement | null) => void;
}

/** Holds the bare player's video both as state and in a ref, as its element is drawn and goes. */
export function useBareVideo(): BareVideo {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const takeVideo = useCallback((element: HTMLVideoElement | null) => {
    videoRef.current = element;
    setVideo(element);
  }, []);
  return { video, videoRef, takeVideo };
}
