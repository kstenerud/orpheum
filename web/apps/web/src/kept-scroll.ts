// SPDX-License-Identifier: MPL-2.0

import { useEffect, useLayoutEffect, useRef } from "react";

import { useServices } from "./services.tsx";

/** Where the window was on the page kept under Play (kept-page.tsx, D637), put back as it shows. */

/**
 * Puts the window back where the page left it as the page shows again: Play opened at the top of
 * the window (input-layer.tsx), and the page, hidden, kept no height to hold it. Noted as anything
 * leaves the page, while what it shows is still there; a new page's starts with nothing noted, as
 * its key is new.
 *
 * Put back in the first frame the page shows in, not in the commit that shows it: a scroll asks the
 * browser where everything is, and asked in the commit it laid the whole page out at once, inside
 * the commit, before the page's effects had run (650 ms on a Fire TV stick, D637); in the frame, the
 * scroll's layout is the one the frame makes anyway, with all the commit changed. A frame's callbacks
 * run before it is drawn, so no frame shows the page at its top. Asked for in a layout effect, which
 * runs in the commit's own task, the frame is the very next one; a passive effect may run after it.
 */
export function useKeepsTheScroll(): void {
  const { navigation } = useServices();
  // Where the window was as the page was left; undefined until it is, and once put back.
  const leftAtRef = useRef<number | undefined>(undefined);
  useEffect(
    () =>
      navigation.beforeLeaving(() => {
        leftAtRef.current = window.scrollY;
      }),
    [navigation],
  );
  useLayoutEffect(() => {
    const top = leftAtRef.current;
    leftAtRef.current = undefined;
    if (top === undefined) {
      return undefined;
    }
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top, left: 0 });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);
}
