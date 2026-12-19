// SPDX-License-Identifier: MPL-2.0

/* What a player's bar offers and what its previous and next play, read by the bar
 * (player-controls.tsx) and the control set (control-set.ts) alike. */

/**
 * The controls a bar offers: play or pause; a step back and forward (seekStepMs); the previous and
 * the next in the sequence, where the bar is given them (SequenceMoves); the timeline; the sound
 * (mute, and the volume where the page can set it); full screen.
 */
export type PlayerControl =
  "play" | "steps" | "previous" | "next" | "timeline" | "sound" | "fullScreen";

/**
 * What the bar's previous and next play (D407 §1–§2): the video before and after this one in its
 * sequence, each absent where there is none to go to, and its button with it.
 */
export interface SequenceMoves {
  readonly previous?: (() => void) | undefined;
  readonly next?: (() => void) | undefined;
}
