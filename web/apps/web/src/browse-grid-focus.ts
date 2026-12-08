// SPDX-License-Identifier: MPL-2.0

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { focusableSelector } from "./focus-engine.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import type { Entry } from "./items-pages.ts";
import { useLatest } from "./latest.ts";

// The poster grid's focus (browse.tsx PosterGrid): the alphabet rail told the focused poster's
// letter, and focus kept on a blank poster's place as its entry comes.

/**
 * Says the focused poster's letter to the alphabet rail beside the grid (the RailStandContext given), each time
 * a poster takes focus: Tab or an arrow to the rail then comes to that letter (the owner, 2026-11-11).
 */
export function useRailFollowsFocus(
  gridRef: RefObject<HTMLUListElement | null>,
  entries: readonly Entry[],
  standRailAt: (letter: string | undefined) => void,
): void {
  // Listening from the grid's drawing on, and to its entries as drawn: a passive effect may run a
  // while after the posters show, and a poster focused before it stood the rail at no letter
  // (Firefox under make check's load).
  const entriesRef = useLatest(entries);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (grid === null) {
      return undefined;
    }
    const focused = (event: FocusEvent): void => {
      const card = event.target instanceof Element ? event.target.closest("li") : null;
      const place = card === null ? -1 : [...grid.children].indexOf(card);
      standRailAt(place < 0 ? undefined : entriesRef.current[place]?.letter);
    };
    grid.addEventListener("focusin", focused);
    return () => {
      grid.removeEventListener("focusin", focused);
    };
  }, [gridRef, entriesRef, standRailAt]);
}

/** The attribute giving a blank poster its place in the grid: the place its entry comes to. */
export const toComePlaceAttribute = "data-to-come";

/** The grid's first blank poster, whose entry comes next after the loaded ones; null while none is drawn. */
export function useFirstToCome(
  gridRef: RefObject<HTMLUListElement | null>,
  loaded: number,
): () => Element | null {
  return useCallback(
    () => gridRef.current?.querySelector(`[${toComePlaceAttribute}="${String(loaded)}"]`) ?? null,
    [gridRef, loaded],
  );
}

/**
 * Keeps focus on the grid's place a blank poster held as its entry comes and the blank goes, which
 * would otherwise leave it on the page's body.
 */
export function useFocusedToComeKept(
  gridRef: RefObject<HTMLUListElement | null>,
  entries: readonly Entry[],
): void {
  const focusedPlaceRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    const grid = gridRef.current;
    if (grid === null) {
      return;
    }
    const noteFocused = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : undefined;
      const place = target
        ?.closest(`[${toComePlaceAttribute}]`)
        ?.getAttribute(toComePlaceAttribute);
      focusedPlaceRef.current = place === undefined || place === null ? undefined : Number(place);
    };
    grid.addEventListener("focusin", noteFocused);
    return () => {
      grid.removeEventListener("focusin", noteFocused);
    };
  }, [gridRef]);
  useLayoutEffect(() => {
    const place = focusedPlaceRef.current;
    const grid = gridRef.current;
    if (place === undefined || grid === null) {
      return;
    }
    const active = grid.ownerDocument.activeElement;
    if (active !== null && active !== grid.ownerDocument.body) {
      return;
    }
    focusedPlaceRef.current = undefined;
    const item = grid.children[Math.min(place, grid.children.length - 1)];
    focusWithTheBrowsersRing(item?.querySelector<HTMLElement>(focusableSelector), {
      preventScroll: true,
    });
  }, [gridRef, entries]);
}
