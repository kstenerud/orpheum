// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of cast-frame.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useSheetWidth } from "./cast-frame-sheets.ts";
import { scrubCellAt, type ScrubCell } from "./scrub-pictures-model.ts";
import type { ScrubPictures } from "@orpheum/sdk/trickplay";

/** One picture drawn: its cell, its sheet's width and the pictures' own size. */
export interface Drawn {
  readonly cell: ScrubCell;
  readonly sheetWidth: number;
  readonly pictureWidth: number;
  readonly pictureHeight: number;
}

/** The picture at positionMs (scrubCellAt, the timeline's), once its sheet has loaded; else null. */
export function useDrawable(pictures: ScrubPictures | undefined, positionMs: number): Drawn | null {
  const cell = pictures === undefined ? undefined : scrubCellAt(pictures, positionMs);
  const sheetWidth = useSheetWidth(cell?.url);
  return pictures === undefined || cell === undefined || sheetWidth === undefined
    ? null
    : {
        cell,
        sheetWidth,
        pictureWidth: pictures.pictureWidth,
        pictureHeight: pictures.pictureHeight,
      };
}
