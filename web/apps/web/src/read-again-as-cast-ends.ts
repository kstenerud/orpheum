// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef } from "react";

import { useLatest } from "./latest.ts";
import { useLive } from "./page-live.ts";

/**
 * Calls readAgain as a cast this device sends ends, so a page reads its film again and its Play
 * button (play-button.tsx) says where the cast stood: Stop casting keeps the place, and Play reads
 * "Resume at ‹position›" (D740 §5).
 */
export function useReadAgainAsCastEnds(readAgain: () => void): void {
  const { sending } = useLive();
  const castId = sending?.castId;
  const readAgainRef = useLatest(readAgain);
  const lastRef = useRef(castId);
  useEffect(() => {
    if (lastRef.current !== undefined && castId === undefined) {
      readAgainRef.current();
    }
    lastRef.current = castId;
  }, [castId, readAgainRef]);
}
