// SPDX-License-Identifier: MPL-2.0

/**
 * A film's scrub-bar pictures (trickplay.md §5, phase F3): the pictures its nodes made, every
 * interval of the film, in sheets of columns × rows, which a timeline shows above itself at the
 * place pointed at, dragged to or stepped to (Timeline). They are read as the player opens
 * (GET /files/{id}/trickplay) and, while not every sheet is made, again as the film plays
 * (scrubPicturesReadAgainEveryMs); their sheets are loaded only once the film has started playing, so
 * they never compete with its first seconds of buffering; over WebRTC each sheet waits on the
 * cosmetic rung besides, below the film's bytes (rungOf, D479). A film with none made, or a stretch
 * whose sheet is not made yet, shows the time alone, as before.
 */

import type { ScrubPictures } from "@orpheum/sdk";
import { createContext, type Context, type CSSProperties, type JSX } from "react";

export type { ScrubPictures } from "@orpheum/sdk";

/**
 * The scrub-bar pictures of the film the timelines under it play: the Play page's and the cast
 * remote's (TargetTimeline); none on a cast's receiver, which shows the film alone (D337 §3).
 */
export const ScrubPicturesContext: Context<ScrubPictures | undefined> = createContext<
  ScrubPictures | undefined
>(undefined);

/** Where a timeline's picture of one place is: its sheet's address and the cell's top left. */
export interface ScrubCell {
  readonly url: string;
  readonly leftPx: number;
  readonly topPx: number;
}

/**
 * The picture of atMs: the one at or before it, n·intervalMs, the last for a place past the last
 * one, in its sheet's cell, row by row; undefined where that sheet is not made yet.
 */
export function scrubCellAt(pictures: ScrubPictures, atMs: number): ScrubCell | undefined {
  const { intervalMs, pictureCount, columns, rows } = pictures;
  if (intervalMs <= 0 || pictureCount <= 0 || columns <= 0 || rows <= 0) {
    return undefined;
  }
  const index = Math.min(Math.max(Math.floor(atMs / intervalMs), 0), pictureCount - 1);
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

/** The narrowest a scrub-bar picture is shown, and the widest, in CSS pixels (the owner, 2026-11-28). */
const shownPictureWidthLeastPx = 160;
const shownPictureWidthMostPx = 240;

/**
 * How wide a scrub-bar picture is shown in a window windowWidthPx wide: a fifth of the window, no
 * narrower than 160 px nor wider than 240 px, as other players show theirs (a phone's 160, a
 * desktop's 240; the owner, 2026-11-28), and never wider than it was made (pictures.pictureWidth),
 * which is larger so that a dense screen shows it sharp.
 */
export function shownPictureWidthPx(pictures: ScrubPictures, windowWidthPx: number): number {
  const fifth = Math.round(windowWidthPx / 5);
  const wanted = Math.min(Math.max(fifth, shownPictureWidthLeastPx), shownPictureWidthMostPx);
  return Math.min(wanted, pictures.pictureWidth);
}

/**
 * The picture's box widthPx wide (shownPictureWidthPx), cut from its sheet by its background's
 * position, the sheet scaled as the picture is. Its place along the timeline is the caller's.
 */
export function ScrubPicture(props: {
  readonly pictures: ScrubPictures;
  readonly cell: ScrubCell;
  readonly widthPx: number;
}): JSX.Element {
  const { pictures, cell, widthPx } = props;
  const scale = pictures.pictureWidth > 0 ? widthPx / pictures.pictureWidth : 1;
  const px = (length: number): string => `${String(Math.round(length * scale))}px`;
  const style: CSSProperties = {
    width: px(pictures.pictureWidth),
    height: px(pictures.pictureHeight),
    backgroundImage: `url("${cell.url}")`,
    backgroundSize: `${px(pictures.pictureWidth * pictures.columns)} ${px(pictures.pictureHeight * pictures.rows)}`,
    backgroundPosition: `${px(-cell.leftPx)} ${px(-cell.topPx)}`,
  };
  return <span className="timeline__picture" style={style} />;
}

/** A film's scrub-bar pictures, for the files that took them from here (scrub-pictures-read.ts). */
export { useScrubPictures } from "./scrub-pictures-read.ts";
