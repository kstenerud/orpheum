// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of browse.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useMemo, type RefObject } from "react";
import { isPictureAlone } from "./poster-model.ts";
import type { Remembered } from "./remembered.ts";
import { rememberedInTheSession } from "./remembered.ts";
import type { ReadPage } from "./use-pages.ts";
import { rowsWithPosters, useGridColumns } from "./grid-columns.ts";
import type { Entry } from "./items-pages.ts";

/**
 * How many lists the tab keeps, each read whole (D475): a few, as a list of a thousand is a few
 * hundred kilobytes, where a film's page is a few.
 */
const listsKeptAtMost = 5;

/**
 * The lists read whole kept in the tab, by what each lists: a library's page's, so Back draws one at
 * once, its focus put back, while it is read again (D475).
 */
export const listsKept: Remembered<ReadPage<Entry>[]> = rememberedInTheSession(listsKeptAtMost);

/**
 * For each entry of the grid, by its place, whether its row holds an upright poster (D495 §4): a
 * poster still to come is one, as it is drawn upright until its entry comes.
 */
export function useBesidePoster(
  gridRef: RefObject<HTMLElement | null>,
  entries: readonly Entry[],
  toCome: number,
): readonly boolean[] {
  const columns = useGridColumns(gridRef);
  return useMemo(
    () =>
      rowsWithPosters(
        [...entries.map(isUprightCard), ...Array.from({ length: toCome }, () => true)],
        columns,
      ),
    [entries, toCome, columns],
  );
}

/**
 * Whether an entry's card is an upright poster: a film's and a series' always, with or without a
 * poster, and an other video's where it has one; an other video with none is its 16:9 still alone
 * (D495, D496).
 */
export function isUprightCard(entry: Entry): boolean {
  return !isPictureAlone(entry);
}
