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
 * The widths a place above a timeline is laid out by, measured as the place is pointed or stepped
 * to: the slider's, and the window's, which a scrub-bar picture's width follows (scrub-pictures.tsx
 * shownPictureWidthPx), kept with the place so that drawing reads no window (D650 §3).
 */
export interface Widths {
  readonly widthPx: number;
  readonly windowWidthPx: number;
}

/** The widths of slider and of its window now (Widths). */
export function widthsOf(slider: Element): Widths {
  return { widthPx: slider.getBoundingClientRect().width, windowWidthPx: globalThis.innerWidth };
}

/**
 * Whether a finger's drag or an arrow's step moved the marker lately (steppedPictureMs), and the
 * slider's and the window's widths as it moved: the picture of the marker's place is shown then.
 * Only where isPictured: with no pictures a drag and a step show nothing above the slider, as
 * before.
 */
export function useStepped(
  inputRef: RefObject<HTMLInputElement | null>,
  isPictured: boolean,
): { readonly widths: Widths | undefined; readonly note: () => void } {
  const [widths, setWidths] = useState<Widths | undefined>(undefined);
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
    setWidths(widthsOf(input));
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setWidths(undefined);
    }, steppedPictureMs);
  };
  return { widths: isPictured ? widths : undefined, note };
}
