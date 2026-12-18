// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

/**
 * How long a note at the film's bottom-left shows (CornerNotes, corner-notes.tsx), in ms: by its own
 * timer, not an animation.
 */
export const cornerNoteShownMs = 5000;

/**
 * How long a notice of what someone else did shows there, in ms: about four seconds (D740 §6), the
 * picture's jump explained while it is still in mind.
 */
export const actionNoticeShownMs = 4000;

/**
 * Tells onGone, with the note's id, once the note has shown for shownMs; a note drawn no longer
 * before then tells nothing.
 */
export function useCornerNoteGoes(
  id: number,
  onGone: (id: number) => void,
  shownMs: number = cornerNoteShownMs,
): void {
  useEffect(() => {
    const timer = setTimeout(() => {
      onGone(id);
    }, shownMs);
    return () => {
      clearTimeout(timer);
    };
  }, [id, onGone, shownMs]);
}
