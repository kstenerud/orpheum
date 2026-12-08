// SPDX-License-Identifier: MPL-2.0

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The file browser's path bar (file-browser.tsx, D539 §1): whether its crumbs fold their middle. */

/**
 * Whether the crumbs in listRef fold their middle ones: where there are more than three and, drawn
 * unfolded, they are wider than the bar. Their width unfolded is measured each time they are drawn
 * so, a new path drawn unfolded once to be measured; a change of the bar's width alone, as a dialog
 * opening hides the page's scroll bar, decides again from it, so the "…" stays drawn, its menu open,
 * unless the answer changes.
 */
export function useIsFolded(
  listRef: RefObject<HTMLOListElement | null>,
  where: string,
  count: number,
): boolean {
  const [folded, setFolded] = useState({ where: "", isFolded: false });
  // A fold decided for another path is no fold: a new path is drawn unfolded, to be measured.
  const isFolded = folded.where === where && folded.isFolded;
  const isFoldedRef = useRef(false);
  const naturalWidthRef = useRef(0);
  useLayoutEffect(() => {
    isFoldedRef.current = isFolded;
  });
  const decide = useCallback((): void => {
    const list = listRef.current;
    if (list === null) {
      return;
    }
    if (!isFoldedRef.current) {
      naturalWidthRef.current = naturalWidthOf(list);
    }
    setFolded({ where, isFolded: count > 3 && naturalWidthRef.current > list.clientWidth });
  }, [listRef, where, count]);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list === null || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    // An observer tells its first size at once, so a new path, a new decide, is measured as drawn.
    const watch = new ResizeObserver(decide);
    watch.observe(list);
    return () => {
      watch.disconnect();
    };
  }, [listRef, decide]);
  return isFolded;
}

/** How wide list's entries are side by side on one line, with the gaps between them. */
function naturalWidthOf(list: HTMLElement): number {
  const entries = [...list.children].filter((each) => each instanceof HTMLElement);
  const columnGap = Number.parseFloat(getComputedStyle(list).columnGap);
  const gap = Number.isNaN(columnGap) ? 0 : columnGap;
  return (
    entries.reduce((sum, each) => sum + each.getBoundingClientRect().width, 0) +
    gap * Math.max(0, entries.length - 1)
  );
}
