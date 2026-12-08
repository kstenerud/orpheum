// SPDX-License-Identifier: MPL-2.0

import { useEffect, type RefObject } from "react";

import { focusAPlace } from "./focus-navigation.ts";

/**
 * Where focus arrives on the job view (jobs.tsx): opened for the failed jobs alone, on the ended
 * jobs' heading, a place on the page (focusAPlace), as the job view's filter shows those alone.
 */
export function useFocusesTheEndedJobsForFailures(
  isFailedOnly: boolean,
  endedRef: RefObject<HTMLHeadingElement | null>,
): void {
  useEffect(() => {
    if (isFailedOnly) {
      focusAPlace(endedRef.current);
    }
  }, [isFailedOnly, endedRef]);
}
