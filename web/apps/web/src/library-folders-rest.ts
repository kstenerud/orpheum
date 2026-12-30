// SPDX-License-Identifier: MPL-2.0

/** Browse's side panel's wait (D539 §5): the row focus rests on, told once focus stays a moment. */

import { useEffect, useRef } from "react";

/** How long focus rests on a row before the side panel shows it (D539 §5). */
const sidePanelRestMs = 150;

/** A row focus rested on for sidePanelRestMs, told to onRested; a move before then starts again. */
export function useRest<Row>(onRested: (row: Row | undefined) => void): (row: Row) => void {
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
    },
    [],
  );
  return (row) => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      onRested(row);
    }, sidePanelRestMs);
  };
}
