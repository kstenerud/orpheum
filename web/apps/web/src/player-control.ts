// SPDX-License-Identifier: MPL-2.0

/* What a player's previous and next play, read by the bar (player-controls.tsx), the pad
 * (remote-pad.tsx) and the control set (control-set.ts) alike. Which controls show is the control
 * set's, in its one vocabulary (control-set.ts's Control). */

/**
 * What the bar's previous and next play (D407 §1–§2): the video before and after this one in its
 * sequence, each absent where there is none to go to, and its button with it.
 */
export interface SequenceMoves {
  readonly previous?: (() => void) | undefined;
  readonly next?: (() => void) | undefined;
}
