// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

/**
 * How long a note at the film's bottom-left shows (CornerNotes, corner-notes.tsx), in ms: by its own
 * timer, not an animation.
 */
export const cornerNoteShownMs = 5000;

/**
 * Tells onGone, with the note's id, once the note has shown for cornerNoteShownMs; a note drawn no
 * longer before then tells nothing.
 */
export function useCornerNoteGoes(id: number, onGone: (id: number) => void): void {
  useEffect(() => {
    const timer = setTimeout(() => {
      onGone(id);
    }, cornerNoteShownMs);
    return () => {
      clearTimeout(timer);
    };
  }, [id, onGone]);
}
