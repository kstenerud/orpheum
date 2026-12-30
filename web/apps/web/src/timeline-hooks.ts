// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of timeline.tsx, kept apart from its view so that another view layer can take them (D895). */

import type { RefObject } from "react";
import { fractionAlong, useTouchAnywhere } from "./range-touch.ts";

/** How finely a drag along a timeline moves the film: a second. */
export const dragStepMs = 1000;

/** A touch anywhere along the slider seeks to there, in the drag's steps (useTouchAnywhere). */
export function useTouchSeeks(
  inputRef: RefObject<HTMLInputElement | null>,
  mostMs: number,
  onSeek: (positionMs: number) => void,
): void {
  useTouchAnywhere(
    inputRef,
    (clientX, rect) =>
      Math.round((fractionAlong(clientX, rect) * mostMs) / dragStepMs) * dragStepMs,
    onSeek,
  );
}
