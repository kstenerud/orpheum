// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState, type RefObject } from "react";

/**
 * A panel shown in a dialog (the player's For testers, for-testers.tsx; the Debug drawer,
 * debug-tools.tsx): an element of its own, made once, kept in the page, hidden, in its home while
 * the dialog is closed, and moved into the dialog while open, so what is drawn into it keeps running.
 */

/** Where each panel is kept, hidden, while its dialog is closed (ForTestersHome). */
const homes = new WeakMap<HTMLElement, HTMLElement>();

/**
 * A panel of className, kept for as long as its maker shows; none with no document: the player's
 * For testers ("for-testers"), the shell's Debug drawer.
 */
export function usePanel(className: string): HTMLElement | undefined {
  const [panel] = useState(() => {
    if (typeof document === "undefined") {
      return undefined;
    }
    const made = document.createElement("div");
    made.className = className;
    return made;
  });
  return panel;
}

/** Keeps panel in the element of homeRef, hidden there, while that is drawn (ForTestersHome). */
export function useKeepsThePanelAtHome(
  panel: HTMLElement | undefined,
  homeRef: RefObject<HTMLDivElement | null>,
): void {
  useEffect(() => {
    const home = homeRef.current;
    if (panel === undefined || home === null) {
      return undefined;
    }
    homes.set(panel, home);
    home.append(panel);
    return () => {
      homes.delete(panel);
      panel.remove();
    };
  }, [panel, homeRef]);
}

/** Shows panel in the element of placeRef while that is drawn, putting it back in its home after. */
export function useShowsThePanelHere(
  panel: HTMLElement | undefined,
  placeRef: RefObject<HTMLDivElement | null>,
): void {
  useEffect(() => {
    const place = placeRef.current;
    if (panel === undefined || place === null) {
      return undefined;
    }
    place.append(panel);
    return () => {
      const home = homes.get(panel);
      if (home === undefined) {
        panel.remove();
      } else {
        home.append(panel);
      }
    };
  }, [panel, placeRef]);
}
