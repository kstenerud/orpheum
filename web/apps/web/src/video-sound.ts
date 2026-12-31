// SPDX-License-Identifier: MPL-2.0

import { heardVolumeOf, setHeardVolume } from "@orpheum/player/without-hls";
import { soundChangedBy } from "@orpheum/sdk/sound-change-cause";
import { useEffect, useState, type RefObject } from "react";

import { useIsVolumeSettable } from "./film-volume.ts";
import type { PlayerSound } from "./playback-target.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

// The sound of the video the player's controls play (video-target.ts useVideoTarget): read at the
// video's volumechange, set on the video itself.

/** The video's sound, read at its volumechange, set on the video itself. */
export function useVideoSound(videoRef: RefObject<VideoElement | null>): PlayerSound {
  const canSetVolume = useIsVolumeSettable();
  const [heard, setHeard] = useState({ volume: 1, isMuted: false });
  useEffect(() => {
    const video = videoRef.current;
    if (video === null) {
      return undefined;
    }
    const read = (): void => {
      // The volume the person set, not the element's, which a lowering by levelling is in (D436).
      setHeard({ volume: heardVolumeOf(video), isMuted: video.muted });
    };
    // Read at each change: a video starts at full volume, unmuted (film-player.tsx).
    video.addEventListener("volumechange", read);
    return () => {
      video.removeEventListener("volumechange", read);
    };
  }, [videoRef]);
  return {
    ...heard,
    canSetVolume,
    setVolume: (volume) => {
      const video = videoRef.current;
      if (video !== null) {
        soundChangedBy(video, "control");
        setHeardVolume(video, volume);
      }
    },
    setMuted: (isMuted) => {
      const video = videoRef.current;
      if (video !== null) {
        soundChangedBy(video, "control");
        video.muted = isMuted;
      }
    },
  };
}
