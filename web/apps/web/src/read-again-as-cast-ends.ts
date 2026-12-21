// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef } from "react";

import { useLatest } from "./latest.ts";
import { useCastSent } from "./session-store.ts";

/**
 * Calls readAgain as a cast this device sends ends, so a page reads its film again and its Play
 * button (play-button.tsx) says where the cast stood: Stop casting keeps the place, and Play reads
 * "Resume from ‹position›" (D740 §5, D774 §6).
 */
export function useReadAgainAsCastEnds(readAgain: () => void): void {
  const castId = useCastSent()?.castId;
  const readAgainRef = useLatest(readAgain);
  const lastRef = useRef(castId);
  useEffect(() => {
    if (lastRef.current !== undefined && castId === undefined) {
      readAgainRef.current();
    }
    lastRef.current = castId;
  }, [castId, readAgainRef]);
}
