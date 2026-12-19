// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef, type RefObject } from "react";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import type { SessionSheetSection } from "./session-panel-open.ts";

/** The session sheet's two section headings, the one it opened at holding the focus. */
interface SectionHeadings {
  readonly playingOnRef: RefObject<HTMLHeadingElement | null>;
  readonly watchingWithRef: RefObject<HTMLHeadingElement | null>;
}

/**
 * Puts the focus on the heading of the section the session sheet opened at (D752 §4), again as the
 * sheet comes back from what stood in its place (isAway: the invite).
 */
export function useFocusesTheSection(
  section: SessionSheetSection,
  isAway: boolean,
): SectionHeadings {
  const playingOnRef = useRef<HTMLHeadingElement>(null);
  const watchingWithRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const heading = section === "playingOn" ? playingOnRef.current : watchingWithRef.current;
    if (heading !== null) {
      focusWithTheBrowsersRing(heading);
    }
  }, [section, isAway]);
  return { playingOnRef, watchingWithRef };
}
