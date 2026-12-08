// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef, useState } from "react";

import { useLatest } from "./latest.ts";
import type { PlayerSound } from "./playback-target.ts";
import { volumeShownForMs } from "./player-overlay-state.ts";

// Whether the volume shows over the picture (over-the-picture.tsx VolumeShown): a moment after a
// press of + or −, or as a castee's volume changes.

/**
 * Whether the volume shows, and what shows it: from a press of + or − for volumeShownForMs after
 * the last (D407 §10), as the scrub bar shows alone after a seek.
 */
export function useVolumeShown(): { readonly isShown: boolean; readonly show: () => void } {
  const [pressCount, setPressCount] = useState(0);
  const [isShown, setIsShown] = useState(false);
  useEffect(() => {
    if (pressCount === 0) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setIsShown(false);
    }, volumeShownForMs);
    return () => {
      clearTimeout(timer);
    };
  }, [pressCount]);
  return {
    isShown,
    show: () => {
      setIsShown(true);
      setPressCount((count) => count + 1);
    },
  };
}

/**
 * Shows the volume as a castee's changes with no press here: its TV's own remote moved it, which
 * the caster's pad showed nothing of (the owner, 2026-11-27). The first volume heard is no change.
 */
export function useShowsACasteesVolume(sound: PlayerSound | undefined, show: () => void): void {
  const level = sound?.volume;
  const isMuted = sound?.isMuted;
  const heardRef = useRef({ level, isMuted });
  const showRef = useLatest(show);
  useEffect(() => {
    const heard = heardRef.current;
    heardRef.current = { level, isMuted };
    if (heard.level !== undefined && level !== undefined) {
      if (heard.level !== level || heard.isMuted !== isMuted) {
        showRef.current();
      }
    }
  }, [level, isMuted, showRef]);
}
