// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef, type RefObject } from "react";

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import { scrollIntoViewGently } from "./scroll-into-view.ts";

/**
 * The invite's part drawn in place of what opened it (InviteInline), given the focus as it is drawn,
 * as a dialog gave it: what pressed Invite, or Make link, is gone with what it stood in. Its field
 * where it has one, else its heading (tabIndex -1). The part is then scrolled whole into view where
 * it fits: focus on its heading kept only the heading in view, and in the session sheet, under
 * Playing on, a made link's QR and Copy lay below the sheet's fold (a television, 2026-12-21).
 */
export function useInviteFocused(): RefObject<HTMLElement | null> {
  const partRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const part = partRef.current;
    focusWithTheBrowsersRing(
      part?.querySelector<HTMLElement>("input") ?? part?.querySelector("h3") ?? null,
    );
    if (part !== null) {
      scrollIntoViewGently(part);
    }
  }, []);
  return partRef;
}

/**
 * The session's controls, the focus given back to their Invite someone as the invite drawn in their
 * place goes (isInviting turned false), as a dialog gave it back to what opened it (D538 §3): what
 * had it, Cancel or Done, is gone with the invite.
 */
export function useFocusBackOnInvite(isInviting: boolean): RefObject<HTMLDivElement | null> {
  const controlsRef = useRef<HTMLDivElement>(null);
  const wasInvitingRef = useRef(isInviting);
  useEffect(() => {
    const wasInviting = wasInvitingRef.current;
    wasInvitingRef.current = isInviting;
    if (wasInviting && !isInviting) {
      focusWithTheBrowsersRing(
        controlsRef.current?.querySelector<HTMLElement>(".session-panel__invite") ?? null,
      );
    }
  }, [isInviting]);
  return controlsRef;
}
