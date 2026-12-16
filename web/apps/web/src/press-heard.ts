// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import { useLatest } from "./latest.ts";

/**
 * Hears every press in the document after what the press itself does: a link's route is followed
 * and a button's handler run before heard is told, so what closes at a choice closes after the
 * choice is made. Heard on the part itself, the close ran first, between the browser's listeners,
 * and the part was gone before React heard the press at its root, so a link's own handling never
 * ran and the browser followed it (the browser test, 2026-10-28). The one such listener: a panel,
 * the list of libraries and a pop-up each say only which presses close them
 * (navigation-duplications.test.ts).
 */
export function usePressHeard(
  heard: (target: Element, press: MouseEvent) => void,
  isHearing = true,
): void {
  const heardRef = useLatest(heard);
  useEffect(() => {
    if (!isHearing) {
      return undefined;
    }
    const pressed = (press: MouseEvent): void => {
      if (press.target instanceof Element) {
        heardRef.current(press.target, press);
      }
    };
    document.addEventListener("click", pressed);
    return () => {
      document.removeEventListener("click", pressed);
    };
  }, [isHearing, heardRef]);
}
