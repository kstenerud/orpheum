// SPDX-License-Identifier: MPL-2.0

/** What scrub-pictures.tsx and the behaviour hooks of other views share, kept apart from its view so that another view layer can take it (D895). */

import type { ScrubPictures } from "@orpheum/sdk/trickplay";

/** Where a timeline's picture of one place is: its sheet's address and the cell's top left. */
export interface ScrubCell {
  readonly url: string;
  readonly leftPx: number;
  readonly topPx: number;
}

/**
 * The picture of positionMs: the one at or before it, n·intervalMs, the last for a place past the last
 * one, in its sheet's cell, row by row; undefined where that sheet is not made yet.
 */
export function scrubCellAt(pictures: ScrubPictures, positionMs: number): ScrubCell | undefined {
  const { intervalMs, pictureCount, columns, rows } = pictures;
  if (intervalMs <= 0 || pictureCount <= 0 || columns <= 0 || rows <= 0) {
    return undefined;
  }
  const index = Math.min(Math.max(Math.floor(positionMs / intervalMs), 0), pictureCount - 1);
  const perSheet = columns * rows;
  const sheetIndex = Math.floor(index / perSheet);
  const sheet = pictures.sheets.find((made) => made.index === sheetIndex);
  if (sheet === undefined) {
    return undefined;
  }
  const inSheet = index % perSheet;
  return {
    url: sheet.url,
    leftPx: (inSheet % columns) * pictures.pictureWidth,
    topPx: Math.floor(inSheet / columns) * pictures.pictureHeight,
  };
}
