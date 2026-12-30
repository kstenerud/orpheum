// SPDX-License-Identifier: MPL-2.0

/** What remote-pad.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import "./play-words.ts";
import type { PlayerSound } from "./playback-target.ts";
import { stepSound } from "./volume-step.ts";

/** What the pad's volume does: a step down or up, and Mute; each shows the volume's Pill. */
export interface RemoteSoundMoves {
  readonly isMuted: boolean;
  readonly step: (direction: -1 | 1) => void;
  readonly toggleMute: () => void;
}

/**
 * The pad's volume over a film's level, sound (D548 §6): a step down or up (stepSound, D562);
 * Mute turning it off or on. Each tells onShown, which shows the volume's Pill. Undefined where the
 * target says no level.
 */
export function remoteSoundMovesOf(
  sound: PlayerSound | undefined,
  onShown: () => void,
): RemoteSoundMoves | undefined {
  if (sound === undefined) {
    return undefined;
  }
  return {
    isMuted: sound.isMuted,
    step: (direction) => {
      stepSound(sound, direction);
      onShown();
    },
    toggleMute: () => {
      sound.setMuted(!sound.isMuted);
      onShown();
    },
  };
}
