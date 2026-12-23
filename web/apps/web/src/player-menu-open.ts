// SPDX-License-Identifier: MPL-2.0

import { useCallback, useEffect } from "react";

// Which of the overlay's menus is open (player-menus.tsx PlayerMenus): told to the overlay, which
// holds its time while one is, and the dialog a menu opened ended as full screen changes.

/**
 * The menu open now, if one is: 🔊, Subtitles, Sound track, ⚙, or the dialog one opened (Find subtitles,
 * For testers, Report a problem).
 */
export type OpenMenu =
  "volume" | "subtitles" | "audio" | "more" | "find" | "testers" | "report" | "dataSaver";

/**
 * Tells onOpenChange whether a menu is open (isOpen) as it changes, for the overlay to hold its time
 * and leave its presses to the menu (D407 §6).
 */
export function useMenuOpenTold(isOpen: boolean, onOpenChange: (isOpen: boolean) => void): void {
  useEffect(() => {
    onOpenChange(isOpen);
  }, [isOpen, onOpenChange]);
}

/**
 * Ends the dialog open from a menu (Find subtitles, Data saver, For testers), as a change of full screen does;
 * returns the way to end it.
 */
export function useDialogEndedAtFullScreen(
  setOpen: (open: (now: OpenMenu | undefined) => OpenMenu | undefined) => void,
): () => void {
  const endFinding = useCallback(() => {
    setOpen((now) =>
      now === "find" || now === "dataSaver" || now === "testers" ? undefined : now,
    );
  }, [setOpen]);
  useEffect(() => {
    document.addEventListener("fullscreenchange", endFinding);
    return () => {
      document.removeEventListener("fullscreenchange", endFinding);
    };
  }, [endFinding]);
  return endFinding;
}
