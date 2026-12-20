// SPDX-License-Identifier: MPL-2.0

import type { ScrubPictures } from "@orpheum/sdk/trickplay";
import { useState, type PointerEvent, type RefObject } from "react";

import { fractionAlong } from "./range-touch.ts";
import { useStepped, widthsOf, type Widths } from "./timeline-stepped.ts";

// The place a film's timeline (timeline.tsx Timeline) shows its time and picture above: where a
// mouse points, measured on the slider, or where the marker was stepped.

/**
 * The place a timeline shows above itself, if any: a mouse's pointer's, else the marker's while a
 * finger drags or arrows step it where the film has pictures (useStepped).
 */
export function useShownPlace(
  inputRef: RefObject<HTMLInputElement | null>,
  shownMs: number,
  film: { readonly durationMs: number; readonly pictures?: ScrubPictures | undefined },
): {
  readonly shownPlace: Place | undefined;
  readonly stepped: { readonly note: () => void };
  readonly notePointer: (event: PointerEvent<HTMLInputElement>) => void;
  readonly setPointed: (place: Place | undefined) => void;
} {
  const { durationMs } = film;
  const stepped = useStepped(inputRef, film.pictures !== undefined && durationMs > 0);
  const [pointed, setPointed] = useState<Place | undefined>(undefined);
  const notePointer = (event: PointerEvent<HTMLInputElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    setPointed(
      event.pointerType === "mouse" && durationMs > 0
        ? { fraction: fractionAlong(event.clientX, rect), ...widthsOf(event.currentTarget) }
        : undefined,
    );
  };
  const shownPlace: Place | undefined =
    pointed ??
    (stepped.widths === undefined
      ? undefined
      : { fraction: Math.min(shownMs / Math.max(durationMs, 1), 1), ...stepped.widths });
  return { shownPlace, stepped, notePointer, setPointed };
}

/**
 * A place along a timeline shown above it: its fraction of the film, and the slider's and the
 * window's widths as it was pointed or stepped to (Widths).
 */
export interface Place extends Widths {
  readonly fraction: number;
}
