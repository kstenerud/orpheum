// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of series.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useState } from "react";

/**
 * How many marks by hand a series' page has made, and what it is told of each: a mark changes the
 * episodes' rows too, so each reads the season's episodes again (D370 §4). Undefined is no marking.
 */
export function useMarksCounted(
  onWatchedChanged: (() => void) | undefined,
): readonly [number, (() => void) | undefined] {
  const [marks, setMarks] = useState(0);
  if (onWatchedChanged === undefined) {
    return [marks, undefined];
  }
  return [
    marks,
    (): void => {
      setMarks((count) => count + 1);
      onWatchedChanged();
    },
  ];
}
