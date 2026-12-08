// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef, useState, type RefObject } from "react";

import { useLatest } from "./latest.ts";

// Whether a film's timeline (timeline.tsx Timeline) had its marker stepped or dragged lately, on it
// or told from elsewhere: the picture of the marker's place shows for a while after each move.

/** How long the picture of a place stepped or dragged to stays after the last move. */
const steppedPictureMs = 1500;

/** The event a slider hears when its player stepped its marker by a press made elsewhere. */
const steppedElsewhereEvent = "orpheum:timeline-stepped";

/**
 * Tells slider's timeline that its player stepped the marker by a press not made on the slider: a
 * television's Left or Right while the film alone shows, focus on the picture. The timeline shows
 * the picture of the marker's place as for an arrow on the slider itself.
 */
export function noteSteppedElsewhere(slider: HTMLInputElement | null): void {
  slider?.dispatchEvent(new Event(steppedElsewhereEvent));
}

/** Calls note at each step of the marker told from elsewhere (noteSteppedElsewhere). */
export function useSteppedElsewhere(
  inputRef: RefObject<HTMLInputElement | null>,
  note: () => void,
): void {
  const noteRef = useLatest(note);
  useEffect(() => {
    const input = inputRef.current;
    const heard = (): void => {
      noteRef.current();
    };
    input?.addEventListener(steppedElsewhereEvent, heard);
    return () => {
      input?.removeEventListener(steppedElsewhereEvent, heard);
    };
  }, [inputRef, noteRef]);
}

/**
 * Whether a finger's drag or an arrow's step moved the marker lately (steppedPictureMs), and the
 * slider's width as it moved: the picture of the marker's place is shown then. Only where
 * isPictured: with no pictures a drag and a step show nothing above the slider, as before.
 */
export function useStepped(
  inputRef: RefObject<HTMLInputElement | null>,
  isPictured: boolean,
): { readonly widthPx: number | undefined; readonly note: () => void } {
  const [widthPx, setWidthPx] = useState<number | undefined>(undefined);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
    },
    [],
  );
  const note = (): void => {
    const input = inputRef.current;
    if (!isPictured || input === null) {
      return;
    }
    setWidthPx(input.getBoundingClientRect().width);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setWidthPx(undefined);
    }, steppedPictureMs);
  };
  return { widthPx: isPictured ? widthPx : undefined, note };
}
