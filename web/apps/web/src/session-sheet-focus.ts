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
 * Puts the focus on the heading of the section the session sheet opened at (D752 §4), and on
 * Watching with's as the invite drawn in its section goes (isInviting); the invite takes the focus
 * itself as it shows (together-invite-focus.ts).
 */
export function useFocusesTheSection(
  section: SessionSheetSection,
  isInviting: boolean,
): SectionHeadings {
  const playingOnRef = useRef<HTMLHeadingElement>(null);
  const watchingWithRef = useRef<HTMLHeadingElement>(null);
  const hasInvitedRef = useRef(isInviting);
  useEffect(() => {
    if (isInviting) {
      hasInvitedRef.current = true;
      return;
    }
    const isAtPlayingOn = section === "playingOn" && !hasInvitedRef.current;
    const heading = isAtPlayingOn ? playingOnRef.current : watchingWithRef.current;
    if (heading !== null) {
      focusWithTheBrowsersRing(heading);
    }
  }, [section, isInviting]);
  return { playingOnRef, watchingWithRef };
}
